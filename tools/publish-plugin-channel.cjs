'use strict';
// Publishes the native plugin to the GitHub Pages update channel so the app can
// check for and download it (Pages sends Access-Control-Allow-Origin: *, unlike
// release asset downloads).
// Two addresses. Hosts from before the plugin/host split read
// /plugin/ and cannot load the current plugin, so that address always offers the
// last plugin made for them. Newer hosts read /plugin-2/.
// Usage: node tools/publish-plugin-channel.cjs <dist-dir> <pages-plugin-2-dir> [commit] [--with-format2]
//        node tools/publish-plugin-channel.cjs --old-hosts <pages-plugin-dir>   (GH_TOKEN required)
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const REPO='davidkane0526/DK-Test-Studio';
const OLD_HOSTS=Object.freeze({tag:'dkts-v0.3.65-a304',version:'0.8.106',apiVersion:'1.19.0',
 file:'DKTS-4200A-native-v0.8.106.dkplugin',bytes:903469,
 sha256:'076927a026606e40984b591b86a8e0742b6d5ac31993a2c24d50ba6bc4e25b47',
 commit:'4b50b367c3325c0577ca2581cc7aa5b830c3ce7d',publishedAt:'2026-12-02T15:49:44.666Z'});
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
function publish(distDir,outDir,commit='',{withFormat2=false}={}){
 const manifest=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../integrations/dkds-native/plugin.json'),'utf8'));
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
 fs.mkdirSync(outDir,{recursive:true});
 fs.writeFileSync(path.join(outDir,file),bytes);
 if(companion){
  channel.format2=companion.info;
  fs.writeFileSync(path.join(outDir,companion.info.file),companion.zip);
 }
 fs.writeFileSync(path.join(outDir,'latest.json'),JSON.stringify(channel,null,1)+'\n');
 return channel;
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
 const withFormat2=args.at(-1)==='--with-format2';
 if(withFormat2)args.pop();
 if(args.length>1||args[0]?.startsWith('--')||(withFormat2&&dist==='--old-hosts'))throw Error('Invalid plugin channel option');
 const [commit]=args;
 if(!dist||!out){console.error('usage: publish-plugin-channel.cjs <dist-dir> <pages-plugin-dir> [commit]');process.exit(2);}
 console.log(JSON.stringify(dist==='--old-hosts'?publishOldHosts(out):publish(dist,out,commit,{withFormat2})));
}
module.exports={publish,publishOldHosts,OLD_HOSTS};

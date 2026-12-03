'use strict';
// Publishes the native plugin to the GitHub Pages update channel so the app can
// check for and download it (Pages sends Access-Control-Allow-Origin: *, unlike
// release asset downloads).
// Two addresses. Hosts from before the plugin/host split read
// /plugin/ and cannot load the current plugin, so that address always offers the
// last plugin made for them. Newer hosts read /plugin-2/.
// Usage: node tools/publish-plugin-channel.cjs <dist-dir> <pages-plugin-2-dir> [commit]
//        node tools/publish-plugin-channel.cjs --old-hosts <pages-plugin-dir>   (GH_TOKEN required)
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const REPO='davidkane0526/DK-Test-Studio';
const OLD_HOSTS=Object.freeze({tag:'dkts-v0.3.65-a304',version:'0.8.106',apiVersion:'1.19.0',
 file:'DKTS-4200A-native-v0.8.106.dkplugin',bytes:903469,
 sha256:'076927a026606e40984b591b86a8e0742b6d5ac31993a2c24d50ba6bc4e25b47',
 commit:'4b50b367c3325c0577ca2581cc7aa5b830c3ce7d',publishedAt:'2026-12-02T15:49:44.666Z'});
function publish(distDir,outDir,commit=''){
 const manifest=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../integrations/dkds-native/plugin.json'),'utf8'));
 const file=`DKTS-4200A-native-v${manifest.version}.dkplugin`;
 const source=path.join(distDir,file);
 if(!fs.existsSync(source))throw Error('Plugin package not built: '+source);
 const bytes=fs.readFileSync(source);
 const pkg=JSON.parse(bytes.toString('utf8'));
 if(pkg?.manifest?.id!==manifest.id||pkg?.manifest?.version!==manifest.version)throw Error('Built package does not match plugin.json');
 fs.mkdirSync(outDir,{recursive:true});
 fs.writeFileSync(path.join(outDir,file),bytes);
 const channel={schema:'dkts-plugin-channel-v1',id:manifest.id,version:manifest.version,apiVersion:manifest.apiVersion,
  file,bytes:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex'),
  commit:String(commit||''),publishedAt:new Date().toISOString()};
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
 const [dist,out,commit]=process.argv.slice(2);
 if(!dist||!out){console.error('usage: publish-plugin-channel.cjs <dist-dir> <pages-plugin-dir> [commit]');process.exit(2);}
 console.log(JSON.stringify(dist==='--old-hosts'?publishOldHosts(out):publish(dist,out,commit)));
}
module.exports={publish,publishOldHosts,OLD_HOSTS};

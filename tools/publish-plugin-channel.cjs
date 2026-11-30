'use strict';
// Publishes the native plugin to the GitHub Pages update channel so the app can
// check for and download it (Pages sends Access-Control-Allow-Origin: *, unlike
// release asset downloads).
// Usage: node tools/publish-plugin-channel.cjs <dist-dir> <pages-plugin-dir> [commit]
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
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
if(require.main===module){
 const [dist,out,commit]=process.argv.slice(2);
 if(!dist||!out){console.error('usage: publish-plugin-channel.cjs <dist-dir> <pages-plugin-dir> [commit]');process.exit(2);}
 console.log(JSON.stringify(publish(dist,out,commit)));
}
module.exports={publish};

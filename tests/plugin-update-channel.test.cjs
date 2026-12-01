'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {publish}=require('../tools/publish-plugin-channel.cjs');

test('plugin update channel publishes the built package with size and SHA-256',()=>{
 const manifest=JSON.parse(fs.readFileSync(path.join(__dirname,'../integrations/dkds-native/plugin.json'),'utf8'));
 const dist=fs.mkdtempSync(path.join(os.tmpdir(),'dkts-channel-')),out=path.join(dist,'pages');
 const file=`DKTS-4200A-native-v${manifest.version}.dkplugin`;
 const body=JSON.stringify({manifest:{id:manifest.id,version:manifest.version}});
 fs.writeFileSync(path.join(dist,file),body);
 const channel=publish(dist,out,'deadbeef');
 assert.equal(channel.schema,'dkts-plugin-channel-v1');
 assert.equal(channel.version,manifest.version);
 assert.equal(channel.file,file);
 assert.equal(channel.bytes,Buffer.byteLength(body));
 assert.equal(channel.sha256,crypto.createHash('sha256').update(body).digest('hex'));
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(out,'latest.json'),'utf8')).sha256,channel.sha256);
 assert.equal(fs.readFileSync(path.join(out,file),'utf8'),body);
});

test('the app checks the CORS-enabled Pages channel and confirms before installing',()=>{
 const js=fs.readFileSync(path.join(__dirname,'../integrations/dkds-native/plugin.js'),'utf8');
 assert.match(js,/PLUGIN_CHANNEL='https:\/\/davidkane0526\.github\.io\/DK-Test-Studio\/plugin\/'/);
 assert.match(js,/crypto\.subtle\.digest\('SHA-256'/);
 assert.match(js,/if\(!instrumentIdle\(\)\|\|measurementRuntime\.status\(\)\.shutdownUnknown\)/);
 assert.match(js,/id:'install',label:tr\('安装更新'/);
 assert.match(fs.readFileSync(path.join(__dirname,'../.github/workflows/core-pages.yml'),'utf8'),/publish-plugin-channel\.cjs dist dist\/web-ui-demo\/plugin/);
});

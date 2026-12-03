'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {publish,publishOldHosts,OLD_HOSTS}=require('../tools/publish-plugin-channel.cjs');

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
 const js=require('./workbench-source.cjs').workbenchSource();
 assert.match(js,/PLUGIN_CHANNEL='https:\/\/davidkane0526\.github\.io\/DK-Test-Studio\/plugin-2\/'/);
 assert.match(js,/crypto\.subtle\.digest\('SHA-256'/);
 assert.match(js,/if\(!instrumentIdle\(\)\|\|measurementRuntime\.status\(\)\.shutdownUnknown\)/);
 assert.match(js,/id:'install',label:tr\('安装更新'/);
 const workflow=fs.readFileSync(path.join(__dirname,'../.github/workflows/core-pages.yml'),'utf8');
 assert.match(workflow,/publish-plugin-channel\.cjs dist dist\/web-ui-demo\/plugin-2 /);
 assert.match(workflow,/publish-plugin-channel\.cjs --old-hosts dist\/web-ui-demo\/plugin\r?\n/);
});

test('old hosts keep their last plugin and any other package is refused',()=>{
 const out=fs.mkdtempSync(path.join(os.tmpdir(),'dkts-old-hosts-'));
 const body=Buffer.from(JSON.stringify({manifest:{id:'com.dkts.keithley-4200',version:'0.8.106'}}));
 const row={...OLD_HOSTS,bytes:body.length,sha256:crypto.createHash('sha256').update(body).digest('hex')};
 const download=(tag,file,folder)=>{assert.equal(tag,'dkts-v0.3.65-a304');fs.writeFileSync(path.join(folder,file),body);};
 const channel=publishOldHosts(out,download,row);
 assert.equal(channel.version,'0.8.106');
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(out,'latest.json'),'utf8')),channel);
 fs.rmSync(path.join(out,'latest.json'));
 assert.throws(()=>publishOldHosts(out,download),/does not match its record/);
 assert.equal(fs.existsSync(path.join(out,'latest.json')),false);
});

'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {publish}=require('../tools/publish-plugin-channel.cjs');
const {nativeZip}=require('./plugin-zip-fixture.cjs');
const workflow=fs.readFileSync(path.join(__dirname,'../.github/workflows/core-pages.yml'),'utf8');

test('plugin update channel publishes one ZIP with its size, direct URL and SHA-256',t=>{
 const {info,bytes}=nativeZip();
 const dist=fs.mkdtempSync(path.join(os.tmpdir(),'dkts-channel-')),out=path.join(dist,'pages');
 t.after(()=>fs.rmSync(dist,{recursive:true,force:true}));
 fs.writeFileSync(path.join(dist,info.file),bytes);
 const channel=publish(dist,out,'a'.repeat(40));
 assert.deepEqual(channel,{...info,url:'https://davidkane0526.github.io/DK-Test-Studio/plugin-2/'+info.file,
  commit:'a'.repeat(40),publishedAt:channel.publishedAt});
 assert.equal(bytes.readUInt32LE(),0x04034b50);
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(out,'latest.json'),'utf8')),channel);
 assert.deepEqual(fs.readFileSync(path.join(out,info.file)),bytes);
});
test('the app checks the CORS-enabled Pages channel and confirms before installing',()=>{
 const js=require('./workbench-source.cjs').workbenchSource();
 assert.match(js,/PLUGIN_CHANNEL='https:\/\/davidkane0526\.github\.io\/DK-Test-Studio\/plugin-2\/'/);
 assert.match(js,/crypto\.subtle\.digest\('SHA-256'/);
 assert.match(js,/if\(!instrumentIdle\(\)\|\|measurementRuntime\.status\(\)\.shutdownUnknown\)/);
 assert.match(js,/id:'install',label:tr\('安装更新'/);
 assert.match(workflow,/stage-plugin-recovery-pages\.cjs dist\/web-ui-demo\/plugin-2 compat\/dkds updates\/plugin-recovery\/lock\.json/);
 assert.match(js,/latest-recovery\.json/);
 const assembler=require('../tools/stage-plugin-recovery-pages.cjs');assert.equal(assembler.legacy.version,'0.8.258');assert.equal(assembler.legacy.archiveSha256,'ace8a9a7f61923ab2a417f5101041772a52591ec42e3436acb32935c073a702f');
 assert.doesNotMatch(workflow,/--old-hosts|--with-format2|--retain-|\.dkplugin|retained-/);
});
test('Pages stages against the pinned Core, checks exact plugin head, and keeps the app feed',()=>{
 const build=workflow.split('uses: actions/upload-pages-artifact@')[0];
 assert.ok(build.includes('"$PLUGIN_ONLY_SHA" == "$GITHUB_SHA"'));
 assert.ok(build.includes("startsWith(github.event.head_commit.message, '[DKTS-PLUGIN-ONLY]') && github.sha"));
 assert.ok(build.includes('node tools/stage-plugin-recovery-pages.cjs dist/web-ui-demo/plugin-2 compat/dkds'));
 assert.ok(build.includes('node tools/stage-plugin-recovery-pages.cjs --recheck dist/previous-recovery-checkpoint.json'));
 assert.ok(build.includes('node tools/publish-app-channel.cjs dist/web-ui-demo/app'));
 for(const check of ['plugin-2/latest.json dist/previous-plugin.json','app/releases.json dist/web-ui-demo/app/releases.json'])
  assert.ok(build.indexOf('compare_live '+check)>build.indexOf('node tools/publish-app-channel.cjs'));
});

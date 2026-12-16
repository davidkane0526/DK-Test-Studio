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

test('plugin-only Pages handoff checks the exact head, both old channels and the immutable pair before upload',()=>{
 const yaml=fs.readFileSync(path.join(__dirname,'../.github/workflows/core-pages.yml'),'utf8');
 const build=yaml.split('uses: actions/upload-pages-artifact@')[0];
 assert.match(build,/PLUGIN_ONLY_SHA: \$\{\{ inputs\.plugin_only_sha \}\}/);
 assert.ok(build.includes('"$PLUGIN_ONLY_SHA" == "$GITHUB_SHA"'));
 assert.ok(build.includes('export DKTS_DKDS_SOURCE="$PWD/compat/dkds"'));
 assert.match(build,/publish-plugin-channel\.cjs dist dist\/web-ui-demo\/plugin-2 "\$GITHUB_SHA" --with-format2 --previous-channel dist\/previous-plugin\.json/);
 assert.ok(build.includes('old=DKTS-4200A-native-v0.8.195.dkplugin'));
 assert.ok(build.includes('gh release download dkts-v0.3.101-a482'));
 assert.match(build,/c2fe7c8d4e93567071af082b2f43bc9bd81c28f54e24c1fc385515aaafabbc6d.*sha256sum -c -/);
 for(const check of ['plugin-2/latest.json dist/previous-plugin.json','plugin/latest.json dist/web-ui-demo/plugin/latest.json','app/releases.json dist/web-ui-demo/app/releases.json']){
  assert.ok(build.indexOf('compare_live '+check)>build.indexOf('node tools/publish-app-channel.cjs'));
 }
});

test('the existing Pages job retains both cached .196 URLs and checks every fallback again before upload',()=>{
 const workflow=fs.readFileSync(path.join(__dirname,'../.github/workflows/core-pages.yml'),'utf8');
 const build=workflow.split('uses: actions/upload-pages-artifact@')[0];
 for(const name of ['DKTS-4200A-native-v0.8.196.dkplugin','DKTS-4200A-native-v0.8.196-format2.dkplugin'])
  assert.ok(build.includes(name),name);
 assert.match(build,/https:\/\/davidkane0526\.github\.io\/DK-Test-Studio\/plugin-2\/\$cached/);
 assert.match(build,/--with-format2 --previous-channel dist\/previous-plugin\.json --retain-196-from dist\/retained-196/);
 assert.ok(build.indexOf('node tools/publish-plugin-channel.cjs --check-retained dist/web-ui-demo')>
  build.indexOf('compare_live plugin/latest.json'));
});

test('Pages fetches only pinned .196/.197 pairs and requires their retention on both deployment paths',()=>{
 const workflow=fs.readFileSync(path.join(__dirname,'../.github/workflows/core-pages.yml'),'utf8');
 const prepare=workflow.split('- name: Read the existing plugin channel')[1].split('- name: Publish the native plugin')[0];
 const stage=workflow.split('- name: Publish the native plugin update channel')[1].split('- name: Publish the full-package')[0];
 assert.doesNotMatch(prepare,/GH_TOKEN|github\.token/);
 for(const v of ['196','197']){
  assert.ok(prepare.includes('DKTS-4200A-native-v0.8.'+v+'.dkplugin'));
  assert.ok(prepare.includes('DKTS-4200A-native-v0.8.'+v+'-format2.dkplugin'));
  assert.ok(stage.includes('--retain-'+v+'-from dist/retained-'+v));
 }
 assert.match(prepare,/--proto '=https'/);
 assert.match(prepare,/--max-filesize 1498155/);
 assert.match(stage,/--previous-channel dist\/previous-plugin\.json --retain-196-from dist\/retained-196 --retain-197-from dist\/retained-197/);
 assert.doesNotMatch(stage,/if .*PLUGIN_ONLY_SHA/);
});

test('Pages enables .198 archived URLs only from the checked live snapshot',()=>{
 const workflow=fs.readFileSync(path.join(__dirname,'../.github/workflows/core-pages.yml'),'utf8');
 const prepare=workflow.split('- name: Read the existing plugin channel')[1].split('- name: Publish the native plugin')[0];
 const stage=workflow.split('- name: Publish the native plugin update channel')[1].split('- name: Publish the full-package')[0];
 const preflight='archive198_needed=$(node tools/publish-plugin-channel.cjs --archive-198-needed dist/previous-plugin.json)';
 assert.ok(prepare.indexOf(preflight)>prepare.indexOf('-o dist/previous-plugin.json'));
 assert.ok(prepare.indexOf(preflight)<prepare.indexOf('mkdir dist/retained-196'));
 const gate=prepare.split('if [[ "$archive198_needed" == yes ]]')[1];assert.ok(gate);
 const cached=['DKTS-4200A-native-v0.8.198.dkplugin','DKTS-4200A-native-v0.8.198-format2.dkplugin'];
 for(const f of cached){
  assert.ok(gate.includes(f));
  assert.ok(!prepare.split('if [[ "$archive198_needed" == yes ]]')[0].includes(f));
 }
 assert.match(gate,/--proto '=https'.*--max-filesize 1499265/);
 assert.doesNotMatch(prepare,/github\.token|GH_TOKEN/);
 assert.ok(stage.includes('retained198=(--retain-198-from dist/retained-198)'));
 const check='node tools/publish-plugin-channel.cjs --check-retained dist/web-ui-demo dist/previous-plugin.json';
 assert.ok(workflow.indexOf(check)>workflow.indexOf('compare_live plugin-2/latest.json dist/previous-plugin.json'));
 assert.ok(workflow.indexOf(check)<workflow.indexOf('uses: actions/upload-pages-artifact@'));
});

test('Pages requires both .201 archives on normal and plugin-only runs before upload',()=>{
 const workflow=fs.readFileSync(path.join(__dirname,'../.github/workflows/core-pages.yml'),'utf8');
 const prepare=workflow.split('- name: Read the existing plugin channel')[1].split('- name: Publish the native plugin')[0];
 const fetch=prepare.split('mkdir dist/retained-201')[1];assert.ok(fetch);
 for(const suffix of ['.dkplugin','-format2.dkplugin'])
  assert.ok(fetch.includes('DKTS-4200A-native-v0.8.201'+suffix));
 assert.match(fetch,/--proto '=https'.*--max-filesize 1502764/);
 assert.ok(fetch.includes('-o "dist/retained-201/$cached"'));
 const steps=workflow.split('uses: actions/upload-pages-artifact@')[0];
 assert.match(steps,/--previous-channel dist\/previous-plugin\.json .*--retain-201-from dist\/retained-201/);
 assert.ok(steps.indexOf('--check-retained dist/web-ui-demo dist/previous-plugin.json')>
           steps.indexOf('--retain-201-from dist/retained-201'));
});

test('Pages requires both .204 archives on normal and plugin-only runs before upload',()=>{
 const workflow=fs.readFileSync(path.join(__dirname,'../.github/workflows/core-pages.yml'),'utf8');
 const prepare=workflow.split('- name: Read the existing plugin channel')[1].split('- name: Publish the native plugin')[0];
 const fetch=prepare.split('mkdir dist/retained-204')[1];assert.ok(fetch);
 for(const suffix of ['.dkplugin','-format2.dkplugin'])
  assert.ok(fetch.includes('DKTS-4200A-native-v0.8.204'+suffix));
 assert.match(fetch,/--proto '=https'.*--max-filesize 1502865/);
 assert.ok(fetch.includes('-o "dist/retained-204/$cached"'));
 const steps=workflow.split('uses: actions/upload-pages-artifact@')[0];
 assert.match(steps,/--previous-channel dist\/previous-plugin\.json .*--retain-204-from dist\/retained-204/);
 assert.ok(steps.indexOf('--check-retained dist/web-ui-demo dist/previous-plugin.json')>
           steps.indexOf('--retain-204-from dist/retained-204'));
});

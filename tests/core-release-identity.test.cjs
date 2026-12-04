'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {buildIdentity,fromRunNumber}=require('../tools/core-build-identity.cjs');
const {classify}=require('../tools/classify-core-update.cjs');
const root=path.resolve(__dirname,'..');

test('one canonical aNNN maps to Android versionCode while V remains independently versioned',()=>{
  assert.deepEqual(buildIdentity('a184'),{buildId:'a184',buildNumber:184,versionCode:100184});
  assert.deepEqual(fromRunNumber('185'),{buildId:'a185',buildNumber:185,versionCode:100185});
  assert.throws(()=>buildIdentity('a0'),/positive aNNN/);
  assert.throws(()=>buildIdentity('a185x'),/positive aNNN/);
  assert.throws(()=>fromRunNumber('0'),/positive integer/);
});

test('a change limited to the DKTS workspace stylesheet uses only the hot channel',()=>{
  const result=classify(['integrations/dkds-native/ui-shell.css']);
  assert.equal(result.updateChannel,'ui-hot');
  assert.equal(result.hotUpdateAvailable,true);
});

test('mixed UI and application changes require a full native package, not a hot-only release',()=>{
  const result=classify(['integrations/dkds-native/ui-shell.css','integrations/dkds-native/plugin.js']);
  assert.equal(result.updateChannel,'full-app');
  assert.equal(result.hotUpdateAvailable,false);
});

test('documentation and workflow edits do not produce a new application package',()=>{
  assert.equal(classify(['README.md','.github/workflows/ui-update.yml','docs/RELEASE_UPDATE_CONTRACT.md']).updateChannel,'none');
});

test('an explicit final build packages source that was already pushed to main',()=>{
  const finalized={finalBuild:true};
  assert.deepEqual(classify(['docs/DEVELOPMENT_LOG.md'],finalized),
   {updateChannel:'full-app',hotUpdateAvailable:false,changedFiles:[]});
  assert.equal(classify([],finalized).updateChannel,'full-app');
  assert.equal(classify(['integrations/dkds-native/ui-shell.css'],finalized).updateChannel,'ui-hot');
});

test('DKTS Core staging stamps the same identity into Windows and Android',()=>{
  const stage=['tools/stage-dkds-host.cjs','product.json','tools/dkts-update.cjs'].map(name=>fs.readFileSync(path.join(root,name),'utf8')).join('\n');
  assert.match(stage,/pkg\.dktsBuildId=identity\.buildId/);
  assert.match(stage,/mobile\.expo\.android\.versionCode=identity\.versionCode/);
  assert.match(stage,/const appId=product\.appId/);
  assert.equal(require('../product.json').appId,'studio.dk.test');
  assert.match(stage,/DKTS-Windows-V/);
  assert.match(stage,/currentBuildId=require\('\.\.\/\.\.\/package\.json'\)\.\{\{buildIdField\}\}/);
  assert.match(stage,/DKTS-Android-V/);
  assert.match(stage,/dkts-v/);
  assert.doesNotMatch(stage,/previewVersionCode/);
  assert.match(require('../package.json').version,/^\d+\.\d+\.\d+$/);
  assert(require('node:fs').readFileSync(require('node:path').join(__dirname,'../android/app/build.gradle'),'utf8').includes("versionName '"+require('../package.json').version+"'"));
  assert.equal(classify(['tools/stage-dkds-host.cjs']).updateChannel,'full-app');
  const versioning=fs.readFileSync(path.join(root,'docs/RELEASE_VERSIONING.md'),'utf8');
  assert.match(versioning,/必须完整安装的变更.*递增程序包版本/);
  assert.match(versioning,/仅 CSS\/UI 热更新的变更.*保持当前/);
  const coreWorkflow=fs.readFileSync(path.join(root,'.github/workflows/dkts-framework-contract.yml'),'utf8');
  assert.match(coreWorkflow,/contains\(github\.event\.head_commit\.message, '\[DKTS-FINAL-BUILD\]'\)/);
  assert.match(coreWorkflow,/DKTS_FINAL_BUILD: 'true'/);
  assert.match(coreWorkflow,/update_channel == 'full-app'/);
  assert.match(coreWorkflow,/revision=\"\$CORE_BUILD_NUMBER\"/);
  assert.match(coreWorkflow,/actions\/workflows\/ui-update\.yml\/runs/);
  assert.match(coreWorkflow,/DKTS_BUILD_NUMBER: \$\{\{ needs\.resolve-build-identity\.outputs\.build_number \}\}/);
  const uiWorkflow=fs.readFileSync(path.join(root,'.github/workflows/ui-update.yml'),'utf8');
  assert.match(uiWorkflow,/DKTS canonical release sequence/);
  assert.match(uiWorkflow,/DKTS_BUILD_NUMBER/);
  assert.doesNotMatch(uiWorkflow,/gh release create/);
  assert.match(uiWorkflow,/DKTS_BUILD_NUMBER: \$\{\{ github\.run_number \}\}/);
  assert.doesNotMatch(uiWorkflow,/dkts-framework-contract\.yml\/runs/);
  assert.doesNotMatch(uiWorkflow,/build-ui-hot-bundle.js/);
  
});

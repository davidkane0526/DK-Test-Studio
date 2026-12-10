'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const pkg=require('../package.json');
const launcher=fs.readFileSync(path.join(root,'tools/launch-core-mainline.cjs'),'utf8');
const coreWorkflow=fs.readFileSync(path.join(root,'.github/workflows/dkts-framework-contract.yml'),'utf8');
const legacyWorkflow=path.join(root,'.github/workflows/fspro-android-stable-sign.yml');
test('main starts genuine DKDS Core; the old standalone shell is gone',()=>{
 assert.equal(pkg.scripts.start,'node tools/launch-core-mainline.cjs');
 for(const name of ['start:legacy','dist:win','dist:win:legacy','plugin:build','serve'])
  assert.equal(pkg.scripts[name],undefined,name);
 for(const dir of ['src','desktop','web','cli','android/app','integrations/dkds'])
  assert.equal(fs.existsSync(path.join(root,dir)),false,dir);
 assert.match(launcher,/const \{stage\}=require\('\.\/stage-dkds-host\.cjs'\)/);
 assert.match(launcher,/stage\(source,output\)/);
 assert.match(launcher,/staging\.appId!=='studio\.dk\.test'/);
});
test('every build uses the one DKDS main commit recorded here; no upstream DKDS writes or removed sign job',()=>{
 const {pin,source}=require('../tools/dkds-source.cjs');
 assert.equal(pin.branch,'main');assert.match(pin.commit,/^[0-9a-f]{40}$/);
 const workflows=path.join(root,'.github/workflows');
 for(const name of ['ci','core-pages','dkts-framework-contract','source-zip']){
  const text=fs.readFileSync(path.join(workflows,name+'.yml'),'utf8');
  // The commit is read from tools/dkds-pin.json when the workflow runs, never written in it:
  // the GitHub bot that follows DKDS may not edit workflow files.
  assert.deepEqual(text.match(/\b[0-9a-f]{40}\b/g)||[],[],name);
  assert.ok(text.includes('jq -r .commit tools/dkds-pin.json'),name);
  assert.ok(text.includes('ref: ${{ steps.dkds.outputs.commit }}'),name);
 }
 assert.equal(JSON.parse(fs.readFileSync(path.join(source(),'package.json'),'utf8')).version,pin.version);
 for(const name of ['launch-core-mainline','dev-preview','build-same-source-preview'])
  assert.doesNotMatch(fs.readFileSync(path.join(root,'tools',name+'.cjs'),'utf8'),/[0-9a-f]{40}/,name);
 assert.match(fs.readFileSync(path.join(root,'.gitignore'),'utf8'),/\.dkts-cache\//);
 assert.equal(fs.existsSync(legacyWorkflow),false);
});

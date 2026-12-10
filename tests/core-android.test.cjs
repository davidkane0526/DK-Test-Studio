'use strict';
// Android checks for the DKDS-derived Core build. The old standalone Android
// app was removed (R-20261210-002); only its signing fingerprint remains.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
test('Core Android keeps the stable DKTS package ID',()=>{
  const coreCI=read('.github/workflows/dkts-framework-contract.yml');
  assert.match(coreCI,/Regenerate offline DKDS Core WebView source/);
  assert.match(coreCI,/Launch real DKDS-derived Android Core Build on API 36 emulator/);
  assert.match(coreCI,/studio\.dk\.test/);
  const smoke=read('tools/run-core-android-smoke.sh');
  assert.match(smoke,/PACKAGE="studio\.dk\.test"/);
  assert.doesNotMatch(smoke,/studio\.dk\.test\.corepreview/);
});
test('Core Android Release requires the fixed DKTS signer',()=>{
  const release=read('.github/workflows/dkts-framework-contract.yml');
  assert.match(read('android/signing-certificate.sha256').trim(),/^[a-f0-9]{64}$/);
  assert.match(release,/CN=Android Debug/);
  const publisher=release.slice(release.indexOf('  publish-core-preview:'));
  assert.doesNotMatch(publisher,/TEST-SIGNED/);
  assert(!publisher.includes('DKTS_ANDROID_KEYSTORE_B64'));
  assert.match(release,/fixed DKTS Android signing identity is required/);
  assert.match(release,/android\/signing-certificate\.sha256/);
});
test('Core emulator checks record offline runtime failures',()=>{
  const smoke=read('tools/run-core-android-smoke.sh');
  assert.match(smoke,/runtime-errors\.txt/);
  assert.match(smoke,/ReactNativeJS:E/);
  assert.match(smoke,/FATAL EXCEPTION/);
  assert.match(smoke,/CORE_ANDROID_CRASH/);
});
test('Core Android builds real DKDS scientific plotting and records emulator evidence',()=>{
  const plugin=require('./workbench-source.cjs').workbenchSource();
  const coreCI=read('.github/workflows/dkts-framework-contract.yml');
  assert.match(plugin,/units\.plotGroup\.create/);
  assert.match(plugin,/frameGroup\.adoptPlot/);
  assert.match(plugin,/units\.scientificPlot\.create/);
  assert.match(coreCI,/Launch real DKDS-derived Android Core Build on API 36 emulator/);
  assert.match(coreCI,/Keep Android emulator screenshot and crash diagnostics when the job fails\r?\n\s+if: failure\(\)/);
});

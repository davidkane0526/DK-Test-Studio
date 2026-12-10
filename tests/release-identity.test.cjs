'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
test('package version and a-number are separate identities',()=>{
  const pkg=JSON.parse(read('package.json'));
  const identity=read('tools/core-build-identity.cjs');
  assert.match(pkg.version,/^\d+\.\d+\.\d+$/);
  assert.match(identity,/buildId:'a'\+buildNumber/);
  assert.match(identity,/versionCode=100000\+buildNumber/);
});
test('the canonical sequence and one unified Release share the same V/a identity',()=>{
  const ui=read('.github/workflows/ui-update.yml');
  const full=read('.github/workflows/dkts-framework-contract.yml')+read('tools/create-dkts-release.sh');
  const pkg=JSON.parse(read('package.json'));
  assert.match(ui,/DKTS canonical release sequence/);
  // No version in the run name: the GitHub bot that follows DKDS may not edit workflow files.
  assert(ui.includes('run-name: DKTS a${{ github.run_number }}'));
  assert.match(read('tools/resolve-core-build-identity.cjs'),/GITHUB_STEP_SUMMARY/);
  assert.match(ui,/DKTS_BUILD_NUMBER/);
  assert.doesNotMatch(ui,/gh release create/);
  assert.match(ui,/DKTS_BUILD_NUMBER: \$\{\{ github\.run_number \}\}/);
  assert.doesNotMatch(ui,/actions\/workflows\/dkts-framework-contract\.yml\/runs/);
  assert.match(ui,/DKTS_BUILD_NUMBER/);
  assert.doesNotMatch(ui,/gh release create/);
  assert.match(full,/publish-core-preview:/);
  assert.match(full,/actions\/workflows\/ui-update\.yml\/runs/);
  assert.match(full,/revision="\$CORE_BUILD_NUMBER"/);
  assert.match(full,/Build identity: \$UI_REV/);
  assert.match(full,/Android versionCode: \$\(\(100000\+\$\{UI_REV#a\}\)\)/);
  assert.match(full,/github\.event_name == 'push'/);
  assert.match(full,/github\.sha/);
  assert(full.includes('tag="dkts-v${app_version}-$UI_REV"'));
  assert.match(full,/DKTS-Core-UI-a/);
  assert.match(full,/hot_update_available/);
  assert.match(full,/--prerelease/);
  assert.match(full,/DKTS-Windows-V/);
  assert.match(full,/DKTS-Android-V/);
  const publisher=full.slice(full.indexOf('  publish-core-preview:'));
  assert.doesNotMatch(publisher,/TEST-SIGNED/);
  assert.match(full,/DKTS-4200A-Hardware-Capability-Database-v1\.json/);
  assert.doesNotMatch(full,/DKTS standalone complete package/);
});

test('Core Windows mainline builds the signed Setup and portable packages with the stable identity',()=>{
  const pkg=JSON.parse(read('package.json'));
  const coreCI=read('.github/workflows/dkts-framework-contract.yml');
  const release=read('.github/workflows/dkts-framework-contract.yml');
  assert.equal(pkg.build,undefined,'DKTS has no electron-builder config of its own');
  assert.equal(pkg.scripts.start,'node tools/launch-core-mainline.cjs');
  assert.match(coreCI,/Actual DKDS Core Electron boot/);
  assert.match(coreCI,/npx electron-builder --win nsis portable --x64 --publish never/);
  assert.match(release,/DKTS-Windows-V/);
  assert.ok(release.includes('studio.dk.test'));
  assert.match(release,/file -b/);
  assert.match(release,/SHA256SUMS\.txt/);
  // R-20261207-007/008: Setup next to the portable EXE; both signed in the trusted release job only.
  assert.match(release,/DKTS-Windows-Setup-V\$\{app_version\}-a\$revision\.exe/);
  const build=release.slice(release.indexOf('windows-core-preview:'),release.indexOf('android-core-preview:'));
  assert.doesNotMatch(build,/WINDOWS_SIGNING/);
  const publish=release.slice(release.indexOf('  publish-core-preview:'));
  assert.match(publish,/WINDOWS_SIGNING_PFX: \$\{\{ secrets\.WINDOWS_SIGNING_PFX \}\}/);
  assert.match(publish,/osslsigncode sign/);
  assert.match(publish,/Windows signer mismatch/);
  assert.match(JSON.parse(read('product.json')).update.windowsSigner,/^[0-9A-F]{40}$/);
});

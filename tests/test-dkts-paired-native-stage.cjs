#!/usr/bin/env node
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const root=path.resolve(process.argv[2]||'dist/dkts-framework-staging');
const metadata=JSON.parse(fs.readFileSync(path.join(root,'DKTS_FRAMEWORK_STAGING.json')));
const pin=require('../tools/dkds-pin.json');
const expected=require('../tools/dkts-paired-native.cjs');
assert.equal(metadata.upstream.verified,true);
assert.equal(metadata.upstream.commit,pin.commit);
assert.equal(metadata.upstream.sourceTreeSha256,pin.sourceTreeSha256);
assert.equal(metadata.pairedNativeProductFamily,'dkts');
assert.equal(metadata.smbPickerNativeProductFamily,'dkts');
const upstream=path.resolve(metadata.upstream.path);
for(const file of ['desktop/main-modules/paired-native-product.js','desktop/main-modules/paired-native-launcher.js','tools/windows/prepare-paired-helper-package.js','tools/windows/paired-native-source-pin.json','src/app/modules/paired-project-view.js','tools/windows/prepare-smb-picker-package.js','tools/windows/smb-picker-native-source-pin.json','tools/windows/test-smb-picker-owner.ps1','desktop/main-modules/smb-picker-owner-wire.js','desktop/main-modules/smb-picker-owner-client.js','desktop/main-modules/smb-picker-native-launcher.js','desktop/main-modules/smb-picker-native-bindings.js','desktop/main-modules/native-helper-update-drain.js','desktop/main-modules/shutdown-runtime.js','desktop/preload-modules/smb-picker-intent.js','src/core/services/connectivity-runtime.js','src/plugins/connectivity-center/smb-panel.js']){
 assert.ok(fs.readFileSync(path.join(root,file)).equals(fs.readFileSync(path.join(upstream,file))),'Shared native product source was rewritten: '+file);
}
const pkg=require(path.join(root,'package.json')),product=require(path.join(root,'src/core/host/product-profile.js'));
assert.equal(pkg.build.appId,'studio.dk.test');assert.equal(pkg.build.productName,'DK Test Studio');
assert.equal(pkg.build.win.executableName,'DK Test Studio');assert.equal(product.appId,pkg.build.appId);assert.equal(product.name,pkg.build.productName);
const native=require(path.join(root,'tools/windows/paired-native-source-pin.json'));
assert.ok(expected.validNativePin(native));
const pickerPin=require(path.join(root,'tools/windows/smb-picker-native-source-pin.json'));
assert.ok(expected.validSmbPickerNativePin(pickerPin));
assert.ok(expected.verifySmbPickerNative(root,pkg,product));
const family=require(path.join(root,'desktop/main-modules/paired-native-product.js')).forPackage(pkg,product);
assert.equal(family.family,'dkts');assert.equal(family.parentExe,'DK Test Studio.exe');assert.equal(family.profileName,'dkts-v1');
const launch=fs.readFileSync(path.join(root,'desktop/main-modules/paired-native-launcher.js'),'utf8');
assert.match(launch,/forProfile\(require\('\.\.\/\.\.\/src\/core\/host\/product-profile'\)\)/);
assert.match(launch,/path\.basename\(exe\)!==NATIVE_PRODUCT\.parentExe/);
assert.doesNotMatch(launch,/path\.basename\(exe\)!=='DK (Test|Data) Studio\.exe'/);
const prep=require(path.join(root,'tools/windows/prepare-paired-helper-package.js'));
const picker=require(path.join(root,'tools/windows/prepare-smb-picker-package.js'));
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'dkts-brand-stage-'));
try{
 const resources=path.join(temp,'resources');
 fs.mkdirSync(resources);
 fs.writeFileSync(path.join(temp,'DK Test Studio.exe'),'synthetic exact DKTS parent');
 fs.writeFileSync(path.join(resources,'app.asar'),'synthetic exact DKTS archive');
 const seal=prep.makeSeal(temp,pkg.version);
 assert.equal(seal.schema,2);assert.equal(seal.productFamily,'dkts');assert.equal(seal.appId,'studio.dk.test');assert.equal(seal.parentExe,'DK Test Studio.exe');
 assert.ok(prep.verifyParent(temp,seal));
 const pickerSeal=picker.fixedSeal(temp,seal);
 assert.equal(pickerSeal.schema,1);assert.equal(pickerSeal.role,'smb-picker-host-v1');assert.equal(pickerSeal.productFamily,'dkts');assert.equal(pickerSeal.appId,'studio.dk.test');assert.equal(pickerSeal.helperRelative,'resources/dkds-native/dkds-smb-picker-host.exe');
 assert.equal(pickerSeal.parentSha256,seal.parentSha256);assert.equal(pickerSeal.asarSha256,seal.asarSha256);assert.equal(pickerSeal.signerThumbprint,seal.signerThumbprint);
 assert.throws(()=>picker.fixedSeal(temp,{...seal,productFamily:'dkds'}));
 assert.throws(()=>prep.verifyParent(temp,{...seal,productFamily:'dkds'}));
 assert.throws(()=>prep.verifyParent(temp,{...seal,appId:'com.dk.datastudio'}));
 fs.renameSync(path.join(temp,'DK Test Studio.exe'),path.join(temp,'DK Data Studio.exe'));
 assert.throws(()=>prep.verifyParent(temp,seal));
 console.log('Exact derived DKTS family, independently pinned paired and SMB native members, sealed parent and wrong brand denial PASS');
}finally{fs.rmSync(temp,{recursive:true,force:true});}

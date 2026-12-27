'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const product=require('../tools/dkts-product.cjs');
const {validNativePin,validSmbPickerNativePin,applySmokeReadiness,FAMILY}=require('../tools/dkts-paired-native.cjs');
const {hookUpdates}=require('../tools/dkts-update.cjs');
const collect=fn=>{const rows=[];const result=fn((file,search,replace)=>rows.push({file,search,replace}));return {rows,result};};
test('shared native pin accepts only exact source contract, no identity override',()=>{
 const good={schema:1,repository:'davidkane0526/DK-Data-Studio',commit:'1'.repeat(40),tree:'2'.repeat(40),coreCargoLockBlob:'3'.repeat(40),standaloneCargoLockBlob:'4'.repeat(40),features:'electron-native-host',binary:'dkds-paired-project-host'};
 assert.equal(FAMILY,'dkts');assert.ok(validNativePin(good));
 for(const wrong of [{...good,repository:'other/repo'},{...good,commit:'main'},{...good,tree:'0'.repeat(40)},{...good,features:'fixture'},{...good,binary:'other'},{...good,extra:true}])assert.equal(validNativePin(wrong),false);
 const {rows}=collect(replace=>applySmokeReadiness(replace));
 assert.equal(rows.length,3);assert(rows.every(row=>row.file==='tools/windows/test-paired-native-owner.ps1'));
 const patch=rows.map(row=>row.replace).join('\n');
 assert.match(patch,/stable fixed Unit/);assert.match(patch,/应用并启动/);assert.match(patch,/应用并刷新/);assert.match(patch,/Find-LanPanelWitness/);assert.ok(patch.includes('if($names.Count -eq 1){$names[0]}'));
});
test('separate SMB picker source pin accepts the locked zero-feature binary only',()=>{
 const good={schema:1,repository:'davidkane0526/DK-Data-Studio',commit:'1'.repeat(40),tree:'2'.repeat(40),coreCargoLockBlob:'3'.repeat(40),standaloneCargoLockBlob:'4'.repeat(40),features:[],binary:'dkds-smb-picker-host'};
 assert.ok(validSmbPickerNativePin(good));
 assert.equal(validNativePin(good),false);
 for(const wrong of [{...good,repository:'other/repo'},{...good,commit:'main'},{...good,tree:'0'.repeat(40)},{...good,standaloneCargoLockBlob:'0'.repeat(40)},{...good,features:''},{...good,features:['fixture']},{...good,features:['electron-native-host']},{...good,binary:'dkds-paired-project-host'},{...good,extra:true}])assert.equal(validSmbPickerNativePin(wrong),false);
});
test('DKTS build identity patch preserves paired helper drain and legacy source',()=>{
 for(const pairedNative of [false,true]){
  const {rows}=collect(replace=>hookUpdates(replace,product.update,{pairedNative}));
  const ctor=rows.find(x=>x.file==='desktop/native-update.js'&&x.search.startsWith('function createPortableUpdater('));
  const ipc=rows.find(x=>x.file==='desktop/main-modules/online-update-ipc.js'&&x.search.startsWith('scriptPath:'));
  assert.match(ctor.replace,/currentBuildId='a0'/);
  assert.match(ipc.replace,/currentVersion,currentBuildId/);
  assert.equal(ctor.search.includes('prepareNativeReplacement'),pairedNative);
  assert.equal(ctor.replace.includes('prepareNativeReplacement=null,nativeReplacementFailed=()=>{}'),pairedNative);
  assert.equal(ipc.replace.includes('prepareNativeReplacement,nativeReplacementFailed'),pairedNative);
 }
});

test('versioned shared Core UIA proof is preserved; legacy pin still receives its adapter',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'dkts-proof-v2-'));
 try{
  const dir=path.join(root,'tools/windows');fs.mkdirSync(dir,{recursive:true});
  const script=path.join(dir,'test-paired-native-owner.ps1');
  fs.writeFileSync(script,'# old pinned script\n');
  assert.equal(collect(replace=>applySmokeReadiness(replace,root)).rows.length,3);
  for(const version of [2,3]){
   const modern=`\uFEFF# DKDS_SHARED_PAIRED_UI_PROOF_V${version}: exact physical hit and disclosure postconditions.\r\n`;
   fs.writeFileSync(script,modern);
   assert.equal(collect(replace=>applySmokeReadiness(replace,root)).rows.length,0);
   assert.equal(fs.readFileSync(script,'utf8'),modern);
  }
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

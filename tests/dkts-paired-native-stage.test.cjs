'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const product=require('../tools/dkts-product.cjs');
const {applyPairedNative,CORE,NATIVE,FAMILY}=require('../tools/dkts-paired-native.cjs');
const {hookUpdates}=require('../tools/dkts-update.cjs');
const collect=fn=>{const rows=[];const result=fn((file,search,replace)=>rows.push({file,search,replace}));return {rows,result};};
test('paired native stage accepts only exact pinned product and source',()=>{
 const {rows,result}=collect(replace=>applyPairedNative(replace,product,{commit:CORE,version:'3.72.104'}));
 assert.equal(result,true);assert.equal(FAMILY,'dkts');
 const patch=rows.map(x=>x.replace).join('\n');
 assert.match(patch,/NATIVE_PRODUCT\.appId!==.*studio\.dk\.test.*NATIVE_PRODUCT\.name!==.*DK Test Studio/);
 assert.match(patch,/productFamily:FAMILY,appId:APP_ID/);
 assert.match(patch,/receipt\.productFamily!==FAMILY/);
 assert.match(patch,/DKDS-Paired-Project\\dkts-v1/);
 assert.match(patch,new RegExp(NATIVE));
 assert.match(patch,/stable fixed Unit/);assert.match(patch,/应用并启动/);assert.match(patch,/应用并刷新/);assert.match(patch,/Find-LanPanelWitness/);assert.ok(patch.includes('if($names.Count -eq 1){$names[0]}'));assert.match(patch,/PASS actual basic LAN settings panel visible/);assert.match(patch,/Physical LAN panel did not open after bounded stable clicks/);
 assert.equal(rows.filter(x=>x.file==='desktop/main-modules/paired-native-launcher.js').length,3);
 assert.throws(()=>applyPairedNative(()=>assert.fail('unexpected patch'),{...product,appId:'com.dk.datastudio'},{commit:CORE,version:'3.72.104'}));
 assert.throws(()=>applyPairedNative(()=>assert.fail('unexpected patch'),product,{commit:CORE,version:'3.72.103'}));
 const old=collect(replace=>applyPairedNative(replace,product,{commit:'206a20c87125b59861e3dfe6b0b0c123c9e836a9',version:'3.72.103'}));
 assert.equal(old.result,false);assert.equal(old.rows.length,0);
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

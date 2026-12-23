'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {readCandidate}=require('./dkts-tauri-shadow.cjs');
const ordinary={GITHUB_ACTIONS:'true',GITHUB_REPOSITORY:'davidkane0526/DK-Test-Studio',GITHUB_REF:'refs/heads/feat/tauri-windows-shadow',DKTS_TAURI_SHADOW:'1'};
const proof={...ordinary,GITHUB_REF:'refs/heads/feat/tauri-signed-connected-hot-proof',DKTS_TAURI_SIGNED_MAIN_HOT_PROOF:'1',RUNNER_ENVIRONMENT:'github-hosted',DKDS_MAIN_HOT_SIGNED_PROOF:'1',DKDS_MAIN_HOT_FIXTURE_MINIMAL:'1',DKDS_MAIN_HOT_CONNECTIVITY_PROOF:'1',DKDS_SIGNED_MAIN_CONNECTED_PROOF:'1',DKDS_SIGNED_MAIN_PREFLIGHT_PROOF:'1'};
test('ordinary shadow branch remains exact and nonpublishing',()=>{
 assert.equal(readCandidate(ordinary).purpose,'nonpublishing-windows-tauri-shadow');
 assert.throws(()=>readCandidate({...ordinary,GITHUB_REF:'refs/heads/main'}),/isolation branch/);
 assert.throws(()=>readCandidate({...ordinary,DKTS_FINAL_BUILD:'1'}),/nonpublishing/);
});
test('signed-main branch alias requires every hosted proof marker and never admits release',()=>{
 assert.equal(readCandidate(proof).purpose,'nonpublishing-windows-tauri-shadow');
 for(const key of ['DKTS_TAURI_SIGNED_MAIN_HOT_PROOF','RUNNER_ENVIRONMENT','DKDS_MAIN_HOT_SIGNED_PROOF','DKDS_MAIN_HOT_FIXTURE_MINIMAL','DKDS_MAIN_HOT_CONNECTIVITY_PROOF','DKDS_SIGNED_MAIN_CONNECTED_PROOF','DKDS_SIGNED_MAIN_PREFLIGHT_PROOF']){
   const bad={...proof};delete bad[key];assert.throws(()=>readCandidate(bad),/isolation branch/,key);
 }
 for(const bad of [{...proof,GITHUB_REPOSITORY:'foreign/DK-Test-Studio'},{...proof,GITHUB_REF:'refs/heads/main'},
   {...proof,GITHUB_REF:'refs/heads/feat/anything'},{...proof,GITHUB_ACTIONS:'false',CI:'true'},{...proof,DKTS_FINAL_BUILD:'1'}])assert.throws(()=>readCandidate(bad));
});

const product={...ordinary,GITHUB_REF:'refs/heads/feat/tauri-full-product-hot-proof',DKTS_TAURI_SIGNED_MAIN_HOT_PROOF:'1',RUNNER_ENVIRONMENT:'github-hosted',DKDS_TAURI_OFFICIAL_HOT_MAIN:'1',DKDS_PRODUCT_FULL_PROOF:'1'};
test('full product proof uses exact separate hosted alias and rejects minimal fixture transport',()=>{
 assert.equal(readCandidate(product).purpose,'nonpublishing-windows-tauri-shadow');
 for(const key of ['DKTS_TAURI_SIGNED_MAIN_HOT_PROOF','RUNNER_ENVIRONMENT','DKDS_TAURI_OFFICIAL_HOT_MAIN','DKDS_PRODUCT_FULL_PROOF']){const bad={...product};delete bad[key];assert.throws(()=>readCandidate(bad),/isolation branch/);}
 for(const key of ['DKDS_MAIN_HOT_SIGNED_PROOF','DKDS_MAIN_HOT_FIXTURE_MINIMAL','DKDS_MAIN_HOT_CONNECTIVITY_PROOF','DKDS_SIGNED_MAIN_CONNECTED_PROOF'])assert.throws(()=>readCandidate({...product,[key]:'1'}),/isolation branch/);
 assert.throws(()=>readCandidate({...product,DKTS_FINAL_BUILD:'1'}),/nonpublishing/);
});

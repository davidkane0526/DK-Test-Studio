'use strict';
// Proof-only public-key overlay. Never invokes publisher, recovery, signer, or
// production branch guard; approved production CLI remains unchanged.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..'),release=require('../../tools/dkts-tauri-preview-release.cjs'),channel=require('../../tools/dkts-tauri-update-channel.cjs');
if(process.platform!=='win32'||process.env.GITHUB_ACTIONS!=='true'||process.env.RUNNER_ENVIRONMENT!=='github-hosted'||process.env.GITHUB_REPOSITORY!=='davidkane0526/DK-Test-Studio'||process.env.GITHUB_REF!=='refs/heads/feat/dkts-tauri-python-resource-proof'||process.env.DKTS_TAURI_SHADOW!=='1'||process.env.DKTS_FINAL_BUILD||!process.env.RUNNER_TEMP)throw Error('Hosted no-sign proof only');
for(const k of ['GH_TOKEN','TAURI_SIGNING_PRIVATE_KEY','TAURI_SIGNING_PRIVATE_KEY_PATH','TAURI_SIGNING_PRIVATE_KEY_PASSWORD'])if(process.env[k])throw Error('No signing/publishing credential may enter proof');
const stage=path.resolve(process.argv[2]),out=path.resolve(process.argv[3]),tmp=path.resolve(process.env.RUNNER_TEMP);
if(!out.toLowerCase().startsWith(tmp.toLowerCase()+path.sep)||path.basename(stage)!=='dkts-shadow')throw Error('Expected exact staged product and temporary overlay');
const spec=JSON.parse(fs.readFileSync(path.join(root,'updates/tauri-preview/release-request.json'),'utf8')),pub=path.join(root,'updates/tauri-preview/signing-public-key.pub');
const fingerprint='0b934e8cdf5b98d3700a95d0c67aed1d71ab3b4eb6b43e11bcfff7a8b0472a2e';
assert.equal(spec.publicKeySha256,fingerprint);assert.equal(spec.officialHotMain,true);
const version=release.validateRequest(spec,fs.readFileSync(pub),JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).version);
assert.equal(version,'0.3.175');
const evidence=JSON.parse(fs.readFileSync(path.join(stage,'DKTS_TAURI_SHADOW.json'),'utf8').replace(/^\uFEFF/,''));
assert.equal(evidence.dkdsCandidate,'e490f9c120c2315a1a464beb444de9188a5f29f1');
assert.equal(evidence.dkdsTreeDigest,'70b0a344d0feb429ac412b456f90b576758176fad25b3ce1ecc0d0aabdb1686a');
assert.equal(evidence.pluginVersion,'0.8.274');assert.equal(evidence.nativeAcceptance,true);
const overlay=channel.overlay({releaseVersion:version,publicKeyFile:pub,stage,publicKeySha256:fingerprint});
release.stageOfficialHotBaseline(stage);
fs.writeFileSync(out,JSON.stringify(overlay,null,2)+'\n',{flag:'wx'});
console.log('PASS proof-only existing official public-key overlay, reviewed exact Core and signed baseline; no signer or release action');

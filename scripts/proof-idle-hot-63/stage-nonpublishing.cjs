'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=fs.realpathSync(path.resolve(__dirname,'../..'));
const workspace=fs.realpathSync(process.env.GITHUB_WORKSPACE||'.');
if(process.env.GITHUB_ACTIONS!=='true'||process.env.RUNNER_ENVIRONMENT!=='github-hosted'||process.env.GITHUB_REPOSITORY!=='davidkane0526/DK-Test-Studio'||process.env.GITHUB_REF!=='refs/heads/proof/tauri-63-idle-hot-285-286'||process.env.DKTS_FINAL_BUILD||process.env.DKTS_TAURI_SHADOW!=='1'||process.env.TAURI_SIGNING_PRIVATE_KEY)throw Error('Isolated nonpublishing proof only.');
const stage=fs.realpathSync(path.join(workspace,'dkts-shadow'));
if(path.dirname(stage)!==workspace||path.dirname(root)!==workspace||path.basename(root)!=='dkts')throw Error('Unexpected staged proof paths');
const read=(p)=>JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const evidence=read(path.join(stage,'DKTS_TAURI_SHADOW.json'));
const expectedCore='122f8a0c8aa7d8cd208105e0884a7575d073fcad';
const expectedDigest='3b908356768102488cfad52cf05c6c380275f9a51583d296d09541a5f6b200ba';
if(evidence.dkdsCandidate!==expectedCore||evidence.dkdsTreeDigest!==expectedDigest||evidence.dktsCommit!==process.env.GITHUB_SHA||evidence.identity!=='studio.dk.test.tauripreview'||evidence.coreVersion!=='3.72.87'||evidence.pluginVersion!=='0.8.285'||evidence.plugin!=='com.dkts.keithley-4200'||evidence.nativeAcceptance!==false||evidence.hardwareTested!==false)throw Error('Unexpected exact source provenance');
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const raw=fs.readFileSync(path.join(stage,'src-tauri/dkts-tauri-canonical.dkplugin'));
if(raw.length!==2091295||sha(raw)!=='6e78f7dfbb90be96c485058600c9c922698c96136f6b51726a645c594d848f83')throw Error('Canonical .285 bytes differ from exact published baseline');
const history=fs.readFileSync(path.join(root,'updates/plugin-recovery/baseline-history.json'));
require(path.join(root,'tools/dkts-tauri-preview-release.cjs')).validateBaselineHistory(JSON.parse(history.toString('utf8')),'0.8.285',sha(raw)); 
fs.writeFileSync(path.join(stage,'src-tauri/dkts-official-baseline-history.json'),history,{flag:'wx'});
const key=fs.readFileSync(path.join(root,'updates/tauri-preview/signing-public-key.pub'),'utf8').trim();
if(sha(Buffer.from(key))!=='0b934e8cdf5b98d3700a95d0c67aed1d71ab3b4eb6b43e11bcfff7a8b0472a2e')throw Error('Exact official public key changed');
const file=path.join(stage,'src-tauri/tauri.conf.json'),config=read(file);
if(config.identifier!==evidence.identity||config.bundle.active!==false||config.bundle.createUpdaterArtifacts!==false||config.plugins?.updater)throw Error('Ordinary shadow protection changed');
// Configure the existing public verification key/channel in an unsigned
// non-distributable executable. No installer, private key, signing, upload,
// release workflow, or product ref is invoked.
config.version='0.3.183';
config.plugins={...config.plugins,updater:{pubkey:key,endpoints:['https://raw.githubusercontent.com/davidkane0526/DK-Test-Studio/refs/heads/feat/tauri-windows-shadow/updates/tauri-preview/latest.json'],requireSignedVersion:true,windows:{installMode:'quiet'}}};
fs.writeFileSync(file,JSON.stringify(config,null,2)+'\n');
console.log('EXACT CANDIDATE: Core .63 tree validated; exact canonical published .285; pinned public verification key; unsigned fixture only, bundle=false.');

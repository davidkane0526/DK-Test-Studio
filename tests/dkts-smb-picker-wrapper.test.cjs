'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const workflow=read('.github/workflows/dkts-framework-contract.yml');
const build=read('tools/build-dkts-paired-native.ps1'),repack=read('tools/repack-dkts-paired-native.ps1');
const section=workflow.slice(workflow.indexOf('  windows-paired-native-sign:'),workflow.indexOf('  windows-paired-native-repack:'));
const preflight=section.slice(section.indexOf('          set -euo pipefail'),section.indexOf('          test -n "$WINDOWS_SIGNING_PFX"')).split('\n').map(x=>x.slice(10)).join('\n');
const ordered=(text,...items)=>{let start=-1;for(const item of items){const next=text.indexOf(item,start+1);assert.ok(next>start,'Missing/out-of-order exact operation: '+item);start=next;}};
const pair='dkds-paired-project-host.exe',picker='dkds-smb-picker-host.exe';
const signer='1A4C0243E07E5F26E19E2ACACD2589A855D683B6';
test('two fixed signer inputs are independently hashed before touching the one existing signer, and exact outputs are passed separately',()=>{
 assert.ok(preflight.startsWith('set -euo pipefail'));assert.ok(!preflight.includes('WINDOWS_SIGNING'));assert.ok(!preflight.includes('osslsigncode'));
 ordered(section,'helper=unsigned/'+pair,'$EXPECTED_UNSIGNED_SHA256','picker=unsigned/'+picker,'$EXPECTED_SMB_PICKER_UNSIGNED_SHA256','find unsigned -mindepth 1 -maxdepth 1','test -n "$WINDOWS_SIGNING_PFX"','printf \'%s\' "$WINDOWS_SIGNING_PFX"','out=signed/'+pair,'-in "$helper" -out "$out"','test "$actual" = \''+signer+'\'','signed_sha=$(sha256sum "$out"','picker_out=signed/'+picker,'-in "$picker" -out "$picker_out"','test "$picker_actual" = \''+signer+'\'','smb_signed_sha=$(sha256sum "$picker_out"');
 assert.equal((section.match(/osslsigncode sign -pkcs12/g)||[]).length,2);
 assert.equal((section.match(/WINDOWS_SIGNING_PFX: \$\{\{ secrets\.WINDOWS_SIGNING_PFX \}\}/g)||[]).length,1);
 assert.equal((section.match(/WINDOWS_SIGNING_PASSWORD: \$\{\{ secrets\.WINDOWS_SIGNING_PASSWORD \}\}/g)||[]).length,1);
 assert.ok(workflow.includes('EXPECTED_SMB_PICKER_SIGNED_SHA256: '+'$'+'{{ needs.windows-paired-native-sign.outputs.smb_signed_sha }}'));
 assert.ok(workflow.includes('EXPECTED_SMB_SEAL_SHA256: '+'$'+'{{ needs.windows-core-preview.outputs.smb_seal_sha }}'));
 assert.ok(workflow.includes('EXPECTED_SMB_PICKER_UNSIGNED_SHA256: '+'$'+'{{ needs.windows-core-preview.outputs.smb_picker_sha }}'));
 for(const base of ['dist/paired-native-unsigned','signed'])for(const name of [pair,picker])assert.ok(workflow.includes(base+'/'+name));
});
test('fixed second member uses its own locked source, seal, stage and verifies both exact outer payloads without signer credentials',()=>{
 ordered(build,'prepare-paired-helper-package.js seal','prepare-smb-picker-package.js seal','paired-native-source-pin.json','--manifest-path paired-project-core/Cargo.toml --features electron-native-host --bin dkds-paired-project-host','smb-picker-native-source-pin.json','validSmbPickerNativePin','smb-target','git rev-parse HEAD:smb-picker-core/Cargo.lock','smb-picker-core/verify-core-lock.py','--manifest-path smb-picker-core/Cargo.toml --no-default-features --bin dkds-smb-picker-host','smb-target/release/'+picker,'win-unpacked paired-helper-seal.json paired-helper-build-info.json smb-picker-seal.json');
 const independent=build.split('\n').filter(l=>l.includes('--manifest-path smb-picker-core/Cargo.toml'));assert.equal(independent.length,2);assert.ok(independent.every(l=>l.includes('--no-default-features')&&!l.includes('--features')));
 for(const s of [build,repack])assert.ok(s.includes('Signing credentials must not reach'));
 ordered(repack,'EXPECTED_SMB_PICKER_SIGNED_SHA256','EXPECTED_SMB_SEAL_SHA256','prepare-paired-helper-package.js stage','dist/smb-picker-build/'+picker,'prepare-smb-picker-package.js stage','prepare-paired-helper-package.js repack','prepare-smb-picker-package.js verify',"$names=@(@{kind='portable'","kind='setup'",'foreach($entry in $names)','p.verifyStage(process.env.DKDS_FINAL_PAIRED_PAYLOAD,record)','p.verifyEmbeddedSeal(process.env.DKDS_FINAL_PAIRED_PAYLOAD,record)','p.verifySignedStage(process.env.DKDS_FINAL_PAIRED_PAYLOAD,r,s,first)');
 assert.ok(repack.includes("'app-64.7z'"));
 ordered(repack,'p.verifySignedStage(process.env.DKDS_FINAL_PAIRED_PAYLOAD,r,s,first)','tools/windows/test-paired-native-owner.ps1 -ExecutablePath $runtime','tools/windows/test-smb-picker-owner.ps1 -ExecutablePath $runtime');
 assert.ok(workflow.includes('RUNNER_ENVIRONMENT: '+'$'+'{{ runner.environment }}'));
});
test('actual pre-secret shell rejects missing, altered, swapped, redirected or extra members before any secret is used',{skip:process.platform!=='linux'},()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'dkts-fixed-smb-preflight-'));
 const dir=path.join(root,'unsigned');fs.mkdirSync(dir);
 const a=Buffer.from('synthetic fixed paired bytes'),b=Buffer.from('synthetic independent picker bytes');
 const sha=v=>crypto.createHash('sha256').update(v).digest('hex');
 const env={PATH:process.env.PATH,LANG:'C',EXPECTED_UNSIGNED_SHA256:sha(a),EXPECTED_SMB_PICKER_UNSIGNED_SHA256:sha(b)};
 const first=path.join(dir,pair),second=path.join(dir,picker);
 const run=(extra={})=>spawnSync('bash',['-c',preflight],{cwd:root,env:{...env,...extra},encoding:'utf8'}).status;
 try{
  fs.writeFileSync(first,a);fs.writeFileSync(second,b);assert.equal(run(),0);
  assert.notEqual(run({EXPECTED_SMB_PICKER_UNSIGNED_SHA256:sha(a)}),0);
  assert.notEqual(run({EXPECTED_UNSIGNED_SHA256:'not-a-digest'}),0);
  fs.writeFileSync(second,a);assert.notEqual(run(),0);
  fs.writeFileSync(first,b);assert.notEqual(run(),0);
  fs.writeFileSync(first,a);fs.rmSync(second);assert.notEqual(run(),0);
  fs.symlinkSync(first,second);assert.notEqual(run({EXPECTED_SMB_PICKER_UNSIGNED_SHA256:sha(a)}),0);
  fs.rmSync(second);fs.writeFileSync(second,b);
  fs.writeFileSync(path.join(dir,'unexpected.exe'),'extra');assert.notEqual(run(),0);
  fs.rmSync(path.join(dir,'unexpected.exe'));fs.mkdirSync(path.join(dir,'unexpected'));assert.notEqual(run(),0);
  fs.rmdirSync(path.join(dir,'unexpected'));assert.equal(run(),0);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

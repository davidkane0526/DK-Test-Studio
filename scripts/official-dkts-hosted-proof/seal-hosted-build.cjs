'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const known=Object.freeze([
 ['overlay','root','owned-overlay.json'],
 ['built','root','target/release/dkds-tauri-desktop.exe'],
 ['nativeInput','root','official-dkts-proof-native-input.ps1'],
 ['owner','stage','src-tauri/src/main.rs'],
 ['update','stage','src-tauri/src/official_dkts_plugin.rs'],
 ['witness','stage','src-tauri/src/official_dkts_hosted_witness.rs'],
 ['activity','stage','src-tauri/src/activity_windows.rs'],
 ['renderer','stage','dist/tauri-web/src/generated/runtime/app.js'],
 ['kernel','stage','dist/tauri-web/src/generated/runtime/plugin-kernel.js'],
 ['bundleInventory','stage','dist/tauri-builtin-plugin-export.tsv'],
]);
function requiredFile(root,file){
 const absolute=path.resolve(root,file);
 assert.equal(fs.realpathSync(absolute).toLowerCase(),absolute.toLowerCase(),'Unexpected relocated fixture file');
 const stat=fs.lstatSync(absolute);assert.ok(stat.isFile()&&stat.size>0&&stat.size<=256*1024*1024,'Unexpected fixture file size');
 return absolute;
}
function buildFingerprint(root,stage,mode){
 assert.ok(['valid','tamper','stale'].includes(mode),'Unsupported fixture mode');
 assert.ok(/^[a-z]:/i.test(root),'Hosted Windows paths only');
 const modes={root,stage};
 return {mode,entries:Object.fromEntries(known.map(([key,scope,file])=>[
  key,createHash('sha256').update(fs.readFileSync(requiredFile(modes[scope],file))).digest('hex')
 ]))};
}
function rootGuard(root){
 if(process.platform!=='win32'||process.env.GITHUB_ACTIONS!=='true'||process.env.RUNNER_ENVIRONMENT!=='github-hosted')throw Error('Hosted Windows only');
 root=fs.realpathSync(root);const parent=fs.realpathSync(process.env.RUNNER_TEMP);
 assert.ok(path.dirname(root).toLowerCase()===parent.toLowerCase()&&/^dkts-official-proof-[a-f0-9]{32}$/i.test(path.basename(root)),'Invalid fixture root');
 return root;
}
function verify(root,stage,mode,exe){
 const expected=requiredFile(root,'target/release/dkds-tauri-desktop.exe');
 assert.equal(fs.realpathSync(exe).toLowerCase(),expected.toLowerCase(),'Fixture executable is outside the exact build target');
 const receipt=JSON.parse(fs.readFileSync(requiredFile(root,'build-witness.json'),'utf8'));
 assert.deepEqual(buildFingerprint(root,stage,mode),receipt,'Fixture stage/build changed following sealing');
}
module.exports={verify,rootGuard};
if(require.main===module){
 const root=rootGuard(process.argv[2]);
 assert.equal(process.argv.length,4);
 fs.writeFileSync(path.join(root,'build-witness.json'),JSON.stringify(buildFingerprint(root,fs.realpathSync('.'),process.argv[3])),{flag:'wx'});
}

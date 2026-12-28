'use strict';
// Signed recovery-compatible lane. Legacy plugin-2/latest.json stays 0.8.258.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict'),{execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const schema='dkts-plugin-channel-v1',id='com.dkts.keithley-4200',apiVersion='1.19.0';
const base='https://davidkane0526.github.io/DK-Test-Studio/plugin-2/',name='latest-recovery.json',keyHash='0b934e8cdf5b98d3700a95d0c67aed1d71ab3b4eb6b43e11bcfff7a8b0472a2e';
const keyPath=path.join(root,'updates/plugin-recovery/signing-public-key.pub');
const hex40=/^[a-f0-9]{40}$/,hex64=/^[a-f0-9]{64}$/,versionPattern=/^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/;
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const compare=(a,b)=>{const x=a.split('.').map(Number),y=b.split('.').map(Number);for(let i=0;i<3;i++)if(x[i]!==y[i])return Math.sign(x[i]-y[i]);return 0};
const filename=v=>'DKTS-4200A-native-v'+v+'.dkplugin';
// Preserve every published .259–.286 descriptor byte contract. The first
// optional KULT range-v2 resource requires the actual compatible Core source
// version in BOTH Electron and Tauri, not their branded app version numbers.
function minimumCoreVersionFor(v){
 if(!versionPattern.test(v||'')||compare(v,'0.8.259')<0)throw Error('Invalid recovery release version');
 return compare(v,'0.8.287')>=0?'3.72.126':'3.72.87';
}
function bounded(file,limit){const stat=fs.lstatSync(file);if(!stat.isFile()||stat.size<1||stat.size>limit)throw Error('Invalid artifact length: '+path.basename(file));return fs.readFileSync(file)}
function validDescriptor(raw){
 if(!Buffer.isBuffer(raw)||!raw.length||raw.length>16384)throw Error('Invalid recovery descriptor length');
 const row=JSON.parse(raw.toString('utf8'));
 const keys=['schema','id','version','apiVersion','minimumCoreVersion','packageFormat','bytes','sha256','file','url','commit','publishedAt'];
 if(!row||Object.getPrototypeOf(row)!==Object.prototype||Object.keys(row).sort().join('|')!==keys.sort().join('|')||row.schema!==schema||row.id!==id||row.apiVersion!==apiVersion||row.packageFormat!==2||!versionPattern.test(row.version||'')||compare(row.version,'0.8.259')<0||row.minimumCoreVersion!==minimumCoreVersionFor(row.version)||!Number.isSafeInteger(row.bytes)||row.bytes<1||row.bytes>10*1024*1024||!hex64.test(row.sha256||'')||!hex40.test(row.commit||'')||row.file!==filename(row.version)||row.url!==base+row.file||typeof row.publishedAt!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(row.publishedAt)||new Date(row.publishedAt).toISOString()!==row.publishedAt)throw Error('Invalid recovery-compatible descriptor');
 // Reject duplicate JSON keys, hidden trailing data and noncanonical encoding.
 if(!Buffer.from(JSON.stringify(row,null,2)+'\n').equals(raw))throw Error('Noncanonical recovery descriptor');
 return row;
}
function validatePackage(row,archive,reader,source){
 if(archive.length!==row.bytes||sha(archive)!==row.sha256)throw Error('Archive length or SHA mismatch');
 const decoded=reader(archive,{id:row.id,version:row.version,apiVersion:row.apiVersion,packageFormat:row.packageFormat,bytes:row.bytes,sha256:row.sha256});
 const {manifest}=decoded;
 if(manifest.id!==id||manifest.version!==row.version||manifest.apiVersion!==apiVersion||manifest.pluginType!=='workbench'||manifest.workspace?.activity!=='dkts-keithley-4200'||manifest.window?.activity!=='dkts-keithley-4200'||manifest.systemCritical===true)throw Error('Unexpected signed package identity');
 if(source)assert.deepEqual(decoded,source,'Native plugin ZIP differs from approved release source');
 return row;
}
function exactKey(file=keyPath){const key=bounded(file,4096).toString('utf8').trim();if(sha(key)!==keyHash)throw Error('Dedicated public key fingerprint mismatch');return key;}
function signatureVerifier(key,index,sig){
 exactKey(key);bounded(sig,4096);
 const env={...process.env};for(const n of ['GH_TOKEN','GITHUB_TOKEN','TAURI_SIGNING_PRIVATE_KEY','TAURI_SIGNING_PRIVATE_KEY_PATH','TAURI_SIGNING_PRIVATE_KEY_PASSWORD'])delete env[n];
 execFileSync('cargo',['+stable','run','--locked','--quiet','--manifest-path',path.join(root,'tools/fixtures/tauri-preview-update-verifier/Cargo.toml'),'--','--baseline-signature',key,index,sig],{env,stdio:'pipe'});
}
function unsignedDirectory(dir,reader){
 const raw=bounded(path.join(dir,name),16384),row=validDescriptor(raw),archive=bounded(path.join(dir,row.file),10*1024*1024);validatePackage(row,archive,reader);
 if(JSON.stringify(fs.readdirSync(dir).sort())!==JSON.stringify([name,row.file].sort()))throw Error('Unexpected unsigned artifact inventory');return row;
}
function verifiedDirectory(dir,reader,verify=signatureVerifier){
 const index=path.join(dir,name),sig=index+'.sig';const raw=bounded(index,16384),row=validDescriptor(raw);
 verify(keyPath,index,sig);const archive=bounded(path.join(dir,row.file),10*1024*1024);validatePackage(row,archive,reader);
 const files=fs.readdirSync(dir).sort();if(JSON.stringify(files)!==JSON.stringify([name,name+'.sig',row.file].sort()))throw Error('Unexpected compatible release artifact inventory');
 return {row,raw,archive,signature:bounded(sig,4096)};
}
function prepare({sourceRoot,dist,out,commit,version,reader}){
 const git=(...args)=>execFileSync('git',['-C',sourceRoot,...args],{encoding:'utf8'}).trim();
 if(!hex40.test(commit)||git('rev-parse','HEAD')!==commit||git('status','--porcelain','--untracked-files=no'))throw Error('Approved immutable source checkout required');
 const source=require(path.join(sourceRoot,'tools/native-plugin-source.cjs')).readSource(sourceRoot);
 if(source.manifest.version!==version)throw Error('Plugin version differs from release request');
 const archive=bounded(path.join(dist,filename(version)),10*1024*1024);
 const row={schema,id,version,apiVersion,minimumCoreVersion:minimumCoreVersionFor(version),packageFormat:2,bytes:archive.length,sha256:sha(archive),file:filename(version),url:base+filename(version),commit,publishedAt:new Date(git('show','-s','--format=%cI','HEAD')).toISOString()};
 const raw=Buffer.from(JSON.stringify(row,null,2)+'\n');validDescriptor(raw);validatePackage(row,archive,reader,source);
 fs.mkdirSync(out,{recursive:false});fs.writeFileSync(path.join(out,row.file),archive,{flag:'wx'});fs.writeFileSync(path.join(out,name),raw,{flag:'wx'});return row;
}
function coreReader(core){return require(path.resolve(core,'desktop/plugin-package-reader.js')).readPinnedPluginPackage;}
if(require.main===module){const [action,...args]=process.argv.slice(2);if(action==='prepare'&&args.length===6){const [sourceRoot,dist,out,commit,version,core]=args;console.log(JSON.stringify(prepare({sourceRoot:path.resolve(sourceRoot),dist,out,commit,version,reader:coreReader(core)})));}else if(action==='unsigned'&&args.length===2){console.log(JSON.stringify(unsignedDirectory(args[0],coreReader(args[1]))));}else if(action==='verify'&&args.length===2){const [dir,core]=args;console.log(JSON.stringify(verifiedDirectory(dir,coreReader(core)).row));}else throw Error('Usage: prepare SOURCE DIST OUT COMMIT VERSION CORE | verify DIRECTORY CORE');}
module.exports={validDescriptor,validatePackage,unsignedDirectory,verifiedDirectory,prepare,exactKey,sha,filename,compare,minimumCoreVersionFor,name,base,keyHash};

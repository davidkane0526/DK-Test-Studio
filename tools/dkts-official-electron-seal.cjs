'use strict';
// Seal the existing dedicated official recovery public key and exact SDK
// baseline in the immutable DKTS app.asar. No signing secret is read here.
const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto');
const {readSource}=require('./native-plugin-source.cjs');
const {exactKey,keyHash}=require('./plugin-recovery-channel.cjs');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function historyFor(history,version,digest){
 if(!Array.isArray(history)||history.length>128||!/^[a-f0-9]{64}$/.test(digest||''))throw Error('Invalid signed-build baseline history.');
 const compare=(a,b)=>{const re=/^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/;if(!re.test(a)||!re.test(b))throw Error('Invalid baseline version.');const x=a.split('.').map(Number),y=b.split('.').map(Number);return x[0]-y[0]||x[1]-y[1]||x[2]-y[2];};
 const historicalBaselines=[],versions=new Set(),digests=new Set();for(const row of history){if(!row||Object.keys(row).length!==2||!/^[a-f0-9]{64}$/.test(row.sha256||'')||versions.has(row.version)||digests.has(row.sha256)||compare(row.version,version)>0||row.version===version&&row.sha256!==digest)throw Error('Invalid signed-build baseline history entry.');versions.add(row.version);digests.add(row.sha256);if(row.version!==version)historicalBaselines.push(row);}
 if(!versions.has(version))throw Error('Record the exact current SDK baseline version and digest before packaging.');
 return historicalBaselines.map(row=>({...row}));
}
function create({dktsRoot,coreRoot,coreVersion,manifest}){
 const {writePackage,readPackage}=require(path.join(coreRoot,'tools/sdk/plugin-package-codec.js'));
 const model=readSource(dktsRoot),version=model.manifest.version;
 if(manifest.id!=='com.dkts.keithley-4200'||manifest.version!==version||model.manifest.id!==manifest.id||JSON.stringify(manifest)!==JSON.stringify(model.manifest))throw Error('Official DKTS seal baseline differs from staged built-in.');
 const archive=writePackage(model),digest=sha(archive);
 const decoded=readPackage(archive,{bytes:archive.length,sha256:digest,id:manifest.id,version,apiVersion:manifest.apiVersion,packageFormat:2});
 if(decoded.manifest.version!==version||decoded.manifest.id!==manifest.id)throw Error('Official DKTS seal archive roundtrip mismatch.');
 const key=exactKey(path.join(dktsRoot,'updates/plugin-recovery/signing-public-key.pub'));
 if(sha(key)!==keyHash)throw Error('Dedicated official DKTS public fingerprint mismatch.');
 const historyFile=path.join(dktsRoot,'updates/plugin-recovery/baseline-history.json'),history=fs.existsSync(historyFile)?JSON.parse(fs.readFileSync(historyFile,'utf8')):[];
 if(!Array.isArray(history)||history.length>128)throw Error('Invalid signed-build baseline history.');
 const historicalBaselines=historyFor(history,version,digest);
 const seal={schema:1,appId:'studio.dk.test',encodedPublicKey:key,expectedKeySha256:keyHash,coreVersion,baselineVersion:version,baselineArchiveSha256:digest,historicalBaselines};
 return {archive,seal};
}
function write({dktsRoot,coreRoot,coreVersion,manifest,pkg}){
 const {archive,seal}=create({dktsRoot,coreRoot,coreVersion,manifest});
 if(pkg.build?.appId!==seal.appId||pkg.sdkExportIdentity?.coreVersion!==coreVersion||!Array.isArray(pkg.build.files))throw Error('Cannot seal a non-DKTS derived distribution.');
 const entries=[['config/dkts-official-plugin-seal.json',Buffer.from(JSON.stringify(seal,null,2)+'\n')],['src/generated/dkts-official-baseline.dkplugin',archive]];
 for(const [relative,bytes] of entries){const target=path.join(coreRoot,relative);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,bytes,{flag:'wx'});if(!pkg.build.files.includes(relative))pkg.build.files.push(relative);}
 return seal;
}
module.exports=Object.freeze({create,write,historyFor});
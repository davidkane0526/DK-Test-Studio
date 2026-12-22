'use strict';
// Disposable-key rehearsal only; no lasting signing material or release write.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const api=require('./dkts-tauri-update-channel.cjs');
const [mode,dir,stage,source]=process.argv.slice(2);
if(process.env.GITHUB_ACTIONS!=='true'||process.env.GITHUB_REPOSITORY!=='davidkane0526/DK-Test-Studio'||process.env.GITHUB_REF!=='refs/heads/feat/tauri-windows-shadow'||!dir||!stage||!process.env.RUNNER_TEMP||!path.resolve(dir).startsWith(path.resolve(process.env.RUNNER_TEMP)+path.sep))throw Error('Dedicated hosted runner rehearsal only.');
const config=JSON.parse(fs.readFileSync(path.join(stage,'src-tauri/tauri.conf.json'),'utf8'));
if(!/^(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})$/.test(config.version))throw Error('Expected numeric staged version.');
const active=JSON.parse(fs.readFileSync(path.join(__dirname,'../updates/tauri-preview/latest.json'),'utf8')).version;
if(!/^(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})$/.test(active))throw Error('Expected current dedicated preview version.');
const activeParts=active.split('.').map(Number),baseParts=config.version.split('.').map(Number);
let useActive=false;
for(let i=0;i<3;i++){if(activeParts[i]!==baseParts[i]){useActive=activeParts[i]>baseParts[i];break;}}
const parts=useActive?activeParts:baseParts;
if(parts[2]>=999999999)throw Error('No next patch version.'); parts[2]++;const version=parts.join('.');
const privateKey=path.join(dir,'disposable.key'),publicKeyFile=privateKey+'.pub';
function cli(args,env={}){
 const npx=process.platform==='win32'?'npx.cmd':'npx';
 const argv=['--offline','--yes','--package','@tauri-apps/cli@2.12.1','tauri',...args];
 const x=spawnSync(npx,process.platform==='win32'?argv.map(a=>/\s/.test(a)?'"'+a+'"':a):argv,{cwd:dir,env:{...process.env,...env},encoding:'utf8',shell:process.platform==='win32',windowsHide:true,timeout:120000});
 if(x.error||x.status!==0)throw Error('Disposable signer failed.');
}
if(mode==='prepare'){
 fs.mkdirSync(dir);
 cli(['signer','generate','--ci','-p','dkts-disposable-release-proof','-w',privateKey]);
 const publicKeySha256=crypto.createHash('sha256').update(api.publicKey(publicKeyFile)).digest('hex');
 const overlay=api.overlay({releaseVersion:version,publicKeyFile,stage,publicKeySha256});
 fs.writeFileSync(path.join(dir,'overlay.json'),JSON.stringify(overlay,null,2),{flag:'wx'});
 console.log(version);
}else if(mode==='version')console.log(version);
else if(mode==='sign'){
 if(!source)throw Error('Expected generated NSIS installer.');
 const artifact=path.join(dir,api.installerName(version));
 fs.copyFileSync(source,artifact,fs.constants.COPYFILE_EXCL);
 cli(['signer','sign','--app-version',version,artifact],{TAURI_SIGNING_PRIVATE_KEY_PATH:privateKey,TAURI_SIGNING_PRIVATE_KEY_PASSWORD:'dkts-disposable-release-proof'});
 const signatureFile=artifact+'.sig';
 const index=api.index({releaseVersion:version,publicKeyFile,artifact,signatureFile,publishedAt:new Date().toISOString().replace(/\.\d+Z$/,'Z')});
 const sourceCommit=process.env.GITHUB_SHA,corePin=JSON.parse(fs.readFileSync(path.join(__dirname,'dkds-tauri-candidate.json'),'utf8'));
 if(!/^[a-f0-9]{40}$/.test(sourceCommit||''))throw Error('Expected exact disposable hosted checkout.');
 const indexPath=path.join(dir,'proof-index.json'),baseline=path.join(dir,'DKTS-Tauri-UI-baseline.json');
 fs.writeFileSync(indexPath,JSON.stringify(index),{flag:'wx'});
 (async()=>{
   const row=await require('./dkts-provenance.cjs').generate({sourceCommit,staged:path.join(dir,'staged-ui-baseline'),corePin,
     buildFloor:0,indexPath,installerPath:artifact,installerSigPath:signatureFile});
   fs.writeFileSync(baseline,JSON.stringify(row),{flag:'wx'});
   cli(['signer','sign',baseline],{TAURI_SIGNING_PRIVATE_KEY_PATH:privateKey,TAURI_SIGNING_PRIVATE_KEY_PASSWORD:'dkts-disposable-release-proof'});
   const verifyEnv={...process.env};
   for(const k of ['GH_TOKEN','GITHUB_TOKEN','TAURI_SIGNING_PRIVATE_KEY','TAURI_SIGNING_PRIVATE_KEY_PATH','TAURI_SIGNING_PRIVATE_KEY_PASSWORD'])delete verifyEnv[k];
   const run=args=>require('node:child_process').execFileSync('cargo',['+stable','run','--locked','--quiet','--manifest-path',
     path.join(__dirname,'fixtures/tauri-preview-update-verifier/Cargo.toml'),'--',...args],{stdio:'pipe',env:verifyEnv});
   const fingerprint=crypto.createHash('sha256').update(fs.readFileSync(publicKeyFile,'utf8').trim()).digest('hex');
   const evidence=await require('./verify-dkts-provenance.cjs').verify({baseline,signature:baseline+'.sig',pubkey:publicKeyFile,
     publicKeySha256:fingerprint,index:indexPath,installer:artifact,installerSig:signatureFile,
     installerVerifier:run,detachedVerifier:run,output:path.join(dir,'verified-css-baseline')});
   if(evidence.sourceCommit!==sourceCommit||evidence.buildFloor!==0||evidence.coreCommit!==corePin.commit||
      evidence.coreSourceTreeSha256!==corePin.sourceTreeSha256||evidence.coreVersion!==corePin.version)
       throw Error('Wrong DKTS baseline source identity');
   console.log('PASS dedicated DKTS preview NSIS and disposable versioned update signature.');
   console.log('PASS actual signed DKTS UI baseline bound to installer bytes and four exact staged CSS files.');
 })().catch(error=>{console.error(error.message);process.exitCode=1;});
}else throw Error('Expected prepare|version|sign.');

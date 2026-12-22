'use strict';
// Disposable-key rehearsal only; no lasting signing material or release write.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const api=require('./dkts-tauri-update-channel.cjs');
const [mode,dir,stage,source]=process.argv.slice(2);
if(process.env.GITHUB_ACTIONS!=='true'||process.env.GITHUB_REPOSITORY!=='davidkane0526/DK-Test-Studio'||process.env.GITHUB_REF!=='refs/heads/feat/tauri-windows-shadow'||!dir||!stage||!process.env.RUNNER_TEMP||!path.resolve(dir).startsWith(path.resolve(process.env.RUNNER_TEMP)+path.sep))throw Error('Dedicated hosted runner rehearsal only.');
const config=JSON.parse(fs.readFileSync(path.join(stage,'src-tauri/tauri.conf.json'),'utf8'));
if(!/^(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})$/.test(config.version))throw Error('Expected numeric staged version.');
const parts=config.version.split('.').map(Number); if(parts[2]>=999999999)throw Error('No next patch version.'); parts[2]++;const version=parts.join('.');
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
 api.index({releaseVersion:version,publicKeyFile,artifact,signatureFile:artifact+'.sig',publishedAt:new Date().toISOString().replace(/\.\d+Z$/,'Z')});
 console.log('PASS dedicated DKTS preview NSIS and disposable versioned update signature.');
}else throw Error('Expected prepare|version|sign.');

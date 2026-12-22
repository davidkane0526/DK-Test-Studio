'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto');
const provenance=require('./verify-dkts-provenance.cjs');
const releaseTools=()=>require('./dkts-tauri-preview-release.cjs');
const repo='davidkane0526/DK-Test-Studio',branch='feat/tauri-windows-shadow';
const root=path.resolve(__dirname,'..'),folder='updates/tauri-preview/';
const pubkey=path.join(root,folder,'signing-public-key.pub');
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const sha=/^[a-f0-9]{40}$/;
const version=/^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;
function expected(){
 const event=JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH,'utf8'));
 const head=process.env.GITHUB_SHA,source=cp.execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
 if(process.env.GITHUB_ACTIONS!=='true'||process.env.GITHUB_REPOSITORY!==repo||
    process.env.GITHUB_REF!=='refs/heads/'+branch||!sha.test(head)||source!==head||
    !event.head_commit?.message?.includes('[dkts-tauri-ui-hot-publish]')||
    event.head_commit?.message?.includes('[dkts-tauri-ui-hot-published]'))
   throw Error('Not an exact authorized DKTS Tauri preview CSS publication');
 return head;
}
const decode=body=>Buffer.from(body.content,'base64');
async function branchFile(name,ref,cap,optional=false){
 const info=await releaseTools().github('/repos/'+repo+'/contents/'+name+'?ref='+ref,{},optional);
 if(!info)return null;
 if(info.type!=='file'||info.encoding!=='base64'||!Number.isSafeInteger(info.size)||info.size<1||info.size>cap)
   throw Error('Invalid fixed branch asset');
 const bytes=decode(info);
 if(bytes.length!==info.size)throw Error('Fixed branch asset bytes differ');
 return bytes;
}
function run(cargoManifest,args){
 const env={...process.env};
 for(const key of ['GH_TOKEN','GITHUB_TOKEN','TAURI_SIGNING_PRIVATE_KEY','TAURI_SIGNING_PRIVATE_KEY_PATH','TAURI_SIGNING_PRIVATE_KEY_PASSWORD'])delete env[key];
 return cp.execFileSync('cargo',['+stable','run','--locked','--quiet','--manifest-path',cargoManifest,'--',...args],
  {cwd:root,encoding:'utf8',env});
}
const installedVerifier=args=>run('tools/fixtures/tauri-preview-update-verifier/Cargo.toml',args);
const sameSheets=(a,b)=>a.length===b.length&&a.every(x=>b.some(y=>x.path===y.path&&x.sha256===y.sha256));
async function prepare(scratch,stage,core){
 const head=expected();
 const pin=require('./dkts-tauri-shadow.cjs').readCandidate();
 const staged=JSON.parse(fs.readFileSync(path.join(stage,'DKTS_TAURI_SHADOW.json'),'utf8'));
 if(staged.dktsCommit!==head||staged.dkdsCandidate!==pin.commit||
    staged.dkdsTreeDigest!==pin.sourceTreeSha256||staged.coreVersion!==pin.version||
    staged.identity!=='studio.dk.test.tauripreview'||staged.protectExistingData!==true)
  throw Error('Wrong staged DKTS or pinned Core');
 if(cp.execFileSync('git',['rev-parse','HEAD'],{cwd:core,encoding:'utf8'}).trim()!==pin.commit)
  throw Error('Wrong native verifier Core checkout');
 const patchVerifier=args=>run(path.join(core,'scripts/fixtures/tauri-ui-hot-preflight/Cargo.toml'),args).trim();
 const generator=require(path.join(stage,'scripts/tauri-ui-hot-bundle.cjs'));
 if(await releaseTools().branchHead()!==head)throw Error('Preview branch advanced');
 const index=await branchFile(folder+'latest.json',head,16384);
 const current=JSON.parse(index),v=current.version;
 if(!version.test(v||''))throw Error('Invalid active application version');
 const prefix='https://github.com/'+repo+'/releases/download/dkts-tauri-preview-v'+v+'/';
 const exe='DK-Test-Studio-Tauri-Preview-Setup-'+v+'-x64.exe',base='DKTS-Tauri-UI-baseline.json';
 if(current.platforms?.['windows-x86_64']?.url!==prefix+exe)throw Error('Installer outside dedicated preview');
 const fingerprint=process.env.DKTS_TAURI_UPDATER_PUBLIC_KEY_SHA256;
 if(!/^[a-f0-9]{64}$/.test(fingerprint||'')||hash(fs.readFileSync(pubkey,'utf8').trim())!==fingerprint)
  throw Error('Protected dedicated public key fingerprint unavailable');
 const request=fs.mkdtempSync(path.join(scratch,'evidence-'));
 const file=(name,bytes)=>{const out=path.join(request,name);fs.writeFileSync(out,bytes,{flag:'wx'});return out;};
 const [installer,installerSig,baseline,signature]=await Promise.all([
  [exe,200*1024*1024],[exe+'.sig',16384],[base,2*1024*1024],[base+'.sig',4096]
 ].map(async ([name,cap])=>file(name,await releaseTools().fetchPublic(prefix+name,cap))));
 const evidence=await provenance.verify({baseline,signature,pubkey,publicKeySha256:fingerprint,index:file('latest.json',index),
   installer,installerSig,installerVerifier:installedVerifier,detachedVerifier:installedVerifier,
   output:path.join(request,'baseline-assets')});
 if(evidence.coreVersion!==pin.version||evidence.coreCommit!==pin.commit||
    evidence.coreSourceTreeSha256!==pin.sourceTreeSha256)throw Error('Installed Core differs from the staged exact Core; publish an installer instead');
 const tag=await releaseTools().github('/repos/'+repo+'/git/ref/tags/dkts-tauri-preview-v'+v);
 if(tag.object?.type!=='commit'||tag.object.sha!==evidence.sourceCommit)throw Error('Baseline source does not match installed release tag');
 const prefixPath=folder+'ui/'+v+'/',bundlePath=prefixPath+'bundle.json',sigPath=bundlePath+'.sig';
 const [previous,previousSig]=await Promise.all([
  branchFile(bundlePath,head,2*1024*1024,true),branchFile(sigPath,head,4096,true)
 ]);
 if(Boolean(previous)!==Boolean(previousSig))throw Error('Prior UI pair incomplete');
 const args=[generator.PRODUCTS.dkts.identity,v,evidence.coreVersion,String(evidence.buildFloor)];
 let prior=BigInt(evidence.buildFloor), priorCss=JSON.parse(fs.readFileSync(baseline,'utf8')).files;
 if(previous){
  const previousBuild=patchVerifier([...args,String(prior),evidence.assets,file('prior.json',previous),pubkey,file('prior.sig',previousSig)]);
  if(!/^\d{1,20}$/.test(previousBuild))throw Error('Invalid durably verified prior build');
  prior=BigInt(previousBuild);priorCss=JSON.parse(previous).files;
 }
 const cssStage=path.join(request,'staged-css');
 fs.mkdirSync(cssStage);
 fs.copyFileSync(path.join(stage,'package.json'),path.join(cssStage,'package.json'));
 for(const sheet of generator.PRODUCTS.dkts.files){
  const from=path.join(stage,'dist/tauri-web',sheet),to=path.join(cssStage,sheet);
  if(!fs.lstatSync(from).isFile())throw Error('Invalid staged DKTS sheet');
  fs.mkdirSync(path.dirname(to),{recursive:true});
  fs.copyFileSync(from,to,fs.constants.COPYFILE_EXCL);
 }
 const bytes=generator.build({stage:cssStage,product:'dkts',appVersion:v,coreVersion:evidence.coreVersion,buildId:'a'+(prior+1n)});
 if(sameSheets(JSON.parse(bytes).files,priorCss))return null;
 const nativeArgs=[...args,String(prior),evidence.assets];
 const candidate=file('unsigned.json',bytes);
 patchVerifier([...nativeArgs,candidate,pubkey]);
 return {head,bundlePath,sigPath,bytes,nativeArgs,candidate,patchVerifier};
}
async function publish(result,bundle,sig){
 if(await releaseTools().branchHead()!==result.head)throw Error('Preview branch advanced; prior pair left intact');
 const query='mutation($input:CreateCommitOnBranchInput!){createCommitOnBranch(input:$input){commit{oid}}}';
 const additions=[{path:result.bundlePath,contents:bundle.toString('base64')},{path:result.sigPath,contents:sig.toString('base64')}];
 const response=await releaseTools().github('/graphql',{method:'POST',body:JSON.stringify({query,variables:{input:{
  branch:{repositoryNameWithOwner:repo,branchName:branch},expectedHeadOid:result.head,
  message:{headline:'[dkts-tauri-ui-hot-published] Publish verified DKTS Tauri CSS'},fileChanges:{additions}
 }}})});
 if(response.errors||!sha.test(response.data?.createCommitOnBranch?.commit?.oid||''))throw Error('Atomic UI patch adoption failed');
}
async function main(){
 const [mode,scratch,output,stage,core]=process.argv.slice(2);
 if(!['prepare','publish'].includes(mode)||!scratch||!output||!stage||!core)throw Error('Invalid UI distribution mode');
 const result=await prepare(scratch,path.resolve(stage),path.resolve(core));
 if(!result){console.log('No CSS change.');return;}
 if(mode==='prepare'){
  fs.writeFileSync(path.join(output,'bundle.json'),result.bytes,{flag:'wx'});
  fs.appendFileSync(process.env.GITHUB_OUTPUT,'changed=true\n');
 }else{
  const bundle=fs.readFileSync(path.join(output,'bundle.json')),sigPath=path.join(output,'bundle.json.sig');
  const sig=fs.readFileSync(sigPath);
  if(sig.length===0||sig.length>4096||!bundle.equals(result.bytes))throw Error('Signed candidate differs from freshly verified source');
  result.patchVerifier([...result.nativeArgs,result.candidate,pubkey,sigPath]);
  await publish(result,bundle,sig);
 }
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={sameSheets,expected};

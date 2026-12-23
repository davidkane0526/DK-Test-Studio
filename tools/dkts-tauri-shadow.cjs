#!/usr/bin/env node
'use strict';
// Explicit, SHA-verified preview lane. No path from this lane to release.
const fs=require('node:fs'), path=require('node:path'), cp=require('node:child_process');
const {committedDigest}=require('./core-source-integrity.cjs');
const expectedBranch='refs/heads/feat/tauri-windows-shadow';
const signedMainProofBranch='refs/heads/feat/tauri-signed-connected-hot-proof';
const fullProductProofBranch='refs/heads/feat/tauri-full-product-hot-proof';
const expectedRepo='davidkane0526/DK-Test-Studio';
const invariant=(ok,message)=>{if(!ok)throw Error(message);};
const read=(root,name)=>JSON.parse(fs.readFileSync(path.join(root,name),'utf8'));
const write=(root,name,value)=>fs.writeFileSync(path.join(root,name),JSON.stringify(value,null,2)+'\n');
const git=(root,...args)=>cp.execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
// Plugin updates use browser fetch, not Tauri's native application updater.
// Keep the host policy closed except the existing DKTS ZIP channel path.
const pluginChannelSource='https://davidkane0526.github.io/DK-Test-Studio/plugin-2/';
function withPluginUpdateCsp(csp){
  invariant(typeof csp==='string','Expected an explicit Tauri CSP.');
  const directives=csp.split(';'), indices=directives.map((part,i)=>/^\s*connect-src(?:\s|$)/i.test(part)?i:-1).filter(i=>i>=0);
  invariant(indices.length===1,'Expected exactly one connect-src policy.');
  const i=indices[0], baseline="connect-src 'self' ipc: http://ipc.localhost", prior=directives[i].trim();
  invariant(prior===baseline||prior===baseline+' '+pluginChannelSource,'Unexpected base connect-src policy.');
  if(prior===baseline) directives[i]+=' '+pluginChannelSource;
  return directives.join(';');
}
function readCandidate(env=process.env){
  invariant(!env.DKTS_FINAL_BUILD&&env.DKTS_TAURI_SHADOW==='1','This is an explicit nonpublishing preview only.');
  if(env.CI||env.GITHUB_ACTIONS){
    const signedHostedMainProof=env.GITHUB_REF===signedMainProofBranch&&env.DKTS_TAURI_SIGNED_MAIN_HOT_PROOF==='1'&&
      env.RUNNER_ENVIRONMENT==='github-hosted'&&env.DKDS_MAIN_HOT_SIGNED_PROOF==='1'&&env.DKDS_MAIN_HOT_FIXTURE_MINIMAL==='1'&&
      env.DKDS_MAIN_HOT_CONNECTIVITY_PROOF==='1'&&env.DKDS_SIGNED_MAIN_CONNECTED_PROOF==='1'&&env.DKDS_SIGNED_MAIN_PREFLIGHT_PROOF==='1';
    const fullProductProof=env.GITHUB_REF===fullProductProofBranch&&env.DKTS_TAURI_SIGNED_MAIN_HOT_PROOF==='1'&&env.RUNNER_ENVIRONMENT==='github-hosted'&&env.DKDS_TAURI_OFFICIAL_HOT_MAIN==='1'&&env.DKDS_PRODUCT_FULL_PROOF==='1'&&
      !env.DKDS_MAIN_HOT_SIGNED_PROOF&&!env.DKDS_MAIN_HOT_FIXTURE_MINIMAL&&!env.DKDS_MAIN_HOT_CONNECTIVITY_PROOF&&!env.DKDS_SIGNED_MAIN_CONNECTED_PROOF;
    invariant(env.GITHUB_ACTIONS==='true'&&env.GITHUB_REPOSITORY===expectedRepo&&
      (env.GITHUB_REF===expectedBranch||signedHostedMainProof||fullProductProof),
      'Tauri candidate CI can only run on the isolation branch or exact hosted signed-main proof branch.');
  }
  const p=read(__dirname,'dkds-tauri-candidate.json');
  invariant(p.schema===1&&p.repository==='davidkane0526/DK-Data-Studio'&&p.purpose==='nonpublishing-windows-tauri-shadow'&&
    /^[a-f0-9]{40}$/.test(p.commit)&&/^[a-f0-9]{64}$/.test(p.sourceTreeSha256)&&/^\d+\.\d+\.\d+$/.test(p.version),
  'Invalid Tauri candidate proof.');
  return Object.freeze(p);
}
function derive(core,output){
  const candidate=readCandidate(), dkts=fs.realpathSync(path.resolve(__dirname,'..'));
  core=fs.realpathSync(core);
  const requested=path.resolve(output),out=path.join(fs.realpathSync(path.dirname(requested)),path.basename(requested));
  invariant([core,dkts].every(p=>out!==p&&!out.startsWith(p+path.sep)&&!p.startsWith(out+path.sep))&&!fs.existsSync(out),
    'Use a new output directory outside both repositories.');
  const upstreamHead=git(core,'rev-parse','HEAD'),downstreamHead=git(dkts,'rev-parse','HEAD');
  invariant(upstreamHead===candidate.commit&&committedDigest(core,upstreamHead)===candidate.sourceTreeSha256&&
    !git(core,'status','--porcelain')&&!git(dkts,'status','--porcelain'),'Shadow checkouts do not match clean pinned revisions.');
  if(process.env.GITHUB_ACTIONS==='true'){
    invariant(downstreamHead===process.env.GITHUB_SHA,'DKTS shadow checkout does not match the workflow commit.');
  }
  const scratch=fs.mkdtempSync(path.join(path.dirname(out),'.dkts-tauri-ci-'));
  try{
    const stage=path.join(scratch,'product');
    const {stage:stageHost}=require('./stage-dkds-host.cjs');
    const staged=stageHost(core,stage,{tauriCandidate:true});
    const product=read(dkts,'product.json'),pkg=read(stage,'package.json'),profile=require(path.join(stage,'src/core/host/product-profile.js'));
    const plugin=read(stage,`src/plugins/${product.plugin.folder}/plugin.json`),original=read(dkts,`${product.plugin.source}/plugin.json`);
    invariant(staged.outputReady===false&&staged.upstream.sourceMode==='tauri-shadow-candidate'&&
      staged.upstream.integrityVerified===true&&staged.upstream.verified===false&&
      staged.upstream.commit===candidate.commit&&staged.upstream.sourceTreeSha256===candidate.sourceTreeSha256&&
      staged.productProfileSchema===1&&profile.protectExistingData===true&&profile.defaultWorkspace==='com.dkts.keithley-4200'&&
      profile.appId==='studio.dk.test'&&pkg.sdkExportIdentity?.coreVersion===candidate.version&&
      plugin.id===original.id&&plugin.version===original.version&&plugin.apiVersion===original.apiVersion,'Unexpected staged production, Core, or plugin identity.');
    const config=read(stage,'src-tauri/tauri.conf.json');
    const main=config.app?.windows?.filter(row=>row.label==='main')||[];
    invariant(main.length===1&&main[0].visible===false&&main[0].decorations===false,'Missing native frame protections.');
    main[0].title=`${product.name} (Tauri preview)`;
    config.productName=product.name;
    config.identifier='studio.dk.test.tauripreview';
    config.version=pkg.version;
    config.app.security.csp=withPluginUpdateCsp(config.app.security.csp);
    config.bundle.active=false;
    config.bundle.createUpdaterArtifacts=false;
    invariant(!config.plugins?.updater,'Shadow cannot carry updater configuration.');
    write(stage,'src-tauri/tauri.conf.json',config);
    const evidence={schema:1,kind:'nonpublishing-windows-tauri-shadow',dktsCommit:downstreamHead,
      dkdsCandidate:upstreamHead,dkdsTreeDigest:candidate.sourceTreeSha256,identity:config.identifier,
      appVersion:config.version,coreVersion:candidate.version,plugin:plugin.id,pluginVersion:plugin.version,pluginApiVersion:plugin.apiVersion,
      protectExistingData:true,nativeAcceptance:false,hardwareTested:false};
    write(stage,'DKTS_TAURI_SHADOW.json',evidence);
    const canonical=require('./native-plugin-source.cjs').readSource(dkts);
    require('./dkts-tauri-canonical-package.cjs').stageCanonical(stage,canonical);
    invariant(!fs.existsSync(out),'Shadow output already exists.');
    fs.renameSync(stage,out);
    return evidence;
  }finally{fs.rmSync(scratch,{recursive:true,force:true});}
}
module.exports={readCandidate,derive,withPluginUpdateCsp};
if(require.main===module){
  const [core,out]=process.argv.slice(2);
  invariant(core&&out,'Usage: dkts-tauri-shadow.cjs <exact DKDS candidate> <new staging directory>');
  console.log(JSON.stringify(derive(core,out)));
}

'use strict';
// Isolated hosted proof only. Official .291 is the bundled baseline. The
// selected version .9003 is *only* a disposable signed candidate in a new
// hosted profile; no publishing, update fetch, or existing signer.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),cp=require('node:child_process'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),branch='refs/heads/proof/dkts-paired-smu-time-system-291';
const version='0.8.9003',id='com.dkts.keithley-4200',apiVersion='1.19.0',minimumCoreVersion='3.72.126';
const baseline='0.8.291',baselineDigest='ffc5a52f3dfa5851b8dc158bdf2eeb3284e62673f4e4b8e366d46bceec72fd29';
const heldPatchSha='cfe6244beb7a0678d9db8e057c7e89631a9ba88f830c8db3a4418ca965b81bc1';
const file='DKTS-4200A-native-v'+version+'.dkplugin',sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function inside(p,base){const rel=path.relative(base,p);return rel!==''&&!rel.startsWith('..'+path.sep)&&rel!=='..'&&!path.isAbsolute(rel);}
function checkHosted(env=process.env){
 assert.equal(env.GITHUB_ACTIONS,'true');assert.equal(env.GITHUB_REPOSITORY,'davidkane0526/DK-Test-Studio');assert.equal(env.GITHUB_REF,branch);assert.equal(env.RUNNER_ENVIRONMENT,'github-hosted');
 assert.match(env.GITHUB_SHA||'',/^[a-f0-9]{40}$/);
 for(const k of ['TAURI_SIGNING_PRIVATE_KEY','TAURI_SIGNING_PRIVATE_KEY_PATH','TAURI_SIGNING_PRIVATE_KEY_PASSWORD','GH_TOKEN','GITHUB_TOKEN','DKTS_FINAL_BUILD'])assert.ok(!env[k], 'Proof may not use production signer or repository tokens');
 assert.equal(cp.execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),env.GITHUB_SHA);
}
function fixtureSource(source,core,temp){
 const src=path.join(temp,'source');fs.mkdirSync(src);
 const allowed=['product.json','tools/native-plugin-source.cjs','tools/dkts-product.cjs','integrations/dkds-native'];
 // Read committed bytes, not platform-translated checkout text. In particular,
 // the tooling outside the locked plugin directory may be CRLF on Windows.
 const rows=cp.execFileSync('git',['ls-tree','-r','-z','HEAD','--',...allowed],{cwd:source,encoding:'utf8'}).split('\0').filter(Boolean);
 const seen=new Set();
 for(const row of rows){
  const m=/^(100644|100755) blob ([a-f0-9]{40})\t([^\r\n\t]+)$/.exec(row);
  assert.ok(m,'Expected ordinary committed fixture file');
  const [,mode,oid,f]=m;
  assert.ok(allowed.includes(f)||f.startsWith('integrations/dkds-native/'));
  assert.ok(!seen.has(f)&&inside(path.resolve(src,f),src));seen.add(f);
  const dest=path.join(src,f);fs.mkdirSync(path.dirname(dest),{recursive:true});
  const bytes=cp.execFileSync('git',['cat-file','blob',oid],{cwd:source,maxBuffer:10*1024*1024});
  fs.writeFileSync(dest,bytes,{flag:'wx'});
 }
 for(const required of allowed.slice(0,3))assert.ok(seen.has(required));
 assert.ok(seen.has('integrations/dkds-native/plugin.json'));
 const held=path.join(source,'tests/fixtures/paired-run-product/plugin-smu-time-system-from-291.patch.b64');
 const raw=Buffer.from(fs.readFileSync(held,'ascii').trim(),'base64');
 assert.equal(sha(raw),heldPatchSha);
 const patch=path.join(temp,'sealed-plugin-patch');fs.writeFileSync(patch,raw,{flag:'wx'});
 // Temporary source has no repository config. Preserve the sealed LF patch bytes
 // regardless of the Windows runner's global core.autocrlf setting.
 const args=['-c','core.autocrlf=false','-c','core.eol=lf','apply','--include=integrations/dkds-native/*','--include=tools/native-plugin-source.cjs',patch];
 cp.execFileSync('git',args,{cwd:src,stdio:'pipe'});
 const manifest=path.join(src,'integrations/dkds-native/plugin.json'),m=JSON.parse(fs.readFileSync(manifest,'utf8'));
 assert.equal(m.id,id);assert.equal(m.apiVersion,apiVersion);assert.equal(m.version,baseline);assert.ok(m.scripts.includes('paired-routine-bridge.js'));assert.ok(m.scripts.includes('paired-archive-recovery.js'));assert.ok(m.scripts.includes('paired-smu-time-policy.js'));
 m.version=version;fs.writeFileSync(manifest,JSON.stringify(m,null,2)+'\n');
 const read=require(path.join(src,'tools/native-plugin-source.cjs')).readSource;
 const pkg=read(src,{sync:true});
 assert.deepEqual(read(src),pkg);assert.equal(pkg.manifest.version,version);
 const codec=require(path.join(core,'tools/sdk/plugin-package-codec.js'));
 const bytes=codec.writePackage(pkg);
 const decoded=require(path.join(core,'desktop/plugin-package-reader.js')).readPinnedPluginPackage(bytes,{id,version,apiVersion,packageFormat:2,bytes:bytes.length,sha256:sha(bytes)});
 assert.deepEqual(decoded,pkg);assert.ok(bytes.length>0&&bytes.length<=10*1024*1024);
 assert.equal(bytes.length,2208990,'Exact held recovery fixture byte length');assert.equal(sha(bytes),'10b345d78858bbe0e7e478f309cd9a271c312c90f585e7bd6e214aa747d5f20d','Exact held recovery fixture digest');
 return bytes;
}
function verifyStage(stage){
 const evidence=JSON.parse(fs.readFileSync(path.join(stage,'DKTS_TAURI_SHADOW.json'),'utf8'));
 assert.equal(evidence.identity,'studio.dk.test.tauripreview');assert.equal(evidence.plugin,id);assert.equal(evidence.pluginVersion,baseline);assert.equal(evidence.coreVersion,minimumCoreVersion);assert.equal(evidence.protectExistingData,true);
 const config=JSON.parse(fs.readFileSync(path.join(stage,'src-tauri/tauri.conf.json'),'utf8'));
 assert.equal(config.bundle.active,false);assert.equal(config.bundle.createUpdaterArtifacts,false);assert.ok(!config.plugins?.updater);assert.ok(!config.app.security.csp.includes('https://davidkane0526.github.io'));
 const raw=fs.readFileSync(path.join(stage,'src-tauri/dkts-tauri-canonical.dkplugin'));
 assert.equal(raw.length,2198713);assert.equal(sha(raw),baselineDigest);
 const history=fs.readFileSync(path.join(root,'updates/plugin-recovery/baseline-history.json'));
 require('./dkts-tauri-preview-release.cjs').validateBaselineHistory(JSON.parse(history),baseline,baselineDigest);
 fs.writeFileSync(path.join(stage,'src-tauri/dkts-official-baseline-history.json'),history,{flag:'wx'});
 return raw;
}
function sign(rootPath,descriptor,bytes){
 const scratch=fs.mkdtempSync(path.join(rootPath,'fixture-key-'));
 try{
  const password=crypto.randomBytes(32).toString('hex'),key=path.join(scratch,'disposable.key'),doc=path.join(scratch,'latest-recovery.json');
  const npx=process.platform==='win32'?'npx.cmd':'npx',args=['--offline','--yes','--package','@tauri-apps/cli@2.12.1','tauri'];
  function cli(parts,env={}){let argv=[...args,...parts];if(process.platform==='win32')argv=argv.map(a=>/\s/.test(a)?'"'+a+'"':a);
   const result=cp.spawnSync(npx,argv,{cwd:scratch,env:{...process.env,...env},stdio:['ignore','pipe','pipe'],shell:process.platform==='win32',windowsHide:true,timeout:180000});assert.ok(!result.error&&result.status===0,'Disposable hosted signer failed');
  }
  cli(['signer','generate','--ci','-p',password,'-w',key]);
  fs.writeFileSync(doc,descriptor,{flag:'wx'});
  cli(['signer','sign','--app-version',version,doc],{TAURI_SIGNING_PRIVATE_KEY_PATH:key,TAURI_SIGNING_PRIVATE_KEY_PASSWORD:password});
  const pub=fs.readFileSync(key+'.pub','utf8').trim(),signature=fs.readFileSync(doc+'.sig','utf8').trim();
  assert.ok(/^untrusted comment: minisign public key: /i.test(Buffer.from(pub,'base64').toString('utf8')));
  assert.ok(/^untrusted comment: /i.test(Buffer.from(signature,'base64').toString('utf8')));
  // Independent production-format signature verifier, still using only the
  // disposable key. Never use, stage or print a dedicated production key.
  cp.execFileSync('cargo',['+stable','run','--locked','--quiet','--manifest-path',path.join(root,'tools/fixtures/tauri-preview-update-verifier/Cargo.toml'),'--','--baseline-signature',key+'.pub',doc,doc+'.sig'],{cwd:scratch,stdio:'pipe'});
  return {pub,signature};
 } finally {fs.rmSync(scratch,{recursive:true,force:true});}
}
function main(stageArg,coreArg,outArg){
 checkHosted();
 assert.ok(stageArg&&coreArg&&outArg);
 const stage=fs.realpathSync(stageArg),core=fs.realpathSync(coreArg),temp=fs.realpathSync(process.env.RUNNER_TEMP),out=path.resolve(outArg);
 assert.ok(inside(out,temp)&&path.dirname(out)===temp&&!fs.existsSync(out),'New isolated fixture root directly inside hosted RUNNER_TEMP required');
 const workspace=fs.realpathSync(process.env.GITHUB_WORKSPACE);
 assert.ok(inside(stage,workspace)&&inside(core,workspace),'Proof must use hosted checkouts');
 const candidate=require('./dkds-tauri-candidate.json');
 assert.equal(cp.execFileSync('git',['rev-parse','HEAD'],{cwd:core,encoding:'utf8'}).trim(),candidate.commit);
 assert.equal(require('./core-source-integrity.cjs').committedDigest(core,candidate.commit),candidate.sourceTreeSha256);
 verifyStage(stage);
 fs.mkdirSync(out);
 const tempSource=fs.mkdtempSync(path.join(temp,'dkts-held-fixture-src-'));
 try {
 const bytes=fixtureSource(root,core,tempSource),digest=sha(bytes);
 const row={schema:'dkts-plugin-channel-v1',id,version,apiVersion,minimumCoreVersion,packageFormat:2,bytes:bytes.length,sha256:digest,file,url:'https://davidkane0526.github.io/DK-Test-Studio/plugin-2/'+file,commit:process.env.GITHUB_SHA,publishedAt:new Date(cp.execFileSync('git',['show','-s','--format=%cI','HEAD'],{cwd:root,encoding:'utf8'}).trim()).toISOString()};
 const descriptor=Buffer.from(JSON.stringify(row,null,2)+'\n');
 require('./plugin-recovery-channel.cjs').validDescriptor(descriptor);
 const {pub,signature}=sign(out,descriptor,bytes);
 const profile=path.join(out,'product-signed-plugin-profile','official-dkts-plugin-v1');fs.mkdirSync(profile,{recursive:true});
 fs.writeFileSync(path.join(out,'fixture-product.pub'),pub+'\n',{flag:'wx'});
 fs.writeFileSync(path.join(profile,'selected.json'),JSON.stringify({selected:{index:descriptor.toString('base64'),signature,archive:bytes.toString('base64')},previous:null,trial:false,watermark:null}),{flag:'wx'});
 console.log(JSON.stringify({fixtureOnly:true,baseline,baselineDigest,version,bytes:bytes.length,sha256:digest,descriptorSha256:sha(descriptor),minimumCoreVersion,commit:row.commit,noProductionSigners:true}));
 }finally{fs.rmSync(tempSource,{recursive:true,force:true});}
}
module.exports={fixtureSource,verifyStage,checkHosted};
if(require.main===module)main(...process.argv.slice(2));

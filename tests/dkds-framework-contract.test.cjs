'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {verify}=require('../tools/dkds-host-profile.cjs');
const {stage,buildIdentity}=require('../tools/stage-dkds-host.cjs');
const repo=path.resolve(__dirname,'..');
function fixture(){
 const top=fs.mkdtempSync(path.join(os.tmpdir(),'dkts-framework-'));
 const root=path.join(top,'DKDS');
 const write=(file,data)=>{const dest=path.join(root,file);fs.mkdirSync(path.dirname(dest),{recursive:true});
  fs.writeFileSync(dest,data);};
 write('package.json',JSON.stringify({name:'dk-data-studio',version:'3.72.4',
  build:{productName:'DK Data Studio',appId:'com.dk.datastudio'}}));
 write('mobile/app.json',JSON.stringify({expo:{name:'DK Data Studio',
  slug:'dk-data-studio',version:'3.72.4',android:{package:'com.dk.datastudio'}}}));
 write('mobile/package.json',JSON.stringify({name:'dk-data-studio-mobile',version:'3.72.4'}));
 for(const f of [
  'src/index.html','src/app/placeholder.js','src/core/placeholder.js',
  'desktop/native-update.js','desktop/ui-hot-update.js','desktop/apply-portable-update.ps1',
  'mobile/plugins/DkdsAppUpdate.template',
  'mobile/plugins/DkdsUiHotUpdate.template','sdk/tools/dkds-plugin.js'
 ])write(f,'\n');
 const keep=[
  ['connectivity-center','builtin.connectivity-center','foundation'],
  ['data-center','builtin.data-center','foundation'],
  ['status-monitor','builtin.status-monitor','foundation'],
  ['shell-navigation','builtin.shell-navigation','foundation'],
  ['scientific-data-contracts','builtin.scientific-data-contracts','foundation'],
  ['workspace-safeguards','builtin.workspace-safeguards','foundation'],
  ['thin-glass-theme','com.dkds.theme.liquid-glass','theme'],
  ['aurora-pop-theme','com.dkds.theme.aurora-pop','theme'],
  ['flexible-import','builtin.flexible-import','data']
 ];
 const analysis=[
  ['pulse-analysis','builtin.pulse-analysis','workbench',['analysis.pulse']],
  ['ter-analysis','builtin.ter-analysis','workbench',['analysis.ter']]
 ];
 for(const [folder,id,pluginType,capabilities=[]] of [...keep,...analysis])
  write('src/plugins/'+folder+'/plugin.json',JSON.stringify({id,pluginType,capabilities}));
 // Minimal pinned-DKDS compatibility fixtures exercise each derived-host patch.
 write('mobile/plugins/DkdsLanTcp.template','\n');
 write('src/core/plugins/kernel/modules/workspace/top.js',
  "const selected=String(saved||preferredId||defaultSuperCandidate()||'').trim();");
 write('desktop/main.js',[
  "const APP_NAME = 'DK Data Studio';",
  "const APP_ID = 'com.dk.datastudio';",
  "prepareToQuit:()=>preparePrimaryWindowClose(primaryWindow,['dkds:prepare-to-close']),"
 ].join('\r\n'));
 write('scripts/generate-brand-assets.js','// fixture branding generator');
 write('src/index.html',
  '<title>DK Data Studio</title><span class="brand-full">DK Data Studio</span>'+
  '<span>v3.72.4</span><img src="../assets/dkds-mark.svg">');
 write('src/generated/plugin-index.js','OLD-CATALOG');
 return {top,root,write};
}
test('DKTS profiles ALL non-analysis plugin types but excludes analysis workbenches',()=>{
 const f=fixture();
 try{
  const p=verify(f.root);
  assert.equal(p.counts.total,11);
  assert.equal(p.counts.retained,9);
  assert.equal(p.counts.excluded,2);
  assert(p.included.some(x=>x.id==='builtin.data-center'));
  assert(p.excluded.some(x=>x.id==='builtin.pulse-analysis'));
  f.write('src/plugins/keithley/plugin.json',
   JSON.stringify({id:'com.dkds.keithley-4200',name:'Keithley',pluginType:'workbench'}));
  assert.throws(()=>verify(f.root),/prohibited built-in instrument plugin/);
 }finally{fs.rmSync(f.top,{recursive:true,force:true});}
});
test('stage DKDS Core into DKTS directory without touching upstream or shipping analysis plugins',()=>{
 const f=fixture();
  const previousBuildNumber=process.env.DKTS_BUILD_NUMBER;
  process.env.DKTS_BUILD_NUMBER='162';
 try{
  const out=path.join(f.top,'DKTS-BUILD'),before=fs.readFileSync(
   path.join(f.root,'src/plugins/pulse-analysis/plugin.json'),'utf8');
  assert.throws(()=>stage(f.root,out,{dktsRoot:repo}),/lacks required updater safety contracts/,
   'production staging must reject the deliberately incomplete SDK fixture');
  const p=stage(f.root,out,{dktsRoot:repo,validateUpdater:()=>({verifiedCount:10,testOnly:true}),patchUpdaters:false});
  const stagedMain=fs.readFileSync(path.join(out,'desktop/main.js'),'utf8');
  assert(!stagedMain.includes('\r\n'),'staging normalizes CRLF before exact source replacements');
  assert.match(stagedMain,/DK Test Studio/);
  assert.match(stagedMain,/'dkds:prepare-to-close','dkts:prepare-to-close'/);
  assert.equal(p.derivedDistribution,true);
  assert.equal(p.buildId,'a162');
  assert.equal(p.androidVersionCode,100162);
  assert.equal(p.outputReady,false,'staging is not deployable');
  assert(fs.existsSync(path.join(out,'src/plugins/data-center/plugin.json')));
  assert(!fs.existsSync(path.join(out,'src/plugins/pulse-analysis')));
  assert(fs.existsSync(path.join(out,'src/core/placeholder.js')));
  assert(!fs.existsSync(path.join(out,'src/generated/plugin-index.js')));
  assert(fs.existsSync(path.join(out,'src/plugins/dkts-4200a/plugin.json')));
  assert(!fs.existsSync(path.join(f.root,'src/plugins/dkts-4200a')),
   'DKDS upstream must never acquire the owned DKTS 4200 plugin');
  assert.match(fs.readFileSync(path.join(out,'src/index.html'),'utf8'),
   /DK Test Studio/);
  assert(!fs.readFileSync(path.join(out,'src/index.html'),'utf8')
   .includes('DK Data Studio'),'upstream brand must not remain on DKTS host screen');
  assert.match(fs.readFileSync(path.join(out,'desktop/main.js'),'utf8'),
   /const APP_NAME = 'DK Test Studio'/);
  // The minimal fixture deliberately skips updater adaptation. The full
  // pinned-upstream patch and runtime selection are exercised by the CI staged
  // updater contract test against the real DKDS source tree.
  assert(fs.existsSync(path.join(out,'tools/dkts-icon-generator.cjs')));
  assert(fs.existsSync(path.join(out,'tools/dkts-core-brand.cjs')));
  assert(fs.existsSync(path.join(out,'desktop/dkts-core-boot-smoke.cjs')));
  const summary=JSON.parse(fs.readFileSync(path.join(out,'DKTS_FRAMEWORK_STAGING.json')));
  assert.equal(summary.instrumentPlugin,'src/plugins/dkts-4200a (DKTS build only; absent upstream)');
  assert.equal(summary.appId,'studio.dk.test');
  const pkg=JSON.parse(fs.readFileSync(path.join(out,'package.json'),'utf8'));
  assert.equal(pkg.name,'dk-test-studio-host');
  assert.equal(pkg.version,require('../package.json').version);
  assert.equal(pkg.dktsBuildId,'a162');
  const mobile=JSON.parse(fs.readFileSync(path.join(out,'mobile/app.json'),'utf8'));
  assert.equal(mobile.expo.android.package,'studio.dk.test');
  assert.equal(mobile.expo.android.versionCode,100162);
  assert.equal(fs.readFileSync(path.join(f.root,'src/plugins/pulse-analysis/plugin.json'),'utf8'),before);
  assert(fs.existsSync(path.join(f.root,'src/generated/plugin-index.js')));
  assert(!fs.existsSync(path.join(f.root,'desktop/dkts-core-boot-smoke.cjs')));
  assert.equal(JSON.parse(fs.readFileSync(path.join(f.root,'mobile/app.json'),'utf8')).expo.android.package,
   'com.dk.datastudio');
 }finally{
  if(previousBuildNumber===undefined)delete process.env.DKTS_BUILD_NUMBER;
  else process.env.DKTS_BUILD_NUMBER=previousBuildNumber;
  fs.rmSync(f.top,{recursive:true,force:true});
 }
});

test('SDK export labels use the staged product and the untouched upstream Core identity',()=>{
 const f=fixture();
 try{
  const upstream=JSON.parse(fs.readFileSync(path.join(f.root,'package.json'),'utf8'));
  upstream.build.productName='Fixture Core';upstream.version='3.72.42';
  upstream.sdkExportIdentity={appName:'Old host',coreName:'Old core',coreVersion:'1.0.0'};
  f.write('package.json',JSON.stringify(upstream));
  const out=path.join(f.top,'DKTS-BUILD');
  stage(f.root,out,{dktsRoot:repo,validateUpdater:()=>({verifiedCount:10,testOnly:true}),patchUpdaters:false});
  const host=JSON.parse(fs.readFileSync(path.join(out,'package.json'),'utf8'));
  assert.deepEqual(host.sdkExportIdentity,{appName:require('../product.json').name,
   coreName:upstream.build.productName,coreVersion:upstream.version});
  assert.equal(host.productName,host.sdkExportIdentity.appName);
  assert.equal(host.version,require('../package.json').version);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(f.root,'package.json'),'utf8')),upstream);
 }finally{fs.rmSync(f.top,{recursive:true,force:true});}
});

test('DKTS Android versionCode is monotonic within a V while full-package V can advance',()=>{
 assert.equal(buildIdentity('').versionCode,1);
 assert.equal(buildIdentity('162').versionCode,100162);
 assert.equal(buildIdentity('163').versionCode,100163);
 assert.equal(buildIdentity('a163').buildId,'a163');
 assert.throws(()=>buildIdentity('0'),/positive aNNN/);
 assert.throws(()=>buildIdentity('3.14'),/positive aNNN/);
 assert.throws(()=>buildIdentity('10000000'),/positive aNNN/);
 const workflow=fs.readFileSync(path.join(repo,'.github/workflows/dkts-framework-contract.yml'),'utf8');
 assert(workflow.includes('DKTS_BUILD_NUMBER: ${{ needs.resolve-build-identity.outputs.build_number }}'));
 assert(workflow.includes('actions/workflows/ui-update.yml/runs'));
 assert(workflow.includes('100000+DKTS_BUILD_NUMBER'));
 assert.match(require('../package.json').version,/^\d+\.\d+\.\d+$/);
});

test('profile-capable Core stages the product without old identity anchors; unknown profiles fail closed',t=>{
 const f=fixture(),out=path.join(f.top,'out'),opts={validateUpdater:()=>({testOnly:true}),patchUpdaters:false};
 t.after(()=>fs.rmSync(f.top,{recursive:true,force:true}));
 f.write('desktop/main.js','// identity from profile\n');
 const top='src/core/plugins/kernel/modules/workspace/top.js';
 f.write(top,'// workspace from profile\n');
 f.write('tools/product-profile.cjs',[
  "const fs=require('node:fs'),path=require('node:path');",
  "exports.schema=1;exports.stage=(root,p)=>{fs.writeFileSync(path.join(root,'src/core/product-profile.js'),JSON.stringify(p));return {schema:1,...p};};"
 ].join('\n'));
 const result=stage(f.root,out,opts);
 assert.equal(result.productProfileSchema,1);assert.equal(result.upstream.verified,false);
 assert.equal(result.upstream.sourceMode,'test-fixture');assert.equal(result.upstream.commit,null);
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(out,'src/core/product-profile.js'),'utf8')),require('../product.json'));
 assert.equal(fs.readFileSync(path.join(out,top),'utf8'),'// workspace from profile\n');
 assert.match(fs.readFileSync(path.join(out,'desktop/main.js'),'utf8'),/^\/\/ identity from profile/);
 assert(!fs.existsSync(path.join(f.root,'src/core/product-profile.js')));
 f.write('tools/product-profile.cjs','exports.schema=2;');
 assert.throws(()=>stage(f.root,out,opts),/Unsupported DKDS product profile/);
 assert(fs.existsSync(path.join(out,'src/core/product-profile.js')),'prior good stage survives an invalid update');
 assert(!fs.readdirSync(f.top).some(name=>name.startsWith('out.staging-')));
});

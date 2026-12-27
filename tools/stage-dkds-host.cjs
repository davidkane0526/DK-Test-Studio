#!/usr/bin/env node
'use strict';
/*
 * Only the product is added here: 4200A plugin, name, icon, identity and update address.
 * Framework changes belong in DKDS main (see tools/dkds-source.cjs).
 * Assemble DKTS from DKDS source in a NEW directory. This does not modify
 * upstream DKDS. Stage-only: not an approved installable binary yet.
 */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {stageSnapshot}=require('./core-source-integrity.cjs');
const {stagePlugin}=require('./native-plugin-source.cjs');
const pin=require('./dkds-pin.json');
const {verify}=require('./dkds-host-profile.cjs');
const {verifyUpdaterParity}=require('./verify-dkds-updater-parity.cjs');
const {buildIdentity}=require('./core-build-identity.cjs');
const {hookUpdates}=require('./dkts-update.cjs');
const {verifyPairedNative,verifySmbPickerNative,applySmokeReadiness}=require('./dkts-paired-native.cjs');
const product=require('./dkts-product.cjs');
// A single-quoted JavaScript string, as DKDS writes its own source.
const quote=value=>"'"+String(value).replace(/[\\']/g,'\\$&')+"'";
function stage(source,target,{dktsRoot=path.resolve(__dirname,'..'),validateUpdater=verifyUpdaterParity,patchUpdaters=true,localPreview=false}={}){
 const upstream=path.resolve(source),output=path.resolve(target);
 if(output===upstream||output.startsWith(upstream+path.sep)||
     upstream.startsWith(output+path.sep))throw Error('Unsafe overlapping staging directories');
 const updaterSafety=validateUpdater(upstream);
 fs.mkdirSync(path.dirname(output),{recursive:true});
 const tmp=fs.mkdtempSync(output+'.staging-');
 try{
 const provenance=stageSnapshot(upstream,tmp,pin,{localPreview,
  testFixture:!patchUpdaters&&validateUpdater!==verifyUpdaterParity&&updaterSafety?.testOnly===true});
 const profile=verify(tmp);
 profile.upstream.path=upstream;
 if(provenance.verified&&profile.upstream.version!==pin.version)throw Error('DKDS pin version mismatch');
 // Analysis is excluded in DKTS' copy only. The upstream filesystem is
 // never written to. Retain scientific Core and Data Center infrastructure.
 for(const p of profile.excluded){
  fs.rmSync(path.join(tmp,'src','plugins',p.directory),{recursive:true,force:true});
 }
 const pkgFile=path.join(tmp,'package.json'),pkg=JSON.parse(fs.readFileSync(pkgFile,'utf8'));
 const sourceHash=crypto.createHash('sha256').update(fs.readFileSync(pkgFile)).digest('hex');
 const dktsPackage=JSON.parse(fs.readFileSync(path.join(dktsRoot,'package.json'),'utf8'));
 const identity=buildIdentity();
 // Record the verified Core before branding the stage. The SDK takes the
 // host version from pkg.version and the minimum Core from its own contract.
 pkg.sdkExportIdentity={appName:product.name,coreName:pkg.build?.productName??pkg.productName??profile.upstream.name,
  coreVersion:profile.upstream.version};
 pkg.name=product.packageName+'-host';pkg.productName=product.name;
 const appId=product.appId;
 pkg.version=dktsPackage.version;pkg.dktsBuildId=identity.buildId;
 if(pkg.build&&typeof pkg.build==='object'){
  pkg.build.productName=product.name;
  pkg.build.appId=appId;
  pkg.build.win={...(pkg.build.win||{}),
   icon:'assets/dkds-icon.ico',executableName:product.name};
  pkg.build.portable={...(pkg.build.portable||{}),
   artifactName:product.update.windowsAsset+dktsPackage.version+'-'+identity.buildId+'.${ext}'};
  pkg.build.nsis={...(pkg.build.nsis||{}),
   artifactName:product.update.windowsSetupAsset+dktsPackage.version+'-'+identity.buildId+'.${ext}'};
  delete pkg.build.publish; // No DKDS update origin can leak into DKTS release. 
 }
 fs.writeFileSync(pkgFile,JSON.stringify(pkg,null,2)+'\n');
 const mobileFile=path.join(tmp,'mobile/app.json');
 if(fs.existsSync(mobileFile)){
  const mobile=JSON.parse(fs.readFileSync(mobileFile,'utf8'));
  mobile.expo.name=product.name;mobile.expo.slug=product.packageName;
  mobile.expo.version=dktsPackage.version;
  if(mobile.expo.android){
   mobile.expo.android.package=appId;
   mobile.expo.android.versionCode=identity.versionCode;
  }
  fs.writeFileSync(mobileFile,JSON.stringify(mobile,null,2)+'\n');
 }
 const mobilePkg=path.join(tmp,'mobile/package.json');
 if(fs.existsSync(mobilePkg)){
  const p=JSON.parse(fs.readFileSync(mobilePkg,'utf8'));
  p.name=product.packageName+'-mobile';p.version=dktsPackage.version;
  fs.writeFileSync(mobilePkg,JSON.stringify(p,null,2)+'\n');
 }
 // DKTS is the owning app. The FS-Pro/4200A workspace is a DKTS-owned
 // built-in ONLY in the derived DKTS copy. It is NOT installed into DKDS.
 const hostPlugin=path.join(tmp,'src/plugins',product.plugin.folder);
 if(fs.existsSync(hostPlugin))throw Error('Upstream unexpectedly contains DKTS plugin');
 const manifest=stagePlugin(dktsRoot,hostPlugin);
 if(manifest.id!==product.plugin.id)throw Error('Unexpected DKTS workspace plugin identity');
 // The new pinned Core can trust an immutable dedicated-key seal. Developer
 // previews and old fixture/production pins keep their existing startup.
 if(provenance.verified===true&&!localPreview&&fs.existsSync(path.join(tmp,'desktop/main-modules/official-dkts-product-seal.js'))){
  require('./dkts-official-electron-seal.cjs').write({dktsRoot,coreRoot:tmp,coreVersion:profile.upstream.version,manifest,pkg});
  fs.writeFileSync(pkgFile,JSON.stringify(pkg,null,2)+'\n');
 }
 // Keep manifest byte-compatible with its runtime-embedded declaration.
 // The upstream validator requires exact matching name/order/description.
 // Never reuse a generated catalog with removed analysis plugins.
 const generated=path.join(tmp,'src/generated/plugin-index.js');
 fs.rmSync(generated,{force:true});
 // DKDS's actual Electron boot code is the entrypoint, not a DKTS imitation.
 const replaceExact=(file,search,replace)=>{
  const target=path.join(tmp,file);
  // GitHub Windows runners may check out upstream text as CRLF. Normalize
  // before exact source anchors so the same pinned adapter works on all OSes.
  const value=fs.readFileSync(target,'utf8').replace(/\r\n?/g,'\n');
  if(value.split(search).length!==2)throw Error('Pinned DKDS compatibility mismatch: '+file+' / '+search.slice(0,60));
  fs.writeFileSync(target,value.replace(search,replace),'utf8');
 };
 // Product profile schema 1 owns app identity, close compatibility and
 // initial workspace. No compatibility rewrites on profile-capable Core.
 const profileTool=path.join(tmp,'tools/product-profile.cjs');
 let configured=null;
 if(fs.existsSync(profileTool)){
  const sdk=require(profileTool);
  if(sdk.schema!==1||typeof sdk.stage!=='function')throw Error('Unsupported DKDS product profile');
  configured=sdk.stage(tmp,product);
 }else{
  // Compatibility for the previous, pinned Core with no product-profile SDK.
  replaceExact('desktop/main.js',"const APP_NAME = 'DK Data Studio';",
   'const APP_NAME = '+quote(product.name)+';');
  replaceExact('desktop/main.js',"const APP_ID = 'com.dk.datastudio';",
   'const APP_ID = '+quote(product.appId)+';');
  // Plugins up to 0.8.106 answer only the older name of the close check.
  replaceExact('desktop/main.js',"preparePrimaryWindowClose(primaryWindow,['dkds:prepare-to-close'])",
   "preparePrimaryWindowClose(primaryWindow,"+JSON.stringify(['dkds:prepare-to-close',...product.olderCloseEvents]).replace(/"/g,"'")+")");

  // On first launch, DKTS should open its 4200A testing workspace, not Data
  // Center. Existing explicit SUPER preferences still override this default.
  replaceExact('src/core/plugins/kernel/modules/workspace/top.js',
   "const selected=String(saved||preferredId||defaultSuperCandidate()||'').trim();",
   'const selected=String(saved||preferredId||'+quote(product.defaultWorkspace)+"||defaultSuperCandidate()||'').trim();");
 }
 const hostMain=path.join(tmp,'desktop/main.js');
 fs.appendFileSync(hostMain,"\nif(process.env.DKTS_CORE_BOOT_SMOKE==='1')require('./dkts-core-boot-smoke.cjs')({app,BrowserWindow,APP_ROOT});\n");
 fs.copyFileSync(path.join(dktsRoot,'tools/dkts-core-boot-smoke.cjs'),
  path.join(tmp,'desktop/dkts-core-boot-smoke.cjs'));
 const htmlPath=path.join(tmp,'src/index.html');
 let html=fs.readFileSync(htmlPath,'utf8');
 html=html.replaceAll('DK Data Studio',product.name)
  .replace('v'+profile.upstream.version+'</span>','V'+dktsPackage.version+'</span>')
  .replace('../assets/dkds-mark.svg','../assets/dkds-icon.png');
 fs.writeFileSync(htmlPath,html,'utf8');

 // Use DKTS's pre-existing canonical icon generator, not the upstream icon.
 fs.mkdirSync(path.join(tmp,'tools'),{recursive:true});
 fs.copyFileSync(path.join(dktsRoot,product.icon),
  path.join(tmp,'tools/dkts-icon-generator.cjs'));
 fs.copyFileSync(path.join(dktsRoot,'tools/dkts-core-brand.cjs'),
  path.join(tmp,'tools/dkts-core-brand.cjs'));
 const upstreamBrand=path.join(tmp,'scripts/generate-brand-assets.js');
 fs.appendFileSync(upstreamBrand,
  "\nrequire('../tools/dkts-core-brand.cjs').applyBrand(require('node:path').resolve(__dirname,'..'));\n");
 const pairedNative=patchUpdaters&&verifyPairedNative(tmp,pkg,product);
 const smbPickerNative=patchUpdaters&&verifySmbPickerNative(tmp,pkg,product);
 if(pairedNative)applySmokeReadiness(replaceExact,tmp);
 if(patchUpdaters)hookUpdates(replaceExact,configured?.update||product.update,{pairedNative});
 const staging={...profile,updaterSafety,productProfileSchema:configured?.schema||null,
  upstream:{...profile.upstream,...provenance,packageSha256:sourceHash},
  dktsVersion:dktsPackage.version,buildId:identity.buildId,androidVersionCode:identity.versionCode,derivedDistribution:true,
  instrumentPlugin:'src/plugins/'+product.plugin.folder+' (DKTS build only; absent upstream)',
  appId,hostRenderer:'src/index.html',
  singleApplicationIdentity:true,outputReady:false,pairedNativeProductFamily:pairedNative?'dkts':null,
   smbPickerNativeProductFamily:smbPickerNative?'dkts':null,
  updaterOrigin:product.update.repository+' (single V/a release; DKDS upstream read-only)',
  blockingGates:['End-to-end Core UI/native updater, cache verification and rollback tests on both platforms',
   'FS-Pro Edit Page visual acceptance on real Windows/Android hosts and production 4200A controller',
   'real Windows/Android host rendering and measurement verification']};
 fs.writeFileSync(path.join(tmp,'DKTS_FRAMEWORK_STAGING.json'),
  JSON.stringify(staging,null,2)+'\n');
 if(fs.existsSync(output))fs.rmSync(output,{recursive:true,force:true});
 fs.renameSync(tmp,output);
 return staging;
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
}
if(require.main===module){
 const source=process.argv[2],target=process.argv[3];
 if(!source||!target)throw Error('Usage: node tools/stage-dkds-host.cjs <read-only-DKDS-checkout> <DKTS-staging-directory> [--local-preview]');
 const result=stage(source,target,{localPreview:process.argv[4]==='--local-preview'});
 console.log('DKTS framework staging complete (NOT yet a distributable binary): '+
  JSON.stringify({counts:result.counts,upstream:result.upstream,productProfileSchema:result.productProfileSchema}));
}
module.exports={stage,buildIdentity};

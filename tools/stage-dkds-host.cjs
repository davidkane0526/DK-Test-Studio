#!/usr/bin/env node
'use strict';
/*
 * Assemble DKTS from DKDS source in a NEW directory. This does not modify
 * upstream DKDS. Stage-only: not an approved installable binary yet.
 */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {verify}=require('./dkds-host-profile.cjs');
const {verifyUpdaterParity}=require('./verify-dkds-updater-parity.cjs');
const {buildIdentity}=require('./core-build-identity.cjs');
const framework=require('../framework/hooks.cjs');
const product=require('./dkts-product.cjs');
function stage(source,target,{dktsRoot=path.resolve(__dirname,'..'),validateUpdater=verifyUpdaterParity,patchUpdaters=true}={}){
 const upstream=path.resolve(source),output=path.resolve(target);
 if(output===upstream||output.startsWith(upstream+path.sep)||
     upstream.startsWith(output+path.sep))throw Error('Unsafe overlapping staging directories');
 const profile=verify(upstream);
 const updaterSafety=validateUpdater(upstream);
 const tmp=output+'.staging';
 if(fs.existsSync(tmp))fs.rmSync(tmp,{recursive:true,force:true});
 const ignored=new Set(['.git','node_modules','dist','.expo','.gradle',
  '.cache','coverage','build']);
 fs.cpSync(upstream,tmp,{recursive:true,filter:src=>{
  const relative=path.relative(upstream,src);
  if(!relative||relative==='.')return true;
  return !relative.split(path.sep).some(x=>ignored.has(x));
 }});
 // Analysis is excluded in DKTS' copy only. The upstream filesystem is
 // never written to. Retain scientific Core and Data Center infrastructure.
 for(const p of profile.excluded){
  fs.rmSync(path.join(tmp,'src','plugins',p.directory),{recursive:true,force:true});
 }
 const pkgFile=path.join(tmp,'package.json'),pkg=JSON.parse(fs.readFileSync(pkgFile,'utf8'));
 const dktsPackage=JSON.parse(fs.readFileSync(path.join(dktsRoot,'package.json'),'utf8'));
 const identity=buildIdentity();
 pkg.name='dk-test-studio-host';pkg.productName='DK Test Studio';
 // Preview is a separate app identity: never overwrite the installed stable
 // studio.dk.test package before real-host visual and update validation.
 const appId='studio.dk.test';
 pkg.version=dktsPackage.version;pkg.dktsBuildId=identity.buildId;
 if(pkg.build&&typeof pkg.build==='object'){
  pkg.build.productName='DK Test Studio';
  pkg.build.appId=appId;
  pkg.build.productName='DK Test Studio';
  pkg.build.win={...(pkg.build.win||{}),
   icon:'assets/dkds-icon.ico',executableName:'DK Test Studio'};
  pkg.build.portable={...(pkg.build.portable||{}),
   artifactName:'DKTS-Windows-V'+dktsPackage.version+'-'+identity.buildId+'.${ext}'};
  delete pkg.build.publish; // No DKDS update origin can leak into DKTS release. 
 }
 fs.writeFileSync(pkgFile,JSON.stringify(pkg,null,2)+'\n');
 const mobileFile=path.join(tmp,'mobile/app.json');
 if(fs.existsSync(mobileFile)){
  const mobile=JSON.parse(fs.readFileSync(mobileFile,'utf8'));
  mobile.expo.name='DK Test Studio';mobile.expo.slug='dk-test-studio';
  mobile.expo.version=dktsPackage.version;
  if(mobile.expo.android){
   mobile.expo.android.package=appId;
   mobile.expo.android.versionCode=identity.versionCode;
  }
  // DKTS uses the full vertical canvas: hide Android's system status bar
  // (clock, Wi-Fi, Bluetooth and battery icons) while retaining DKDS's own
  // in-app bottom status bar and the existing hidden navigation bar.
  mobile.expo.androidStatusBar={...(mobile.expo.androidStatusBar||{}),hidden:true};
  fs.writeFileSync(mobileFile,JSON.stringify(mobile,null,2)+'\n');
 }
 const mobilePkg=path.join(tmp,'mobile/package.json');
 if(fs.existsSync(mobilePkg)){
  const p=JSON.parse(fs.readFileSync(mobilePkg,'utf8'));
  p.name='dk-test-studio-mobile';p.version=dktsPackage.version;
  fs.writeFileSync(mobilePkg,JSON.stringify(p,null,2)+'\n');
 }
 // DKTS is the owning app. The FS-Pro/4200A workspace is a DKTS-owned
 // built-in ONLY in the derived DKTS copy. It is NOT installed into DKDS.
 const nativePlugin=path.join(dktsRoot,'integrations/dkds-native');
 const hostPlugin=path.join(tmp,'src/plugins/dkts-4200a');
 if(fs.existsSync(hostPlugin))throw Error('Upstream unexpectedly contains DKTS plugin');
 fs.cpSync(nativePlugin,hostPlugin,{recursive:true});
 const manifest=JSON.parse(fs.readFileSync(path.join(hostPlugin,'plugin.json'),'utf8'));
 if(manifest.id!=='com.dkts.keithley-4200')throw Error('Unexpected DKTS workspace plugin identity');
 // Keep manifest byte-compatible with its runtime-embedded declaration.
 // The upstream validator requires exact matching name/order/description.
 // Never reuse a generated catalog with removed analysis plugins.
 const generated=path.join(tmp,'src/generated/plugin-index.js');
 fs.rmSync(generated,{force:true});
 // Generic code on its way to DKDS: new files first, then the hooks that use them.
 framework.copyFiles(tmp);
 // Share the derived host's interactive TCP session through a generic capability.
 const tcpConsole=path.join(tmp,'src/plugins/connectivity-center/plugin.js');
 if(fs.existsSync(tcpConsole)){
  const source=fs.readFileSync(tcpConsole,'utf8').replace(/\r\n?/g,'\n');
  fs.writeFileSync(tcpConsole,framework.hookTcpPanel(source),'utf8');
  const file=path.join(path.dirname(tcpConsole),'plugin.json');
  const connectivity=framework.hookTcpPanelManifest(JSON.parse(fs.readFileSync(file,'utf8')));
  fs.writeFileSync(file,JSON.stringify(connectivity,null,2)+'\n','utf8');
 }
 for(const [relative,patch] of [
  ['src/core/host/studio-kernel-runtime.js',framework.hookKernel],
  ['src/core/services/connectivity-runtime.js',framework.hookAgent],
  ['src/core/services/mcp-runtime.js',framework.hookMcp],
  ['src/plugins/connectivity-center/plugin.js',framework.hookConnectivity]
 ]){
  const target=path.join(tmp,relative);
  if(fs.existsSync(target))fs.writeFileSync(target,patch(fs.readFileSync(target,'utf8').replace(/\r\n?/g,'\n'),product),'utf8');
 }
 // The protocol framing patch is confined to the DKTS staged host.
 for(const [relative,patch] of [['desktop/main-modules/tcp-runtime.js',framework.hookDesktopTcp],['mobile/plugins/DkdsLanTcp.template',framework.hookAndroidTcp]]){
  const target=path.join(tmp,relative);
  if(fs.existsSync(target))fs.writeFileSync(target,patch(fs.readFileSync(target,'utf8')),'utf8');
 }
 // DKDS's actual Electron boot code is the entrypoint, not a DKTS imitation.
 const replaceExact=(file,search,replace)=>{
  const target=path.join(tmp,file);
  // GitHub Windows runners may check out upstream text as CRLF. Normalize
  // before exact source anchors so the same pinned adapter works on all OSes.
  const value=fs.readFileSync(target,'utf8').replace(/\r\n?/g,'\n');
  if(value.split(search).length!==2)throw Error('Pinned DKDS compatibility mismatch: '+file+' / '+search.slice(0,60));
  fs.writeFileSync(target,value.replace(search,replace),'utf8');
 };
 // The upstream App mounts expo-status-bar without `hidden`, which can
 // override androidStatusBar.hidden from app.json and leave system icons
 // visible. Hide it at the mounted component as well in the DKTS-derived app.
 // Small contract fixtures may omit App.tsx; the full pinned host is checked
 // separately by test-staged-core-updater.cjs and must contain this component.
 if(fs.existsSync(path.join(tmp,'mobile/App.tsx'))){
  replaceExact('mobile/App.tsx',
   "<StatusBar style={shell.theme === 'dark' ? 'light' : 'dark'} />",
   "<StatusBar hidden style={shell.theme === 'dark' ? 'light' : 'dark'} />");
 }
 // Android has no built-in override layer upstream (desktop does), so a newer
 // com.dkts.keithley-4200 .dkplugin was rejected with "不能覆盖内置插件". Give the
 // DKTS-derived Android bridge the same versioned override contract the Core
 // package runtime already consumes: pluginOverrideList + installationKind.
 if(fs.existsSync(path.join(tmp,'src/web-bridge.js')))framework.hookMobilePluginOverrides(replaceExact);
 if(fs.existsSync(path.join(tmp,'src/core/plugins/kernel/modules/package-runtime.js')))framework.hookOverrideReconcile(replaceExact);
 if(fs.existsSync(path.join(tmp,'mobile/src/components/NativeStatusBar.tsx'))){
  replaceExact('mobile/src/components/NativeStatusBar.tsx',
   '.map(item => ({ ...item, key: `${item.pluginId}:${item.id}` }));',
   ".map(item => ({ ...item, key: `${item.pluginId}:${item.id}`, label: item.pluginId === 'builtin.connectivity-center' && item.id === 'ai-agent' ? 'AI' : item.label }));");
  replaceExact('mobile/src/components/NativeStatusBar.tsx',
   'const preservationPriority = (row: StatusRow) => {',
   "const preservationPriority = (row: StatusRow) => {\n  if (row.id === 'dkts-run-status') return 1000;");
 }
 if(fs.existsSync(path.join(tmp,'mobile/src/components/NativeHeader.tsx')))framework.hookMobileAi(tmp,replaceExact);
 replaceExact('desktop/main.js',"const APP_NAME = 'DK Data Studio';",
  "const APP_NAME = 'DK Test Studio';");
 replaceExact('desktop/main.js',"const APP_ID = 'com.dk.datastudio';",
  "const APP_ID = 'studio.dk.test';");
 const quitScript=path.join(tmp,'desktop/main-modules/shutdown-runtime.js');
 const mainScript=path.join(tmp,'desktop/main.js');
 if(fs.existsSync(quitScript)&&fs.existsSync(mainScript)){
  fs.writeFileSync(quitScript,framework.hookDesktopQuit(fs.readFileSync(quitScript,'utf8')),'utf8');
  fs.writeFileSync(mainScript,framework.hookDesktopMain(fs.readFileSync(mainScript,'utf8')),'utf8');
 }

 // On first launch, DKTS should open its 4200A testing workspace, not Data
 // Center. Existing explicit SUPER preferences still override this default.
 replaceExact('src/core/plugins/kernel/modules/workspace/top.js',
  "const selected=String(saved||preferredId||defaultSuperCandidate()||'').trim();",
  "const selected=String(saved||preferredId||'com.dkts.keithley-4200'||defaultSuperCandidate()||'').trim();");
 framework.hookShell(tmp,replaceExact);
 framework.hookUnit(tmp,replaceExact);
 framework.hookPluginServices(tmp,replaceExact);
 const motionStyles=path.join(tmp,'src/styles/motion/recipes.css');
 if(fs.existsSync(motionStyles))fs.appendFileSync(motionStyles,
  '\n'+fs.readFileSync(framework.AI_STYLES,'utf8'),'utf8');
 const hostMain=path.join(tmp,'desktop/main.js');
 fs.appendFileSync(hostMain,"\nif(process.env.DKTS_CORE_BOOT_SMOKE==='1')require('./dkts-core-boot-smoke.cjs')({app,BrowserWindow,APP_ROOT});\n");
 fs.copyFileSync(path.join(dktsRoot,'tools/dkts-core-boot-smoke.cjs'),
  path.join(tmp,'desktop/dkts-core-boot-smoke.cjs'));
 const htmlPath=path.join(tmp,'src/index.html');
 let html=fs.readFileSync(htmlPath,'utf8');
 html=html.replaceAll('DK Data Studio','DK Test Studio')
  .replaceAll('V3.72.3','V'+dktsPackage.version)
  .replace('../assets/dkds-mark.svg','../assets/dkds-icon.png');
 fs.writeFileSync(htmlPath,html,'utf8');
 // DKTS distribution supplies its FS-Pro paint in the Core Theme layer.
 fs.appendFileSync(path.join(tmp,'src/styles/theme/component-appearance.css'),
  '\n'+fs.readFileSync(path.join(dktsRoot,'tools/dkts-fspro-unit-theme.css'),'utf8'));

 // Use DKTS's pre-existing canonical icon generator, not the upstream icon.
 fs.mkdirSync(path.join(tmp,'tools'),{recursive:true});
 fs.copyFileSync(path.join(dktsRoot,'tools/generate-app-icons.cjs'),
  path.join(tmp,'tools/dkts-icon-generator.cjs'));
 fs.copyFileSync(path.join(dktsRoot,'tools/dkts-core-brand.cjs'),
  path.join(tmp,'tools/dkts-core-brand.cjs'));
 const upstreamBrand=path.join(tmp,'scripts/generate-brand-assets.js');
 fs.appendFileSync(upstreamBrand,
  "\nrequire('../tools/dkts-core-brand.cjs').applyBrand(require('node:path').resolve(__dirname,'..'));\n");
 if(patchUpdaters)framework.hookUpdates(replaceExact,product.update);
 const sourceHash=crypto.createHash('sha256')
  .update(fs.readFileSync(path.join(upstream,'package.json'))).digest('hex');
 const staging={...profile,updaterSafety,upstream:{...profile.upstream,packageSha256:sourceHash},
  dktsVersion:dktsPackage.version,buildId:identity.buildId,androidVersionCode:identity.versionCode,derivedDistribution:true,
  instrumentPlugin:'src/plugins/dkts-4200a (DKTS build only; absent upstream)',
  appId,hostRenderer:'src/index.html',
  singleApplicationIdentity:true,outputReady:false,
  updaterOrigin:'davidkane0526/DK-Test-Studio (single V/a release; DKDS upstream read-only)',
  blockingGates:['End-to-end Core UI/native updater, cache verification and rollback tests on both platforms',
   'FS-Pro Edit Page visual acceptance on real Windows/Android hosts and production 4200A controller',
   'real Windows/Android host rendering and measurement verification']};
 fs.writeFileSync(path.join(tmp,'DKTS_FRAMEWORK_STAGING.json'),
  JSON.stringify(staging,null,2)+'\n');
 if(fs.existsSync(output))fs.rmSync(output,{recursive:true,force:true});
 fs.renameSync(tmp,output);
 return staging;
}
if(require.main===module){
 const source=process.argv[2],target=process.argv[3];
 if(!source||!target)throw Error('Usage: node tools/stage-dkds-host.cjs <read-only-DKDS-checkout> <DKTS-staging-directory>');
 const result=stage(source,target);
 console.log('DKTS framework staging complete (NOT yet a distributable binary): '+
  JSON.stringify(result.counts));
}
module.exports={stage,buildIdentity};

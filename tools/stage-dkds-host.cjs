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
const {patchInteractiveTcp}=require('./dkds-tcp-interactive.cjs');
const {patchDesktopKxci,patchAndroidKxci}=require('./dkts-kxci-framing.cjs');
const {patchDesktopQuit,patchDesktopMain}=require('./dkts-measurement-exit.cjs');
const {patchKernel,patchAgent,patchMcp,patchConnectivity}=require('./dkts-ai-host.cjs');
const {patchMobileAi}=require('./dkts-ai-mobile.cjs');
const {patchMobilePluginOverrides,patchOverrideReconcile}=require('./dkts-mobile-plugin-override.cjs');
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
 // Share the derived host's interactive TCP session through a generic capability.
 const tcpConsole=path.join(tmp,'src/plugins/connectivity-center/plugin.js');
 if(fs.existsSync(tcpConsole)){
  const source=fs.readFileSync(tcpConsole,'utf8').replace(/\r\n?/g,'\n');
  fs.writeFileSync(tcpConsole,patchInteractiveTcp(source),'utf8');
  const file=path.join(path.dirname(tcpConsole),'plugin.json');
  const connectivity=JSON.parse(fs.readFileSync(file,'utf8'));
  connectivity.requiresCore.push('events');
  connectivity.capabilities.push('network.tcp.interactive');
  fs.writeFileSync(file,JSON.stringify(connectivity,null,2)+'\n','utf8');
 }
 for(const [relative,patch] of [
  ['src/core/host/studio-kernel-runtime.js',patchKernel],
  ['src/core/services/connectivity-runtime.js',patchAgent],
  ['src/core/services/mcp-runtime.js',patchMcp],
  ['src/plugins/connectivity-center/plugin.js',patchConnectivity]
 ]){
  const target=path.join(tmp,relative);
  if(fs.existsSync(target))fs.writeFileSync(target,patch(fs.readFileSync(target,'utf8').replace(/\r\n?/g,'\n')),'utf8');
 }
 // The protocol framing patch is confined to the DKTS staged host.
 for(const [relative,patch] of [['desktop/main-modules/tcp-runtime.js',patchDesktopKxci],['mobile/plugins/DkdsLanTcp.template',patchAndroidKxci]]){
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
 if(fs.existsSync(path.join(tmp,'src/web-bridge.js')))patchMobilePluginOverrides(replaceExact);
 if(fs.existsSync(path.join(tmp,'src/core/plugins/kernel/modules/package-runtime.js')))patchOverrideReconcile(replaceExact);
 if(fs.existsSync(path.join(tmp,'mobile/src/components/NativeStatusBar.tsx'))){
  replaceExact('mobile/src/components/NativeStatusBar.tsx',
   '.map(item => ({ ...item, key: `${item.pluginId}:${item.id}` }));',
   ".map(item => ({ ...item, key: `${item.pluginId}:${item.id}`, label: item.pluginId === 'builtin.connectivity-center' && item.id === 'ai-agent' ? 'AI' : item.label }));");
  replaceExact('mobile/src/components/NativeStatusBar.tsx',
   'const preservationPriority = (row: StatusRow) => {',
   "const preservationPriority = (row: StatusRow) => {\n  if (row.id === 'dkts-run-status') return 1000;");
 }
 if(fs.existsSync(path.join(tmp,'mobile/src/components/NativeHeader.tsx')))patchMobileAi(tmp,replaceExact);
 // R-20261201-013: the native status bar only read the LAN web state at mount
 // and on resume, so stopping the service from the WebView panel left it
 // showing 「已开启」. Poll the cheap native status while the app is open.
 if(fs.existsSync(path.join(tmp,'mobile/src/services/useWebServiceController.ts'))){
  replaceExact('mobile/src/services/useWebServiceController.ts',
   '  useEffect(() => { void refresh(); }, [refresh]);',
   '  useEffect(() => { void refresh(); const timer = setInterval(() => { void refresh(); }, 2000); return () => clearInterval(timer); }, [refresh]);');
 }
 replaceExact('desktop/main.js',"const APP_NAME = 'DK Data Studio';",
  "const APP_NAME = 'DK Test Studio';");
 replaceExact('desktop/main.js',"const APP_ID = 'com.dk.datastudio';",
  "const APP_ID = 'studio.dk.test';");
 const quitScript=path.join(tmp,'desktop/main-modules/shutdown-runtime.js');
 const mainScript=path.join(tmp,'desktop/main.js');
 if(fs.existsSync(quitScript)&&fs.existsSync(mainScript)){
  fs.writeFileSync(quitScript,patchDesktopQuit(fs.readFileSync(quitScript,'utf8')),'utf8');
  fs.writeFileSync(mainScript,patchDesktopMain(fs.readFileSync(mainScript,'utf8')),'utf8');
  fs.copyFileSync(path.join(dktsRoot,'tools/dkts-measurement-exit.cjs'),path.join(tmp,'desktop/dkts-measurement-exit.cjs'));
 }

 // On first launch, DKTS should open its 4200A testing workspace, not Data
 // Center. Existing explicit SUPER preferences still override this default.
 replaceExact('src/core/plugins/kernel/modules/workspace/top.js',
  "const selected=String(saved||preferredId||defaultSuperCandidate()||'').trim();",
  "const selected=String(saved||preferredId||'com.dkts.keithley-4200'||defaultSuperCandidate()||'').trim();");
 // The LAN browser loads the Core renderer at /app/. Its SDK scripts and
 // brand image resolve against the origin, outside the /app/ static tree.
 if(fs.existsSync(path.join(tmp,'desktop/lan-web-server.js'))){
  replaceExact('desktop/lan-web-server.js',
   "    if (clean === '/app' || clean === '/app/') return path.join(this.root, 'src', 'index.html');",
   [ "    if (clean === '/app/') return path.join(this.root, 'src', 'index.html');",
     "    if (['/assets/dkds-icon.png', '/sdk/platform-presentation-contract.js',",
     "      '/sdk/theme-contract.js', '/sdk/theme-coverage-contract.js'].includes(clean))",
     "      return path.join(this.root, clean.slice(1));" ].join('\n'));
  replaceExact('desktop/lan-web-server.js',
   '    const filePath = this.safeStaticPath(u.pathname);',
   [ "    if (u.pathname === '/app') {",
     "      res.writeHead(302, { Location:'/app/' + u.search, 'Cache-Control':'no-store' });",
     "      res.end();",
     "      return;",
     "    }",
     '    const filePath = this.safeStaticPath(u.pathname);' ].join('\n'));
 }
 // The context overflow stores moved primary buttons. Clear the old projection
 // before rebuilding navigation, while keeping the scoped toolbar commands.
 const desktopNavigation='src/core/ui/modules/presentation/desktop-shell.js';
 if(fs.existsSync(path.join(tmp,desktopNavigation))){
  replaceExact(desktopNavigation,
   '    primary?.replaceChildren();secondary.replaceChildren();overflow?.replaceChildren();',
   [ '    primary?.replaceChildren();secondary.replaceChildren();overflow?.replaceChildren();',
     `    document.querySelector('#contextOverflowMenu')?.querySelectorAll(':scope > .activity-tab[data-dkds-context-overflow-activity="1"]')`,
     '      .forEach(node=>node.remove());' ].join('\n'));
 }
 // Keep the Core splitter's touch and capture behavior while sizing the
 // DKTS instance with tokens consumed by the Core-owned seam and grip.
 const splitStyles='src/styles/structure/super-top-contract.css';
 if(fs.existsSync(path.join(tmp,splitStyles))){
  replaceExact(splitStyles,'.dkds-split-handle[data-axis="y"]{height:8px;',
   '.dkds-split-handle[data-axis="y"]{height:var(--dkds-split-handle-size,8px);');
  replaceExact(splitStyles,'.dkds-split-handle[data-axis="x"]{width:8px;',
   '.dkds-split-handle[data-axis="x"]{width:var(--dkds-split-handle-size,8px);');
  replaceExact(splitStyles,'left:50%;top:3px;width:44px;height:2px;',
   'left:50%;top:var(--dkds-split-grip-inset,3px);width:var(--dkds-split-grip-length,44px);height:2px;');
  replaceExact(splitStyles,'left:3px;top:50%;width:2px;height:44px;',
   'left:var(--dkds-split-grip-inset,3px);top:50%;width:2px;height:var(--dkds-split-grip-length,44px);');
 }
 // The Web host must leave room for the Core context overflow control.
 // Native mobile already projects these actions into its own header.
 const webShellStyles=path.join(tmp,'src/styles/structure/schema-and-plugin-ui.css');
 if(fs.existsSync(webShellStyles))fs.appendFileSync(webShellStyles,`
@media (max-width:760px){
 html[data-dkds-host="web"] .topbar-primary{height:auto;min-height:0}
 html[data-dkds-host="web"] .topbar-primary{flex-wrap:wrap;gap:4px;padding:4px 5px}
 html[data-dkds-host="web"] .topbar-primary>.brand{display:none}
 html[data-dkds-host="web"] .topbar-primary>.global-commandbar{order:1}
 html[data-dkds-host="web"] .topbar-primary>.system-commandbar{order:2}
 html[data-dkds-host="web"] .topbar-primary>.workspace-commandbar{order:3;flex:1 1 100%}
 html[data-dkds-host="web"] .topbar-primary :is(.global-commandbar,.system-commandbar) .toolbar-btn{
  --dkds-command-padding-inline:5px;font-size:11px;min-width:0
 }
 html[data-dkds-host="web"] .topbar-primary #editMenuBtn{min-width:0}
}
`,'utf8');
 const navStyles=path.join(tmp,'src/styles/structure/shell-navigation.css');
 if(fs.existsSync(navStyles))fs.appendFileSync(navStyles,`
@media (max-width:760px){
 html[data-dkds-host="web"] .topbar{height:auto;min-height:0}
 html[data-dkds-host="web"] .context-commandbar{padding-left:0}
}
`,'utf8');
 const motionStyles=path.join(tmp,'src/styles/motion/recipes.css');
 if(fs.existsSync(motionStyles))fs.appendFileSync(motionStyles,
  '\n'+fs.readFileSync(path.join(dktsRoot,'tools/dkts-ai-presence.css'),'utf8'),'utf8');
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
 if(patchUpdaters){
 // Route all updater APIs and assets to the single DKTS V/a release.
 replaceExact('src/app/modules/floating-docks.js',
  "if(el)el.textContent=(label[state]||state)+(result.version?' · V'+result.version:'')+",
  "if(el)el.textContent=(label[state]||state)+(result.version?' · V'+result.version:'')+(result.buildId?' '+result.buildId:'')+");
 replaceExact('desktop/native-update.js',
  "const expected='https://github.com/davidkane0526/DK-Data-Studio/releases/download/'+release.tag_name+'/';",
  "const expected='https://davidkane0526.github.io/DK-Test-Studio/app/'+release.tag_name+'/';");
 replaceExact('desktop/native-update.js',
  "const RELEASES='https://api.github.com/repos/davidkane0526/DK-Data-Studio/releases?per_page=100';",
  "const RELEASES='https://davidkane0526.github.io/DK-Test-Studio/app/releases.json';");
 // DKTS is private: updates come only from its fixed Pages channel.
 replaceExact('desktop/native-update.js',
  "    url.hostname==='api.github.com'||url.hostname==='github.com'||\n    url.hostname==='release-assets.githubusercontent.com'||\n    url.hostname.endsWith('.githubusercontent.com')\n",
  "    url.hostname==='davidkane0526.github.io'&&!url.port&&url.pathname.startsWith('/DK-Test-Studio/app/')\n");
 // Only a real rate limit may delay the next check; a 404 must stay a 404.
 replaceExact('desktop/native-update.js',"const when=time>0?","const when=rateLimited&&time>0?");
 replaceExact('desktop/native-update.js','error.retryAt=time;','error.retryAt=rateLimited?time:0;');
 replaceExact('desktop/native-update.js',
  "rateLimited?'GitHub API 限流':status===403?'GitHub 拒绝访问':'GitHub 请求失败';",
  "rateLimited?'更新服务限流':status===403?'更新服务拒绝访问':'更新服务请求失败';");
 replaceExact('desktop/native-update.js',
  "(endpoint.startsWith('https://api.github.com')?'API':'下载')","(endpoint===RELEASES?'清单':'下载')");
 replaceExact('desktop/native-update.js','GitHub API 暂时限流，请稍后重试','更新服务暂时不可用，请稍后重试');
 replaceExact('desktop/native-update.js',
  "const PREVIEW=/^dkds-windows-v(\\d+\\.\\d+\\.\\d+)-(a\\d{4,})$/;",
  "const PREVIEW=/^dkts-v(\\d+\\.\\d+\\.\\d+)-(a\\d+)$/;");
 replaceExact('desktop/native-update.js',
  "const PORTABLE=/^DK-Data-Studio-Portable-(\\d+\\.\\d+\\.\\d+)-(a\\d{4,})-x64\\.exe$/;",
  "const PORTABLE=/^DKTS-Windows-V(\\d+\\.\\d+\\.\\d+)-(a\\d+)\\.exe$/;");
 // The native package updater compares the full V/a identity, not semver alone.
 replaceExact('desktop/native-update.js',
  "const x=/^a(\\d{4,})$/.exec(String(a||'')),y=/^a(\\d{4,})$/.exec(String(b||''));",
  "const x=/^a(\\d+)$/.exec(String(a||'')),y=/^a(\\d+)$/.exec(String(b||''));");
 replaceExact('desktop/native-update.js',
  'function pickRelease(releases,currentVersion){',
  "function pickRelease(releases,currentVersion,currentBuildId='a0'){");
 replaceExact('desktop/native-update.js',
  'const releaseVersion=releaseMatch[1],releaseBuildId=releaseMatch[2];',
  'const releaseVersion=releaseMatch[1],releaseBuildId=releaseMatch[2];\n    const expectedVersionCode=100000+Number(releaseBuildId.slice(1));\n    const releaseNotes=String(release.body||\'\');\n    if(!releaseNotes.includes(\'Build identity: \'+releaseBuildId)||!releaseNotes.includes(\'Android versionCode: \'+expectedVersionCode))continue;');
 replaceExact('desktop/native-update.js',
  'if(!match||match[1]!==releaseVersion||match[2]!==releaseBuildId||!newer(releaseVersion,currentVersion))continue;',
  'if(!match||match[1]!==releaseVersion||match[2]!==releaseBuildId||(!newer(releaseVersion,currentVersion)&&!(releaseVersion===currentVersion&&compareBuildIds(releaseBuildId,currentBuildId)>0)))continue;');
 replaceExact('desktop/native-update.js',
  "function createPortableUpdater({app,userData,scriptPath,currentVersion,portablePath=process.env.PORTABLE_EXECUTABLE_FILE||''}){",
  "function createPortableUpdater({app,userData,scriptPath,currentVersion,currentBuildId='a0',portablePath=process.env.PORTABLE_EXECUTABLE_FILE||''}){");
 replaceExact('desktop/native-update.js',
  'const status=()=>({status:state,version:candidate?.version||currentVersion,error,progress,',
  'const status=()=>({status:state,version:candidate?.version||currentVersion,buildId:candidate?.buildId||currentBuildId,installedVersion:currentVersion,installedBuildId:currentBuildId,error,progress,');
 replaceExact('desktop/native-update.js',
  'const next=pickRelease(releases,currentVersion);',
  'const next=pickRelease(releases,currentVersion,currentBuildId);');
 replaceExact('desktop/native-update.js',
  "state=file&&file.version===next.version&&file.digest===next.digest?'ready':'available';",
  "state=file&&file.version===next.version&&file.buildId===next.buildId&&file.digest===next.digest?'ready':'available';");
 replaceExact('desktop/native-update.js',
  "if(!newer(candidate.version,currentVersion))throw Error('更新版本必须高于本地版本');",
  "if(!newer(candidate.version,currentVersion)&&!(candidate.version===currentVersion&&compareBuildIds(candidate.buildId,currentBuildId)>0))throw Error('更新版本必须高于本地版本');");
 replaceExact('desktop/native-update.js',
  "staged=path.join(folder,'DKDS-portable-'+candidate.version+'.exe');",
  "staged=path.join(folder,'DKTS-portable-'+candidate.version+'-'+candidate.buildId+'.exe');");
 replaceExact('desktop/native-update.js',
  'const downloadNeeded=file?.version!==candidate.version||',
  'const downloadNeeded=file?.version!==candidate.version||file?.buildId!==candidate.buildId||');
 replaceExact('desktop/native-update.js',
  'file={version:candidate.version,digest:candidate.digest};',
  'file={version:candidate.version,buildId:candidate.buildId,digest:candidate.digest};');
 replaceExact('desktop/main-modules/online-update-ipc.js',
  "const userData=app.getPath('userData'),currentVersion=app.getVersion();",
  "const userData=app.getPath('userData'),currentVersion=app.getVersion(),currentBuildId=require('../../package.json').dktsBuildId||'a0';");
 replaceExact('desktop/main-modules/online-update-ipc.js',
  "scriptPath:path.join(__dirname,'../apply-portable-update.ps1'),currentVersion});",
  "scriptPath:path.join(__dirname,'../apply-portable-update.ps1'),currentVersion,currentBuildId});");
 replaceExact('desktop/main-modules/online-update-ipc.js',
  'const hot=createUiHotUpdater({userData,currentVersion});',
  'const hot=createUiHotUpdater({userData,currentVersion,currentBuildId});');
 // The unified updater accepts only DKTS V/a assets. Android still
 // requires the stable DKTS package ID and installed signing certificate.
 replaceExact('desktop/ui-hot-update.js',
  "const prefix='https://github.com/'+REPO+'/releases/download/'+chosen.tag_name+'/';",
  "const prefix='https://davidkane0526.github.io/DK-Test-Studio/app/'+chosen.tag_name+'/';");
 replaceExact('desktop/ui-hot-update.js',
  "const REPO='davidkane0526/DK-Data-Studio';",
  "const REPO='davidkane0526/DK-Test-Studio';");
 replaceExact('desktop/ui-hot-update.js',
  "const FILES=Object.freeze(['src/styles/structure/connectivity-panels.css',\n  'src/styles/platform/native-client-shell.css','src/styles/theme/component-appearance.css']);",
  "const FILES=Object.freeze(['src/styles/structure/connectivity-panels.css',\n  'src/styles/platform/native-client-shell.css','src/styles/theme/component-appearance.css','src/plugins/dkts-4200a/ui-shell.css']);");
 replaceExact('desktop/ui-hot-update.js',
  'const buildIdPattern=/^a\\d{4,}$/;',
  'const buildIdPattern=/^a\\d+$/;');
 replaceExact('desktop/ui-hot-update.js',
  'const releasePattern=/^dkds-(?:ui|android)-v(\\d+\\.\\d+\\.\\d+)-(a\\d{4,})$/;',
  'const releasePattern=/^dkts-v(\\d+\\.\\d+\\.\\d+)-(a\\d+)$/;');
 replaceExact('desktop/ui-hot-update.js',
  'function createUiHotUpdater({userData,currentVersion}){',
  "function createUiHotUpdater({userData,currentVersion,currentBuildId='a0'}){");
 replaceExact('desktop/ui-hot-update.js',
  "let status='idle',error='',appVersion=currentVersion,buildId='a0000',tag='',css='',busy=null;",
  "let status='idle',error='',appVersion=currentVersion,buildId=currentBuildId,tag='',css='',busy=null;");
 replaceExact('desktop/ui-hot-update.js',
  "const value=valid(row.bundle,currentVersion);",
  "const value=valid(row.bundle,currentVersion);\n    if(compareUiIdentities({appVersion:row.bundle.appVersion,buildId:row.bundle.buildId},{appVersion:currentVersion,buildId:currentBuildId})<0)throw Error('Cached UI is older than the installed app');");
 replaceExact('desktop/ui-hot-update.js',
  "catch{css='';tag='';appVersion=currentVersion;buildId='a0000';}",
  "catch{css='';tag='';appVersion=currentVersion;buildId=currentBuildId;}");
 replaceExact('tools/updates/build-ui-hot-bundle.js',
  "if(!/^a\\d{4,}$/.test(buildId))",
  "if(!/^a\\d+$/.test(buildId))");
 replaceExact('tools/updates/build-ui-hot-bundle.js',
  "  'src/styles/platform/native-client-shell.css',\n  'src/styles/theme/component-appearance.css'",
  "  'src/styles/platform/native-client-shell.css',\n  'src/styles/theme/component-appearance.css',\n  'src/plugins/dkts-4200a/ui-shell.css'");
 replaceExact('tools/updates/build-ui-hot-bundle.js',
  "repository:'davidkane0526/DK-Data-Studio'",
  "repository:'davidkane0526/DK-Test-Studio'");
 replaceExact('mobile/plugins/DkdsAppUpdate.template',
  'private static final String REPO = "davidkane0526/DK-Data-Studio";',
  'private static final String REPO = "davidkane0526/DK-Test-Studio";');
 replaceExact('mobile/plugins/DkdsAppUpdate.template',
  'private static final String API = "https://api.github.com/repos/" + REPO + "/releases?per_page=100";',
  'static final String CHANNEL = "https://davidkane0526.github.io/DK-Test-Studio/app/";\n    private static final String API = CHANNEL + "releases.json";');
 replaceExact('mobile/plugins/DkdsAppUpdate.template',
  '        return h.equals("api.github.com")||h.equals("github.com")||\n            h.equals("release-assets.githubusercontent.com")||\n            h.endsWith(".githubusercontent.com");',
  '        return h.equals("davidkane0526.github.io")&&url.getPort()==-1&&\n            !url.getPath().contains("..")&&url.getPath().startsWith("/DK-Test-Studio/app/");');
 replaceExact('mobile/plugins/DkdsAppUpdate.template',
  '!url.startsWith("https://github.com/"+REPO+"/releases/download/"+\n                    row.getString("tag_name")+"/")',
  '!url.startsWith(CHANNEL+row.getString("tag_name")+"/")');
 replaceExact('mobile/plugins/DkdsAppUpdate.template','long at=retry>0L?retry:reset;','long at=retry>0L?retry:limited?reset:0L;');
 replaceExact('mobile/plugins/DkdsAppUpdate.template',
  'limited?"GitHub API 限流":status==403?"GitHub 拒绝访问":"GitHub 请求失败"',
  'limited?"更新服务限流":status==403?"更新服务拒绝访问":"更新服务请求失败"');
 replaceExact('mobile/plugins/DkdsAppUpdate.template',
  '(url.startsWith("https://api.github.com")?" · API":" · 下载")','(url.equals(API)?" · 清单":" · 下载")');
 replaceExact('mobile/plugins/DkdsAppUpdate.template','GitHub API 限流，稍后自动恢复','更新服务暂时不可用，稍后自动恢复');
 replaceExact('mobile/plugins/DkdsAppUpdate.template',
  'private static final String APK_ASSET = "DK-Data-Studio-arm64-v8a-release.apk";',
  'private static final Pattern APK_ASSET = Pattern.compile("DKTS-Android-V(\\\\d+\\\\.\\\\d+\\\\.\\\\d+)-(a\\\\d+)\\\\.apk");');
 replaceExact('mobile/plugins/DkdsAppUpdate.template',
  'Pattern.compile("dkds-android-v(\\\\d+\\\\.\\\\d+\\\\.\\\\d+)-(a\\\\d{4,})")',
  'Pattern.compile("^dkts-v(\\\\d+\\\\.\\\\d+\\\\.\\\\d+)-(a\\\\d+)$")');
  replaceExact('mobile/plugins/DkdsAppUpdate.template',
   'if(row.optBoolean("draft",false)||!tagMatcher.matches())continue;',
   'if(row.optBoolean("draft",false)||!tagMatcher.matches())continue;\n            long expectedVersionCode=100000L+Long.parseLong(tagMatcher.group(2).substring(1));\n            String releaseNotes=row.optString("body","");\n            if(!releaseNotes.contains("Build identity: "+tagMatcher.group(2))||!releaseNotes.contains("Android versionCode: "+expectedVersionCode))continue;');
  replaceExact('mobile/plugins/DkdsAppUpdate.template',
   'if(APK_ASSET.equals(item.optString("name")))apk=item;',
   'Matcher asset=APK_ASSET.matcher(item.optString("name"));if(asset.matches()&&releaseVersion.equals(asset.group(1))&&releaseBuildId.equals(asset.group(2)))apk=item;');
  replaceExact('mobile/plugins/DkdsAppUpdate.template',
   'JSONObject status() throws org.json.JSONException {',
   'private String installedBuildId(){\n        try{int code=activity.getPackageManager().getPackageInfo(activity.getPackageName(),0).versionCode;return code>=100000?"a"+(code-100000):"a0";}\n        catch(Exception ignored){return "a0";}\n    }\n    JSONObject status() throws org.json.JSONException {');
  replaceExact('mobile/plugins/DkdsAppUpdate.template',
   'return new JSONObject().put("status",state).put("version",version)',
   'return new JSONObject().put("status",state).put("version",version).put("buildId",candidate==null?installedBuildId():candidate.buildId).put("installedBuildId",installedBuildId())');
  replaceExact('mobile/plugins/DkdsAppUpdate.template',
   'if(found==null||compareVersions(found.version,installed)<=0){',
   'int versionOrder=found==null?-1:compareVersions(found.version,installed);\n                if(found==null||versionOrder<0||(versionOrder==0&&compareBuildIds(found.buildId,installedBuildId())<=0)){');
  replaceExact('mobile/plugins/DkdsAppUpdate.template',
   'if(candidate==null||!candidate.version.equals(found.version)||',
   'if(candidate==null||!candidate.version.equals(found.version)||!candidate.buildId.equals(found.buildId)||');
  replaceExact('mobile/plugins/DkdsAppUpdate.template',
   'try{verifyDownloaded(apk,selected);validateApk(apk,selected.version);}',
   'try{verifyDownloaded(apk,selected);validateApk(apk,selected.version,selected.buildId);}');
  replaceExact('mobile/plugins/DkdsAppUpdate.template',
   'validateApk(apk,selected.version);',
   'validateApk(apk,selected.version,selected.buildId);');
  replaceExact('mobile/plugins/DkdsAppUpdate.template',
   'File destination=new File(folder,"verified-update.apk");',
   'File destination=new File(folder,"DKTS-"+selected.version+"-"+selected.buildId+".apk");');
  replaceExact('mobile/plugins/DkdsAppUpdate.template',
   'File temp=new File(folder,"download.tmp");',
   'File temp=new File(folder,"download-"+selected.version+"-"+selected.buildId+".tmp");');
  replaceExact('mobile/plugins/DkdsAppUpdate.template',
   'private void validateApk(File apk,String expectedVersion)throws Exception{',
   'private void validateApk(File apk,String expectedVersion,String expectedBuildId)throws Exception{');
  replaceExact('mobile/plugins/DkdsAppUpdate.template',
   '||!expectedVersion.equals(archive.versionName))',
   '||!expectedVersion.equals(archive.versionName)||archive.versionCode!=100000+Integer.parseInt(expectedBuildId.substring(1)))');
 replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
  '!url.startsWith("https://github.com/"+REPO+"/releases/download/"+latestTag+"/")',
  '!url.startsWith(DkdsAppUpdateManager.CHANNEL+latestTag+"/")');
 replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
  'private static final String REPO="davidkane0526/DK-Data-Studio";',
  'private static final String REPO="davidkane0526/DK-Test-Studio";');
   replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
   'private static final Pattern TAG=Pattern.compile("dkds-(?:ui|android)-v(\\\\d+\\\\.\\\\d+\\\\.\\\\d+)-[0-9]+");',
   'private static final Pattern TAG=Pattern.compile("^dkts-v(\\\\d+\\\\.\\\\d+\\\\.\\\\d+)-(a\\\\d+)$");');
  replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
   'private static final String[] FILES={"src/styles/structure/connectivity-panels.css",\n    "src/styles/platform/native-client-shell.css","src/styles/theme/component-appearance.css"};',
   'private static final String[] FILES={"src/styles/structure/connectivity-panels.css",\n    "src/styles/platform/native-client-shell.css","src/styles/theme/component-appearance.css","src/plugins/dkts-4200a/ui-shell.css"};');
  replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
   'private volatile String status="idle",version="",tag="",error="",css="";',
   'private volatile String status="idle",version="",buildId="a0",tag="",error="",css="";');
  replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
   'try{JSONObject data=readBundle(active);css=validate(data);tag=data.optString("_tag");version=data.optString("version");}',
   'try{JSONObject data=readBundle(active);css=validate(data);tag=data.optString("_tag");version=data.optString("appVersion");buildId=data.optString("buildId","a0");}');
  replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
   'try{JSONObject data=readBundle(backup);css=validate(data);tag=data.optString("_tag");version=data.optString("version");',
   'try{JSONObject data=readBundle(backup);css=validate(data);tag=data.optString("_tag");version=data.optString("appVersion");buildId=data.optString("buildId","a0");');
  replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
   'catch(Exception ignored){css="";tag="";version="";}',
   'catch(Exception ignored){css="";tag="";version="";buildId="a0";}');
  replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
   '    }\n  }\n  private static void copy(File a,File b)throws Exception{',
   '    }\n    try{String installed=installedBuildId();if(DkdsAppUpdateManager.compareBuildIds(buildId,installed)<0){css="";tag="";version="";buildId=installed;}}catch(Exception ignored){}\n  }\n  private static void copy(File a,File b)throws Exception{');
  replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
   '  private String installedVersion()throws Exception{',
   '  private String installedBuildId()throws Exception{int code=activity.getPackageManager().getPackageInfo(activity.getPackageName(),0).versionCode;return code>=100000?"a"+(code-100000):"a0";}\n  private String installedVersion()throws Exception{');
  replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
   'return candidate[0].equals(current[0])&&candidate[1].equals(current[1]);',
   'return available.equals(installed);');
  replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
   'if(!"dkds-ui-v1".equals(doc.optString("schema"))||!REPO.equals(doc.optString("repository")))',
   'if(!"dkds-ui-v2".equals(doc.optString("schema"))||!REPO.equals(doc.optString("repository")))');
  replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
   'String ver=doc.optString("version");',
   'String ver=doc.optString("appVersion");');
  replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
   'JSONObject files=doc.getJSONObject("files");',
   'if(!doc.optString("buildId").matches("a\\\\d+"))throw new SecurityException("Invalid UI build identity");\n    JSONObject files=doc.getJSONObject("files");');
  replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
   'return new JSONObject().put("status",status).put("version",version).put("tag",tag).put("error",error).put("applied",!css.isEmpty());',
   'return new JSONObject().put("status",status).put("appVersion",version).put("version",version).put("buildId",buildId).put("tag",tag).put("error",error).put("applied",!css.isEmpty());');
  replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
   'JSONObject chosen=null,asset=null;String latestTag="",latestVersion="";long latestRun=-1;',
   'JSONObject chosen=null,asset=null;String latestTag="",latestVersion="",latestBuildId="";long latestRun=-1;');
  replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
   'String tagVersion=matcher.group(1);',
   'String tagVersion=matcher.group(1),tagBuildId=matcher.group(2);');
  replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
   'long run=Long.parseLong(row.getString("tag_name").substring(row.getString("tag_name").lastIndexOf(\'-\')+1));',
   'long run=Long.parseLong(tagBuildId.substring(1));');
  replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
   'chosen=row;asset=target;latestTag=row.getString("tag_name");latestVersion=tagVersion;latestRun=run;',
   'chosen=row;asset=target;latestTag=row.getString("tag_name");latestVersion=tagVersion;latestBuildId=tagBuildId;latestRun=run;');
  replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
   'if(chosen==null||latestTag.equals(tag)){status="current";return;}',
   'String floor=installedBuildId();if(DkdsAppUpdateManager.compareBuildIds(buildId,floor)>0)floor=buildId;\n        if(chosen==null||DkdsAppUpdateManager.compareBuildIds(latestBuildId,floor)<=0){status="current";return;}');
  replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
   'if(!latestVersion.equals(bundle.optString("version")))throw new SecurityException("UI version mismatch");',
   'if(!latestVersion.equals(bundle.optString("appVersion"))||!latestBuildId.equals(bundle.optString("buildId")))throw new SecurityException("UI version/build identity mismatch");');
  replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
   'css=nextCss;tag=latestTag;version=latestVersion;status="updated";',
   'css=nextCss;tag=latestTag;version=latestVersion;buildId=latestBuildId;status="updated";');
 }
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

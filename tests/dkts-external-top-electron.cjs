'use strict';
// Exercise the real generic DKDS host, not the derived product catalog. Only
// the OS shell IPC services are stubbed. No user profile, network or instrument.
const path=require('node:path'),fs=require('node:fs'),os=require('node:os'),assert=require('node:assert/strict');
const {app,BrowserWindow,ipcMain,session}=require('electron');
const [root,oldPath,nextPath]=process.argv.slice(-3).map(p=>path.resolve(p));
if(!nextPath)throw Error('Usage: electron this-test.cjs prepared-DKDS prior.dkplugin candidate.dkplugin');
const {createPluginPackageRuntime}=require(path.join(root,'desktop/main-modules/plugin-package-runtime'));
const {createAuxiliaryWindowRuntime}=require(path.join(root,'desktop/main-modules/auxiliary-window-runtime'));
const {installInterfaceLayout}=require(path.join(root,'desktop/main-modules/interface-layout-runtime'));
const {readPluginPackageFile}=require(path.join(root,'desktop/plugin-package-reader'));
const {resolvePluginWindow,listPluginWindows}=require(path.join(root,'desktop/plugin-window-manager'));
const sandbox=fs.mkdtempSync(path.join(os.tmpdir(),'dkts-external-'));
app.setPath('userData',sandbox);
app.setAppPath(root);
app.commandLine.appendSwitch('disable-background-networking');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const script=(win,js)=>win.webContents.executeJavaScript(js);
const errors=[],outbound=[];
const id='com.dkts.keithley-4200',activity='dkts-keithley-4200';
async function verify(){
 const partition='persist:dkts-test',store=session.fromPartition(partition);
 store.webRequest.onBeforeRequest((req,done)=>{
  const cancel=!/^(file|data|blob|about):/.test(req.url);if(cancel)outbound.push(new URL(req.url).origin);done({cancel});
 });
 store.setPermissionRequestHandler((wc,p,answer)=>answer(false));
 store.setPermissionCheckHandler(()=>false);
 app.on('web-contents-created',(_event,wc)=>{
  wc.setWindowOpenHandler(()=>({action:'deny'}));wc.on('will-navigate',event=>event.preventDefault());
  wc.on('console-message',details=>{if(details.level==='error')errors.push(String(details.message).slice(0,300));});
  wc.on('preload-error',(_event,_path,e)=>errors.push(e.message));
 });
 const runtime=createPluginPackageRuntime({app,BrowserWindow});
 assert.equal(app.getPath('userData'),sandbox);
 const prior=readPluginPackageFile(oldPath),candidate=readPluginPackageFile(nextPath);
 const v0=prior.manifest.version,v1=candidate.manifest.version;
 assert.equal(prior.manifest.id,id);assert.equal(candidate.manifest.id,id);assert.notEqual(v0,v1);
 assert.equal(runtime.isBundledPluginId(id),false);
 const plan=runtime.pluginInstallPlan(prior);
 assert.equal(plan.installationKind,'external');assert.equal(plan.exists,false);
 assert.equal(path.dirname(plan.target),path.join(sandbox,'plugins'));
 runtime.commitPluginInstall(plan,{confirmedPlan:plan});
 const active=()=>runtime.installedExternalPluginPackages().find(p=>p.manifest.id===id);
 const original=active();assert.equal(original.manifest.version,v0);
 // A malformed archive may never destroy a supported user-installed package.
 const file=fs.readFileSync(nextPath);
 assert.equal(file.readUInt32LE(0),0x04034b50);
 await assert.rejects(runtime.installLanPluginPackage(file.subarray(0,82),{id}));
 assert.equal(active().manifest.version,v0);
 const upgraded=await runtime.installLanPluginPackage(file,{id});assert.equal(upgraded.installed,true);
 assert.equal(active().manifest.version,v1);
 assert.equal((await runtime.installLanPluginPackage(file,{id})).skipped,true);
 assert.equal(runtime.restoreInstalledPackage(id,original).ok,true);
 assert.equal(active().manifest.version,v0);
 const upgradePlan=runtime.pluginInstallPlan(candidate);assert.equal(upgradePlan.previousVersion,v0);
 const installed=runtime.commitPluginInstall(upgradePlan,{confirmedPlan:upgradePlan});
 assert.equal(installed.previousPackage.manifest.version,v0); assert.equal(active().manifest.version,v1);
 assert.deepEqual(active().files,candidate.files);
 const common=()=>({preload:path.join(root,'desktop/preload.js'),partition,contextIsolation:true,nodeIntegration:false,sandbox:false,backgroundThrottling:false});
 const main=new BrowserWindow({width:1680,height:1040,minWidth:1200,minHeight:760,frame:false,webPreferences:common()});
 const resolve=activityId=>resolvePluginWindow(root,activityId,runtime.installedExternalPluginPackages(),runtime.installedPluginOverridePackages());
 const list=()=>listPluginWindows(root,runtime.installedExternalPluginPackages(),runtime.installedPluginOverridePackages());
 const aux=createAuxiliaryWindowRuntime({app,BrowserWindow,appRoot:root,commonWindowPreferences:common,nativeWindowBackground:()=>'#f5f7fb',resolveConfiguredPluginWindow:resolve,listConfiguredPluginWindows:list,isAppQuitting:()=>false});
 installInterfaceLayout({ipcMain,BrowserWindow,primary:()=>main,auxiliaryBootstrap:aux.auxiliaryBootstrap});
 ipcMain.handle('windows:getActivityBootstrap',event=>aux.auxiliaryBootstrap.get(event.sender.id));
 ipcMain.on('windows:activityReady',(event,payload)=>aux.markAuxiliaryWindowReady(BrowserWindow.fromWebContents(event.sender),payload));
 ipcMain.on('windows:activityFailed',(event,error)=>aux.markAuxiliaryWindowFailed(BrowserWindow.fromWebContents(event.sender),error));
 ipcMain.handle('plugins:listExternal',()=>runtime.readInstalledExternalPlugins());
 ipcMain.handle('plugins:listOverrides',()=>runtime.readInstalledPluginOverrides());
 ipcMain.handle('windows:listPluginWindows',()=>list());
 for(const [key,value] of Object.entries({
  'windows:getCurrentState':{maximized:false},'windows:syncPluginActivities':[],'windows:prewarmActivity':false,
  'system:getDevToolsState':{available:false,open:false},'system:getRuntimeStatus':{memory:{rss:12582912}},
  'system:getAppearanceTheme':'light','system:setAppearanceTheme':'light','system:getShutdownSmokeMode':false,
  'plugins:algorithmCatalog':[],'uiHot:check':{},'agent:getSecret':'','uiHot:css':'','uiHot:status':{},'onlineUpdate:status':{},'onlineUpdate:check':{},'update:getStatus':{},
  'update:getSettings':{},'lanweb:getStatus':{},'lanweb:getSettings':{},'mcp:getStatus':{},'capabilities:publishSnapshot':true,'diagnostics:getEnvironment':{}
 }))ipcMain.handle(key,()=>value);
 await main.loadFile(path.join(root,'src/index.html'));
 const deadline=Date.now()+18000;
 let info;
 do {
  await pause(100);
  info=await script(main,`(async()=>{if(!window.DKDSKernel?.get?.('core.capabilities.get'))return null;
   try {const row=await DKDSKernel.call('core.capabilities.get',{id:'studio.workflow'},{source:'ai-agent'});
    return {version:row?.version,owner:row?.owner,ops:row?.metadata?.operationProvider?.operations?.length};}
   catch(e){return {error:e.message};}})()`);
 }while(!info?.version&&Date.now()<deadline);
 console.log('External plugin discovery',JSON.stringify(info));assert.equal(info?.owner,id);assert.equal(info.version,v1);assert(info.ops>0);
 assert.equal(resolve(activity).packageManifest.version,v1);
 aux.createOrFocusAuxiliaryWindow(main,{activityId:activity,projectTabId:'fixture',project:{version:1,name:'Fixture',plugins:{},datasets:[]},diagnosticRun:true,artifactSnapshot:[]});
 const limit=Date.now()+18000;
 while(!aux.auxiliaryFailures.size&&(!aux.auxiliaryReady.size||aux.auxiliaryReady.size!==aux.auxiliaryWindows.size)&&Date.now()<limit)await pause(50);
 assert.equal(aux.auxiliaryFailures.size,0,JSON.stringify([...aux.auxiliaryFailures]));assert.equal(aux.auxiliaryReady.size,1);
 const child=[...aux.auxiliaryWindows.values()][0];
 const render=await script(child,`({visible:document.getElementById('dktsKeithley4200Page')?.getBoundingClientRect().width>0,tree:!!document.querySelector('[data-dkts-template-tree]'),header:document.body.innerText.slice(0,85)})`);
 assert(render.visible&&render.tree,JSON.stringify(render));assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);
 console.log('External DKDS TOP PASS',JSON.stringify({prior:v0,candidate:v1,files:Object.keys(candidate.files).length,rollbacks:1,lan:'installed+duplicate+malformed',...info,render,errors,outbound}));
}
app.whenReady().then(verify).then(()=>app.exit(0)).catch(error=>{console.error(error,errors,outbound);app.exit(1);});

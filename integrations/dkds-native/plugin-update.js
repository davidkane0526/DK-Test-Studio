(()=>{
 'use strict';
 // Plugin update check, verification and installation.
 // Part of the 4200A workbench: see panel-context.js for "late", "app" and "ws".
 function attach({ctx,app,late,ws}){
  const {tr,instrumentIdle}=late;
  const {measurementRuntime,manifest}=app;
  Object.assign(app,{checkPluginUpdate,installPluginForAutomation});
  const {newerVersion,sha256Hex}=ctx.packages;
  const PLUGIN_CHANNEL='https://davidkane0526.github.io/DK-Test-Studio/plugin-2/';
  const pluginUpdatePrefs=ctx.ui.settings.define('plugin-update',{defaults:{dismissed:'',pending:''}});
  // Retire the restart marker only after Core activated this exact override.
  // Otherwise restoring the bundled plugin would leave it unable to reinstall.
  ctx.events?.on?.('plugin:activated',event=>{
   if(event?.id===manifest.id&&event.manifest?.id===manifest.id&&event.manifest.version===manifest.version&&
      pluginUpdatePrefs.get('pending')===manifest.version)pluginUpdatePrefs.set({pending:''});
  });
  const pluginInstaller=()=>ctx.packages.install;
  let pluginUpdateBusy=false;
  // R-20261208-021: DKDS compares an update with the version already installed and waiting for a
  // restart, not with the running one. Remember that version so the same package is not offered again.
  const pendingVersion=()=>{const value=String(pluginUpdatePrefs.get('pending')||'');return value&&newerVersion(value,manifest.version)?value:'';};
  const rememberInstalled=version=>pluginUpdatePrefs.set({dismissed:'',pending:String(version||'')});
  const notNewerThanInstalled=error=>/PLUGIN_VERSION_NOT_NEWER|必须高于当前有效版本/.test(String(error?.message||'')+' '+String(error?.code||'')+' '+String(error?.dkdsDialog?.detail||''));
  async function checkPluginUpdate({manual=false}={}){
   if(pluginUpdateBusy)return;
   pluginUpdateBusy=true;
   try{
    if(manual)ctx.status.set(tr('正在检查 DKTS 插件更新…','Checking for DKTS plugin updates…'));
    const info=await readChannelInfo();
    const pending=pendingVersion(),baseline=pending||manifest.version;
    const available=newerVersion(info.version,baseline)?info:null;
    ws.pluginUpdate=available;
    if(!available){
     if(pending)ctx.status.set(tr('DKTS 插件 v','DKTS plugin v')+pending+tr(' 已安装，重启 DKTS 后生效',' is installed; restart DKTS to use it'));
     else if(manual)ctx.status.set(tr('DKTS 插件已是最新版本 v','DKTS plugin is up to date: v')+manifest.version);
     return;
    }
    ctx.status.set(tr('DKTS 插件有新版本 v','DKTS plugin update available: v')+available.version);
    if(manual||pluginUpdatePrefs.get('dismissed')!==available.version)await promptPluginUpdate(available);
   }catch(error){if(manual)ctx.status.set(tr('检查插件更新失败：','Plugin update check failed: ')+String(error.message||error));}
   finally{pluginUpdateBusy=false;}
  }
  async function promptPluginUpdate(info){
   const result=await ctx.ui.dialogs.show({title:tr('发现 DKTS 插件更新','DKTS plugin update'),tone:'info',
    message:'v'+manifest.version+' → v'+info.version,
    detail:tr('安装后重启 DKTS 生效，可在插件管理中恢复内置版本。测量进行中不会安装。',
     'Restart DKTS after installing; the built-in version can be restored in the plugin manager. Updates never install during a measurement.')+
     (info.commit?'\n'+tr('来源提交 ','Source commit ')+String(info.commit).slice(0,7):''),
    defaultAction:'later',cancelAction:'later',
    actions:[{id:'later',label:tr('稍后','Later'),kind:'secondary'},{id:'install',label:tr('安装更新','Install update'),kind:'primary',autofocus:true}]});
   if(result!=='install'){pluginUpdatePrefs.set({dismissed:info.version});return;}
   try{await installPluginUpdate(info);}
   catch(error){
    // A newer or the same version is already installed and only waits for a restart.
    if(notNewerThanInstalled(error)){
     ws.pluginUpdate=null;
     const waiting=(String(error?.message||'').match(/≤\s*([\w.-]+)/)||[])[1]||info.version;
     pluginUpdatePrefs.set({dismissed:info.version,pending:newerVersion(waiting,manifest.version)?waiting:''});
     ctx.status.set(tr('DKTS 插件 v','DKTS plugin v')+waiting+tr(' 已安装，重启 DKTS 后生效',' is installed; restart DKTS to use it'));
     await ctx.ui.dialogs.alert({title:tr('需要重启 DKTS','Restart DKTS'),message:'v'+waiting+tr(' 已经安装好，重启 DKTS 后启用，不需要再更新。',' is already installed; restart DKTS to start it. No further update is needed.')});
     return;
    }
    ctx.status.set(tr('插件更新失败：','Plugin update failed: ')+String(error.message||error));
    await ctx.ui.dialogs.alert({title:tr('插件更新失败','Plugin update failed'),message:String(error.message||error)});}
  }
  function assertPluginInstallAllowed(){
   if(!instrumentIdle()||measurementRuntime.status().shutdownUnknown)
    throw Error(tr('测量进行中或关断未确认，结束后再安装插件更新','Finish the measurement before installing the update'));
   const install=pluginInstaller();
   if(typeof install!=='function')throw Error(tr('当前宿主不支持安装插件','This host cannot install plugins'));
   return install;
  }
  // Both transports stage into the same host installer. A format-2 failure is
  // never retried as JSON; old hosts do not request the companion at all.
  async function verifiedPluginPackage(bytes,{sha256,id,version,apiVersion,packageFormat}){
   if(!/^[0-9a-f]{64}$/.test(String(sha256||'')))throw Error(tr('缺少插件包 SHA-256','Package SHA-256 is required'));
   if(await sha256Hex(bytes)!==sha256)throw Error(tr('插件包 SHA-256 校验失败','Package SHA-256 mismatch'));
   let pkg;
   if(packageFormat===2||(packageFormat===1&&typeof ctx.packages?.readPackage==='function')){
    if(typeof ctx.packages?.readPackage!=='function')throw Error(tr('宿主不再支持读取该插件包','Package reader is no longer available'));
    pkg=await ctx.packages.readPackage(bytes,{bytes:bytes.length,sha256,id,version,apiVersion,packageFormat});
    if(pkg?.schema!==1)throw Error(tr('插件包结构无效','Invalid plugin package structure'));
   }else{
    pkg=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
   }
   if(pkg?.manifest?.id!==manifest.id)throw Error(tr('只能安装 DKTS 插件 ','Only the DKTS plugin can be installed: ')+manifest.id);
   if((version&&pkg.manifest.version!==version)||(apiVersion&&pkg.manifest.apiVersion!==apiVersion))
    throw Error(tr('插件包与更新通道不一致','Package does not match the channel'));
   return pkg;
  }
  // Bound decoded bytes, not just Content-Length (which may be compressed).
  async function channelBytes(file,limit){
   const response=await fetch(PLUGIN_CHANNEL+file,{cache:'no-store',redirect:'error',credentials:'omit'});
   if(!response.ok)throw Error('HTTP '+response.status);
   const reader=response.body?.getReader?.();
   if(!reader)throw Error(tr('无法安全读取更新内容','Cannot safely read the update'));
   const bytes=new Uint8Array(limit);
   let size=0;
   try{
    for(;;){
     const {done,value}=await reader.read();
     if(done)return bytes.subarray(0,size);
     if(value.byteLength>limit-size){
      await reader.cancel().catch(()=>{});
      throw Error(tr('更新内容大小超过限制','Update size exceeds the limit'));
     }
     bytes.set(value,size);size+=value.byteLength;
    }
   }finally{reader.releaseLock();}
  }
  async function fetchChannelPackage(info){
   ctx.status.set(tr('正在下载 DKTS 插件 v','Downloading DKTS plugin v')+info.version);
   const bytes=await channelBytes(encodeURIComponent(info.file),info.bytes);
   if(bytes.length!==info.bytes)throw Error(tr('插件包大小与更新通道不一致','Package size does not match the channel'));
   return verifiedPluginPackage(bytes,info);
  }
  async function readChannelInfo(){
   const body=await channelBytes('latest.json?t='+Date.now(),16384);
   const info=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(body));
   const semver=value=>typeof value==='string'&&/^(?:0|[1-9]\d{0,7})(?:\.(?:0|[1-9]\d{0,7})){2}$/.test(value);
   const valid=row=>typeof row?.file==='string'&&/^[\w-][\w.-]{0,127}\.dkplugin$/.test(row.file)&&
    Number.isSafeInteger(row.bytes)&&row.bytes>0&&row.bytes<=10*1024*1024&&
    typeof row.sha256==='string'&&/^[0-9a-f]{64}$/.test(row.sha256);
   const invalid=()=>Error(tr('更新通道信息无效','Invalid update channel data'));
   if(info?.schema!=='dkts-plugin-channel-v1'||info.id!==manifest.id||!semver(info.version)||!valid(info)||
      (info.packageFormat!==undefined&&info.packageFormat!==1)||(info.apiVersion!==undefined&&!semver(info.apiVersion)))throw invalid();
   const {id,version,apiVersion,commit}=info;
   const capable=typeof ctx.packages?.readPackage==='function';
   if(capable&&!apiVersion)throw invalid();
   const paired=info.format2!==undefined&&capable;
   const row=paired?info.format2:info;
   if(paired&&(!valid(row)||row.packageFormat!==2||row.id!==id||row.version!==version||!apiVersion||row.apiVersion!==apiVersion||
      row.file.toLowerCase()===info.file.toLowerCase()||row.sha256===info.sha256))throw invalid();
   return Object.freeze({id,version,apiVersion,commit:typeof commit==='string'?commit.slice(0,40):'',
    file:row.file,bytes:row.bytes,sha256:row.sha256,packageFormat:paired?2:1});
  }
  // MCP / AI entry (R-20261201-002): same checks as the in-app channel, no dialog.
  async function installPluginForAutomation({packageText,sha256,channel,allowDowngrade},source){
   assertPluginInstallAllowed();
   let pkg;
   if(channel===true)pkg=await fetchChannelPackage(await readChannelInfo());
   else if(typeof packageText==='string'&&packageText.length)pkg=await verifiedPluginPackage(new TextEncoder().encode(packageText),{sha256});
   else throw Error(tr('需要 packageText 与 sha256，或 channel=true','Pass packageText with sha256, or channel=true'));
   const version=String(pkg.manifest.version||'');
   if(allowDowngrade!==true&&!newerVersion(version,manifest.version))
    throw Error(tr('插件版本 v','Plugin v')+version+tr(' 不高于当前 v',' is not newer than v')+manifest.version);
   const result=await assertPluginInstallAllowed()(pkg,{enable:true});
   ws.pluginUpdate=null;rememberInstalled(version);
   ctx.status.set(tr('DKTS 插件 v','DKTS plugin v')+version+tr(' 已由 ',' installed by ')+(source||'automation')+tr(' 安装，重启后生效','; restart to use it'));
   return {ok:true,id:manifest.id,previousVersion:manifest.version,installedVersion:version,
    requiresRestart:result?.requiresRestart!==false,installationKind:result?.installationKind||null};
  }
  async function installPluginUpdate(info){
   assertPluginInstallAllowed();
   const pkg=await fetchChannelPackage(info);
   // The measurement, shutdown status or host installer may have changed
   // during download/verification. Recheck at handoff; this is not a host lease.
   await assertPluginInstallAllowed()(pkg,{enable:true});
   ws.pluginUpdate=null;rememberInstalled(info.version);
   ctx.status.set(tr('DKTS 插件 v','DKTS plugin v')+info.version+tr(' 已安装，重启 DKTS 后生效',' installed; restart DKTS to use it'));
   await ctx.ui.dialogs.alert({title:tr('插件更新已安装','Plugin update installed'),
    message:tr('请重启 DKTS，v','Restart DKTS to start v')+info.version+tr(' 将在重启后启用。',' after restart.')});
  }
  Object.assign(app,{pluginInstaller});
 }
 window.DKDSPluginModules.define('com.dkts.keithley-4200','updatePanel',Object.freeze({attach}),{replace:true});
})();

(()=>{
 'use strict';
 // Plugin update check, verification and installation.
 // Part of the 4200A workbench: see panel-context.js for "late", "app" and "ws".
 function attach({ctx,app,late,ws}){
  const {tr,instrumentIdle}=late;
  const {measurementRuntime}=app;
  Object.assign(app,{checkPluginUpdate,installPluginForAutomation});
  const PLUGIN_CHANNEL='https://davidkane0526.github.io/DK-Test-Studio/plugin/';
  const pluginUpdatePrefs=ctx.ui.settings.define('plugin-update',{defaults:{dismissed:''}});
  const pluginInstaller=()=>window.DKDSPlugins?.external?.installPackage;
  let pluginUpdateBusy=false;
  const versionParts=v=>String(v||'0').split(/[.+-]/).slice(0,3).map(x=>Number.parseInt(x,10)||0);
  const newerVersion=(a,b)=>{const x=versionParts(a),y=versionParts(b);for(let i=0;i<3;i++)if(x[i]!==y[i])return x[i]>y[i];return false;};
  async function checkPluginUpdate({manual=false}={}){
   if(pluginUpdateBusy)return;
   pluginUpdateBusy=true;
   try{
    if(manual)ctx.status.set(tr('正在检查 DKTS 插件更新…','Checking for DKTS plugin updates…'));
    const info=await readChannelInfo();
    const available=newerVersion(info.version,manifest.version)?info:null;
    ws.pluginUpdate=available;
    if(!available){if(manual)ctx.status.set(tr('DKTS 插件已是最新版本 v','DKTS plugin is up to date: v')+manifest.version);return;}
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
   catch(error){ctx.status.set(tr('插件更新失败：','Plugin update failed: ')+String(error.message||error));
    await ctx.ui.dialogs.alert({title:tr('插件更新失败','Plugin update failed'),message:String(error.message||error)});}
  }
  // Fallback for WebViews without crypto.subtle (insecure origin).
  function sha256Bytes(bytes){
   const K=[],H=[];let n=2;
   for(let found=0;found<64;n++){let prime=true;for(let d=2;d*d<=n;d++)if(n%d===0){prime=false;break;}
    if(prime){if(found<8)H[found]=(Math.pow(n,1/2)%1)*2**32|0;K[found++]=(Math.pow(n,1/3)%1)*2**32|0;}}
   const len=bytes.length,total=((len+9+63)>>6)<<6,m=new Uint8Array(total);m.set(bytes);m[len]=0x80;
   const view=new DataView(m.buffer);view.setUint32(total-8,Math.floor(len/2**29));view.setUint32(total-4,(len<<3)>>>0);
   const w=new Int32Array(64),r=(x,k)=>(x>>>k)|(x<<(32-k));
   for(let o=0;o<total;o+=64){
    for(let i=0;i<16;i++)w[i]=view.getInt32(o+i*4);
    for(let i=16;i<64;i++)w[i]=(r(w[i-2],17)^r(w[i-2],19)^(w[i-2]>>>10))+w[i-7]+(r(w[i-15],7)^r(w[i-15],18)^(w[i-15]>>>3))+w[i-16]|0;
    let [a,b,c,d,e,f,g,h]=H;
    for(let i=0;i<64;i++){
     const t1=h+(r(e,6)^r(e,11)^r(e,25))+((e&f)^(~e&g))+K[i]+w[i]|0,t2=(r(a,2)^r(a,13)^r(a,22))+((a&b)^(a&c)^(b&c))|0;
     h=g;g=f;f=e;e=d+t1|0;d=c;c=b;b=a;a=t1+t2|0;
    }
    [a,b,c,d,e,f,g,h].forEach((v,i)=>{H[i]=H[i]+v|0;});
   }
   const out=new Uint8Array(32),dv=new DataView(out.buffer);H.forEach((v,i)=>dv.setUint32(i*4,v>>>0));return out;
  }
  function assertPluginInstallAllowed(){
   if(!instrumentIdle()||measurementRuntime.status().shutdownUnknown)
    throw Error(tr('测量进行中或关断未确认，结束后再安装插件更新','Finish the measurement before installing the update'));
   const install=pluginInstaller();
   if(typeof install!=='function')throw Error(tr('当前宿主不支持安装插件','This host cannot install plugins'));
   return install;
  }
  async function verifiedPluginPackage(bytes,{sha256,version}){
   if(!/^[0-9a-f]{64}$/.test(String(sha256||'')))throw Error(tr('缺少插件包 SHA-256','Package SHA-256 is required'));
   const digest=globalThis.crypto?.subtle?new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',bytes)):sha256Bytes(bytes);
   if(Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')!==sha256)throw Error(tr('插件包 SHA-256 校验失败','Package SHA-256 mismatch'));
   const pkg=JSON.parse(new TextDecoder().decode(bytes));
   if(pkg?.manifest?.id!==manifest.id)throw Error(tr('只能安装 DKTS 插件 ','Only the DKTS plugin can be installed: ')+manifest.id);
   if(version&&pkg.manifest.version!==version)throw Error(tr('插件包与更新通道不一致','Package does not match the channel'));
   return pkg;
  }
  async function fetchChannelPackage(info){
   ctx.status.set(tr('正在下载 DKTS 插件 v','Downloading DKTS plugin v')+info.version);
   const response=await fetch(PLUGIN_CHANNEL+encodeURIComponent(info.file),{cache:'no-store'});
   if(!response.ok)throw Error('HTTP '+response.status);
   const bytes=new Uint8Array(await response.arrayBuffer());
   if(bytes.length!==Number(info.bytes))throw Error(tr('插件包大小与更新通道不一致','Package size does not match the channel'));
   return verifiedPluginPackage(bytes,info);
  }
  async function readChannelInfo(){
   const response=await fetch(PLUGIN_CHANNEL+'latest.json?t='+Date.now(),{cache:'no-store'});
   if(!response.ok)throw Error('HTTP '+response.status);
   const info=await response.json();
   if(info?.schema!=='dkts-plugin-channel-v1'||info.id!==manifest.id||!/^[\w.-]+\.dkplugin$/.test(String(info.file||''))||!/^[0-9a-f]{64}$/.test(String(info.sha256||'')))
    throw Error(tr('更新通道信息无效','Invalid update channel data'));
   return info;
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
   ws.pluginUpdate=null;pluginUpdatePrefs.set({dismissed:''});
   ctx.status.set(tr('DKTS 插件 v','DKTS plugin v')+version+tr(' 已由 ',' installed by ')+(source||'automation')+tr(' 安装，重启后生效','; restart to use it'));
   return {ok:true,id:manifest.id,previousVersion:manifest.version,installedVersion:version,
    requiresRestart:result?.requiresRestart!==false,installationKind:result?.installationKind||null};
  }
  async function installPluginUpdate(info){
   const install=assertPluginInstallAllowed();
   const pkg=await fetchChannelPackage(info);
   await install(pkg,{enable:true});
   ws.pluginUpdate=null;pluginUpdatePrefs.set({dismissed:''});
   ctx.status.set(tr('DKTS 插件 v','DKTS plugin v')+info.version+tr(' 已安装，重启 DKTS 后生效',' installed; restart DKTS to use it'));
   await ctx.ui.dialogs.alert({title:tr('插件更新已安装','Plugin update installed'),
    message:tr('请重启 DKTS，v','Restart DKTS to start v')+info.version+tr(' 将在重启后启用。',' after restart.')});
  }
  Object.assign(app,{pluginInstaller});
 }
 window.DKDSPluginModules.define('com.dkts.keithley-4200','updatePanel',Object.freeze({attach}),{replace:true});
})();

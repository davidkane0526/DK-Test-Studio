(()=>{
 'use strict';
 // Plugin update check, verification and installation.
 // Part of the 4200A workbench: see panel-context.js for "late", "app" and "ws".
 function attach({ctx,app,late,ws}){
  const {tr,instrumentIdle}=late;
  const {measurementRuntime,manifest}=app;
  Object.assign(app,{checkPluginUpdate,installPluginForAutomation});
  const {newerVersion,sha256Hex}=ctx.packages;
  const semver=value=>typeof value==='string'&&/^(?:0|[1-9]\d{0,7})(?:\.(?:0|[1-9]\d{0,7})){2}$/.test(value);
  const PLUGIN_CHANNEL='https://davidkane0526.github.io/DK-Test-Studio/plugin-2/';
  const pluginUpdatePrefs=ctx.ui.settings.define('plugin-update',{defaults:{dismissed:'',pending:''}});
  // Retire the restart marker only after Core activated this exact override.
  // Otherwise restoring the bundled plugin would leave it unable to reinstall.
  ctx.events?.on?.('plugin:activated',event=>{
   if(event?.id===manifest.id&&event.manifest?.id===manifest.id&&event.manifest.version===manifest.version&&
      pluginUpdatePrefs.get('pending')===manifest.version)pluginUpdatePrefs.set({pending:''});
  });
  const pluginInstaller=()=>ctx.packages.install;
  // Host support is a real capability, not the branded app version number.
  // A host with a signed recovery lane never retries an unsigned lane.
  let signedOfficialSeen=false;
  const officialHost=()=>{
   const native=ctx.packages.officialDktsUpdate;
   if(native)signedOfficialSeen=true;
   return native;
  };
  const official=()=>{
   const native=officialHost();
   if(!native&&signedOfficialSeen)throw Error(tr('已签名的官方更新暂不可用。','The signed official update route is temporarily unavailable.'));
   if(native&&(typeof native.check!=='function'||typeof native.install!=='function'))throw Error(tr('官方更新能力不完整。','The official update capability is incomplete.'));
   if(native&&(typeof ctx.project?.withRestoredIdentity!=='function'||app.recoveryCapabilities?.deferred!==true))
    throw Error(tr('当前主程序缺少安全恢复能力，请先更新 DKTS。','Update DKTS before using the signed recovery channel.'));
   return native;
  };
  let checking=null;
  // Only the signed native facade may advertise cooperative hot updates.
  // Staging is not activation; candidate registration is not native ACK.
  const hotStates=new Set(['staged','applying','deferred-active','deferred-unsupported','reconcile-required','applied','rollback']);
  const stagedStates=new Set(['staged','applying','deferred-active','deferred-unsupported']);
  // Say what holds the update back. The host names the refusal of the actual
  // attempt; an older host names none, so ask this workspace instead.
  const waitingFor={
   UNARCHIVED_RUN:()=>tr('有测量数据还没保存完，请等它保存','measurement data is still being saved'),
   AI_SESSION:()=>tr('AI 测量还有授权或未完成的任务，请先结束授权','an AI measurement grant or task is open; end it first'),
   EDITOR_TRANSACTION:()=>tr('端口扫描、流程设置或新建测试还没完成，请先完成或关闭','a port scan, routine setting or new test is still open'),
   INSTRUMENT_UI_BUSY:()=>tr('仪器操作或确认窗口还没结束','an instrument operation or confirmation is open'),
   RUNTIME_BUSY:()=>tr('仪器正在使用，请等测量结束','the instrument is in use'),
   DIRTY_DRAFT:()=>tr('有参数没填完或没生效，请先改好','a parameter is incomplete or not applied'),
   FOCUSED_EDIT:()=>tr('光标还在参数框里，请先点一下别处','a parameter field is being edited; click elsewhere'),
   RECOVERY_LOADING:()=>tr('工程恢复还没完成','project recovery is still loading'),
   'local-settings-visible':()=>tr('请先关闭 AI / MCP 设置窗口','close the AI / MCP settings window'),
   'local-settings-draft':()=>tr('AI / MCP 设置有未保存的修改','AI / MCP settings have unsaved changes'),
   'local-chat-visible':()=>tr('请先关闭 AI 对话窗口','close the AI chat window'),
   'local-chat-draft-or-private-turn':()=>tr('AI 对话里还有没发出的内容或附件','the AI chat has an unsent draft or attachment'),
   'local-ai-task-active':()=>tr('AI 正在回答，请等它结束','the AI is still replying'),
   'local-mcp-active':()=>tr('MCP 正在运行，请先停止','MCP is running; stop it first'),
   'local-tcp-session-or-draft':()=>tr('通信窗口有连接或未完成的输入','the communication window has a connection or draft'),
   'local-smb-task-or-draft':()=>tr('请先关闭网络文件窗口','close the network files window'),
   'native-resources-busy':()=>tr('请先关闭独立窗口，并停止局域网网页服务和跨电脑 MCP','close separate windows and stop the LAN web service and cross-computer MCP'),
   'external-catalog-unsupported':()=>tr('装有其他外部插件，需要重启 DKTS 才能启用','other external plugins are installed; restart DKTS to use it')
  };
  function waitingReason(state,reported){
   if(state!=='deferred-active'&&state!=='deferred-unsupported')return '';
   let own=null;try{own=app.hotUpdateBlocker?.();}catch{}
   const known=[reported,own].find(code=>typeof code==='string'&&Object.hasOwn(waitingFor,code));
   return known?tr('。原因：','. Reason: ')+waitingFor[known]():'';
  }
  function presentHot(version,state,reported){
   if(!semver(version)||!hotStates.has(state))return false;
   if(state==='applied'&&version!==manifest.version)return false; // never claim a staged/old renderer is active
   ws.pluginHotUpdate=Object.freeze({version,state});
   const label={
    staged:tr(' 已验证并暂存，等待热更新',' verified and staged for hot update'),
    applying:tr(' 正在热更新…',' applying hot update…'),
    'deferred-active':tr(' 已下载，尚未启用；点「检查更新」继续',' downloaded, not active yet; select Check Updates to continue'),
    'deferred-unsupported':tr(' 已下载，尚未启用；点「检查更新」继续',' downloaded, not active yet; select Check Updates to continue'),
    'reconcile-required':tr(' 热更新尚未确认，请保留当前工作',' hot update is not confirmed; keep the current workspace'),
    applied:tr(' 已热更新，无需重启',' applied without restart'),
    rollback:tr(' 热更新未生效，已恢复原版本',' not applied; previous version restored')
   }[state];
   ctx.status.set(tr('DKTS 插件 v','DKTS plugin v')+version+label+waitingReason(state,reported));
   return true;
  }
  const hotAuthority=info=>info?.hotUpdate===true&&semver(info.installedVersion)&&info.installedVersion===manifest.version;
  function nativeHotState(info){
   if(!hotAuthority(info)||info.hotState!=null&&!hotStates.has(info.hotState))return null;
   if(info.pendingVersion!=null&&info.pendingVersion!==''&&(!semver(info.pendingVersion)||!newerVersion(info.pendingVersion,manifest.version)))return null;
   const pending=info.pendingVersion||'';
   const state=hotStates.has(info.hotState)?info.hotState:pending?'staged':null;
   const stateVersion=info.hotStateVersion;
   if(stateVersion!=null&&!semver(stateVersion))return null;
   // Tauri reports the exact native transition version independently from
   // the latest catalog. A staged/terminal state must not be relabeled
   // because the channel advanced while the old update was pending.
   if(!state||stagedStates.has(state)&&!pending||
      (state==='applied'||state==='rollback')&&pending||
      pending&&stateVersion!=null&&stateVersion!==pending||
      state==='applied'&&stateVersion!=null&&stateVersion!==info.installedVersion)return null;
   const version=state==='applied'?info.installedVersion:pending||stateVersion||info.version;
   if(!semver(version)||state==='rollback'&&!newerVersion(version,manifest.version))return null;
   return {version,state,pending,reason:info.hotReason};
  }
  const hasNativeHotState=info=>info.hotState!=null||info.hotStateVersion!=null||!!info.pendingVersion;
  const deferredHot=hot=>hot?.state==='deferred-active'||hot?.state==='deferred-unsupported';
  const exactPendingRetry=(info,hot)=>deferredHot(hot)&&hot.pending===info.version&&
   hot.version===info.version&&/^[0-9a-f]{64}$/.test(info.sha256||'')&&
   (info.hotRetryAvailable==null||info.hotRetryAvailable===true)&&!info.deferredReason;
  // The channel may publish again while an update waits. A host that reports the
  // version of its own transition accepts a newer signed one in its place.
  const newerThanPending=(info,hot)=>deferredHot(hot)&&info.hotStateVersion===hot.pending&&newerVersion(info.version,hot.pending)&&
   /^[0-9a-f]{64}$/.test(info.sha256||'')&&(info.hotRetryAvailable==null||info.hotRetryAvailable===true)&&!info.deferredReason;
  function pendingRetryBlocked(info,hot){
   if(!deferredHot(hot)||hot.pending!==info.version||hot.version!==info.version||
      !/^[0-9a-f]{64}$/.test(info.sha256||'')){
    ctx.status.set(tr('已暂存的更新身份与当前通道不同，请保持现有工作区。','The staged update identity differs from the current channel. Keep the current workspace.'));
   }else if(info.hotRetryAvailable===false||info.hotRetryAvailable!=null&&info.hotRetryAvailable!==true||info.deferredReason){
    ctx.status.set(tr('插件已暂存；宿主尚未确认可继续热更新。请稍后重新检查，当前版本不变。','The plugin is staged, but the host has not confirmed retry availability. Check again later; the current version is unchanged.'));
   }
  }
  // This event is emitted by the native/Core signed transaction after its
  // actual state transition. Never infer success from plugin:activated.
  ctx.events?.on?.('plugin:official-hot-status',event=>{
   if(!officialHost()||!event||!semver(event.version)||!hotStates.has(event.state))return;
   // The event is a wake-up hint. Confirm the exact state against the
   // signed native facade before presenting a terminal claim, so a lost or
   // stale renderer event cannot manufacture an applied/rollback result.
   void Promise.resolve().then(async()=>{
    const native=official();if(!native)return;
    const hot=nativeHotState(await native.check());
    if(hot&&hot.version===event.version&&hot.state===event.state&&presentHot(hot.version,hot.state,hot.reason))ws.pluginUpdate=null;
   }).catch(()=>{});
  });
  function nativeInstallOutcome(info,result,{retry=false}={}){
   if(result?.cancelled)return {cancelled:true};
   if(result?.pendingVersion!==info.version)throw Error(tr('官方插件尚未安装。','The official plugin was not staged.'));
   if(result.requiresRestart===true){
    if(retry)throw Error(tr('暂存更新的热切换资格已变化，状态尚未确认。','The staged update lost hot-switch eligibility; its state is unconfirmed.'));
    return {legacy:true};
   }
   if(hotAuthority(info)&&result.ok===true&&result.version===info.version&&result.requiresRestart===false&&
      result.hotPending===true&&result.installationKind==='official-signed'){
    // Do not set the legacy restart marker or display a completion modal;
    // the native host applies only after this renderer callback has settled.
    ws.pluginUpdate=null;presentHot(info.version,'staged');return {hot:true};
   }
   throw Error(tr('官方插件更新状态尚未确认。','The official plugin update state is unconfirmed.'));
  }
  // R-20261208-021: DKDS compares an update with the version already installed and waiting for a
  // restart, not with the running one. Remember that version so the same package is not offered again.
  const pendingVersion=()=>{const value=String(pluginUpdatePrefs.get('pending')||'');return value&&newerVersion(value,manifest.version)?value:'';};
  const rememberInstalled=version=>pluginUpdatePrefs.set({dismissed:'',pending:String(version||'')});
  const notNewerThanInstalled=error=>/PLUGIN_VERSION_NOT_NEWER|必须高于当前有效版本/.test(String(error?.message||'')+' '+String(error?.code||'')+' '+String(error?.dkdsDialog?.detail||''));
  // A click during the automatic read joins that same read. Intent belongs only
  // to this mounted workbench and this check; it is not installation approval.
  function checkPluginUpdate({manual=false}={}){
   if(checking){
    if(manual===true)checking.manual=true;
    return checking.promise;
   }
   const request={manual:manual===true,promise:null};checking=request;
   request.promise=Promise.resolve().then(()=>checkOnce(request)).finally(()=>{
    if(checking===request)checking=null;
   });
   return request.promise;
  }
  async function checkOnce(request){
   try{
    if(request.manual)ctx.status.set(tr('正在检查 DKTS 插件更新…','Checking for DKTS plugin updates…'));
    const native=official();
    const info=native?await native.check():await readChannelInfo();
    const manual=request.manual;
    if(native&&info.hotUpdate===true&&(!hotAuthority(info)||info.hotState!=null&&!hotStates.has(info.hotState))){
     ws.pluginUpdate=null;delete ws.pluginHotUpdate;ctx.status.set(tr('官方热更新状态尚未确认。','The official hot update status is unconfirmed.'));return;
    }
    const staged=native?String(info.pendingVersion||''):pendingVersion();
    const pending=staged&&newerVersion(staged,manifest.version)?staged:'',baseline=pending||manifest.version;
    const available=newerVersion(info.version,baseline)?info:null;
    ws.pluginUpdate=available;
    const hot=native?nativeHotState(info):null;
    if(native&&info.hotUpdate===true&&hasNativeHotState(info)&&!hot){
     ws.pluginUpdate=null;delete ws.pluginHotUpdate;ctx.status.set(tr('官方热更新状态尚未确认。','The official hot update status is unconfirmed.'));return;
    }
    if(hot&&(hot.pending||hot.state==='reconcile-required'||hot.state==='applying')){
     // R-20261223-009: the user decides. An explicit check continues a waiting
     // update at once, whatever this workspace is doing; the host never applies
     // one by itself.
     ws.pluginUpdate=null;presentHot(hot.version,hot.state,hot.reason);
     if(manual&&deferredHot(hot)){
      if(exactPendingRetry(info,hot))await retryPendingHotUpdate(info,hot.state);
      else if(newerThanPending(info,hot))await promptPluginUpdate(info);
      else if(hot.state==='deferred-active')pendingRetryBlocked(info,hot);
     }
     return;
    }
    if(hot&&hot.state==='rollback'&&!manual){ws.pluginUpdate=null;presentHot(hot.version,hot.state);return;}
    if(!available){
     if(hot&&presentHot(hot.version,hot.state))return;
     if(pending&&hotAuthority(info)){presentHot(pending,'staged');return;}
     if(pending)ctx.status.set(tr('DKTS 插件 v','DKTS plugin v')+pending+tr(' 已安装，重启 DKTS 后生效',' is installed; restart DKTS to use it'));
     else if(manual)ctx.status.set(tr('DKTS 插件已是最新版本 v','DKTS plugin is up to date: v')+manifest.version);
     return;
    }
    ctx.status.set(tr('DKTS 插件有新版本 v','DKTS plugin update available: v')+available.version);
    // Tauri shows one exact locally parented native approval, only on an
    // explicit request. Normal startup merely reports that an update exists.
    if(manual||(!native&&pluginUpdatePrefs.get('dismissed')!==available.version))await promptPluginUpdate(available);
   }catch(error){if(request.manual)ctx.status.set(tr('检查插件更新失败：','Plugin update check failed: ')+String(error.message||error));}
  }
  // An explicit Check Updates on the same signed pending identity is a
  // retry, not a new install prompt. Native still owns admission and the
  // existing approval; never auto-retry or infer that staging applied.
  async function retryPendingHotUpdate(info,state){
   try{
    // The host asked before it first staged this version and does not ask again.
    if(!instrumentIdle()&&await ctx.ui.dialogs.show({title:tr('正在测量','Measurement in progress'),tone:'warning',
     message:tr('现在更新到 v','Update now to v')+info.version+tr('？','?'),
     detail:tr('正在运行的测量会先安全停止。','The running measurement is stopped safely first.'),
     defaultAction:'later',cancelAction:'later',
     actions:[{id:'later',label:tr('稍后','Later'),kind:'secondary'},{id:'update',label:tr('停止并更新','Stop and update'),kind:'primary'}]})!=='update')return;
    const native=official();if(!native)throw Error(tr('官方更新暂不可用。','The official update route is temporarily unavailable.'));
    ctx.status.set(tr('正在请求继续热更新 v','Requesting hot update retry for v')+info.version);
    const result=await native.install({version:info.version,sha256:info.sha256});
    const outcome=nativeInstallOutcome(info,result,{retry:true});
    if(outcome.cancelled)presentHot(info.version,state);
   }catch(error){
    // No restart dialog, new legacy marker or repeated attempt on error.
    ctx.status.set(tr('热更新重试尚未确认：','Hot update retry is unconfirmed: ')+String(error.message||error));
   }
  }
  async function promptPluginUpdate(info){
   if(!official()){
    const result=await ctx.ui.dialogs.show({title:tr('发现 DKTS 插件更新','DKTS plugin update'),tone:'info',
    message:'v'+manifest.version+' → v'+info.version,
    detail:tr('安装后重启 DKTS 生效，可在插件管理中恢复内置版本。安装不影响正在进行的测量。',
     'Restart DKTS after installing; the built-in version can be restored in the plugin manager. Installing does not affect a running measurement.')+
     (info.commit?'\n'+tr('来源提交 ','Source commit ')+String(info.commit).slice(0,7):''),
    defaultAction:'later',cancelAction:'later',
    actions:[{id:'later',label:tr('稍后','Later'),kind:'secondary'},{id:'install',label:tr('安装更新','Install update'),kind:'primary',autofocus:true}]});
    if(result!=='install'){pluginUpdatePrefs.set({dismissed:info.version});return;}
   }
   try{await installPluginUpdate(info);}
   catch(error){
    // A signed hot transaction may be pending or reconciling. Never turn
    // an install race into a restart alert or a fake completion.
    if(info.hotUpdate===true&&signedOfficialSeen){
     if(notNewerThanInstalled(error)){
      try{const hot=nativeHotState(await official().check());if(hot&&presentHot(hot.version,hot.state))return;}catch{}
     }
     ctx.status.set(tr('插件更新状态尚未确认：','Plugin update is unconfirmed: ')+String(error.message||error));
     return;
    }
    // Legacy host: a newer or same version may wait for restart.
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
  function assertInstrumentIdle(){
   if(!instrumentIdle()||measurementRuntime.status().shutdownUnknown)
    throw Error(tr('测量进行中或关断未确认，结束后再安装插件更新','Finish the measurement before installing the update'));
  }
  function assertPluginInstallAllowed(){
   assertInstrumentIdle();
   return hostInstaller();
  }
  function hostInstaller(){
   const install=pluginInstaller();
   if(typeof install!=='function')throw Error(tr('当前宿主不支持安装插件','This host cannot install plugins'));
   return install;
  }
  // The desktop and Android bridges decode the same pinned ZIP.
  async function verifiedPluginPackage(bytes,{sha256,id,version,apiVersion}){
   if(!/^[0-9a-f]{64}$/.test(String(sha256||'')))throw Error(tr('缺少插件包 SHA-256','Package SHA-256 is required'));
   if(await sha256Hex(bytes)!==sha256)throw Error(tr('插件包 SHA-256 校验失败','Package SHA-256 mismatch'));
   if(typeof ctx.packages.readPackage!=='function')throw Error(tr('宿主不支持 ZIP 插件，请更新主程序','Update the app to install ZIP plugins'));
   const pkg=await ctx.packages.readPackage(bytes,{bytes:bytes.length,sha256,id,version,apiVersion,packageFormat:2});
   if(pkg?.schema!==1)throw Error(tr('插件包结构无效','Invalid plugin package structure'));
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
  const canReadRecoveryChannel=()=>semver(manifest.version)&&(manifest.version==='0.8.259'||newerVersion(manifest.version,'0.8.259'))&&typeof ctx.project?.withRestoredIdentity==='function'&&app.recoveryCapabilities?.deferred===true;
  async function readChannelInfo(){
   const recoveryLane=canReadRecoveryChannel();
   const body=await channelBytes((recoveryLane?'latest-recovery.json':'latest.json')+'?t='+Date.now(),16384);
   const info=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(body));
   const valid=row=>typeof row?.file==='string'&&/^[\w-][\w.-]{0,127}\.dkplugin$/.test(row.file)&&
    Number.isSafeInteger(row.bytes)&&row.bytes>0&&row.bytes<=10*1024*1024&&
    typeof row.sha256==='string'&&/^[0-9a-f]{64}$/.test(row.sha256);
   const invalid=()=>Error(tr('更新通道信息无效','Invalid update channel data'));
   if(info?.schema!=='dkts-plugin-channel-v1'||info.id!==manifest.id||!semver(info.version)||!semver(info.apiVersion)||
      info.packageFormat!==2||!valid(info))throw invalid();
   if(recoveryLane&&(info.minimumCoreVersion!=='3.72.87'||info.apiVersion!=='1.19.0'||(info.version!=='0.8.259'&&!newerVersion(info.version,'0.8.259'))||typeof info.commit!=='string'||!/^[a-f0-9]{40}$/.test(info.commit)||info.file!=='DKTS-4200A-native-v'+info.version+'.dkplugin'||info.url!==PLUGIN_CHANNEL+info.file))throw invalid();
   const {id,version,apiVersion,commit,file,bytes,sha256}=info;
   return Object.freeze({id,version,apiVersion,commit:typeof commit==='string'?commit.slice(0,40):'',file,bytes,sha256,packageFormat:2});
  }
  // JSON-RPC transports ZIP bytes as base64, never as a text plugin.
  async function installPluginForAutomation({packageBase64,version:target,apiVersion=manifest.apiVersion,sha256,channel,allowDowngrade},source){
   assertInstrumentIdle();
   const native=official();
   if(native){
    if(channel!==true)throw Error(tr('只能安装已签名的官方插件。','Only signed official plugin updates can be installed.'));
    const info=await native.check();
    if(info.hotUpdate===true&&(!hotAuthority(info)||hasNativeHotState(info)&&!nativeHotState(info)))throw Error(tr('官方热更新状态尚未确认。','The official hot update status is unconfirmed.'));
    const hot=nativeHotState(info);
    if(hot&&(hot.state==='reconcile-required'||hot.pending&&!exactPendingRetry(info,hot)&&!newerThanPending(info,hot))){
     presentHot(hot.version,hot.state,hot.reason);
     if(hot.state==='deferred-active')pendingRetryBlocked(info,hot);
     return {ok:hot.state!=='reconcile-required',id:manifest.id,previousVersion:manifest.version,
      pendingVersion:hot.pending||null,requiresRestart:false,hotPending:!!hot.pending,applied:false,hotState:hot.state,...(hot.reason?{hotReason:hot.reason}:{}),installationKind:'official-signed'};
    }
    assertInstrumentIdle();
    const result=await native.install({version:info.version,sha256:info.sha256});
    const outcome=nativeInstallOutcome(info,result,{retry:exactPendingRetry(info,hot)});
    if(outcome.cancelled)return {ok:false,cancelled:true};
    if(outcome.hot)return {ok:true,id:manifest.id,previousVersion:manifest.version,pendingVersion:info.version,requiresRestart:false,hotPending:true,applied:false,installationKind:'official-signed'};
    ws.pluginUpdate=null;rememberInstalled(info.version);
    return {ok:true,id:manifest.id,previousVersion:manifest.version,installedVersion:info.version,requiresRestart:true,installationKind:'override'};
   }
   assertPluginInstallAllowed();
   let pkg;
   if(channel===true)pkg=await fetchChannelPackage(await readChannelInfo());
   else if(typeof packageBase64==='string'&&packageBase64&&target){
    const bytes=Uint8Array.from(atob(packageBase64),c=>c.charCodeAt(0));
    pkg=await verifiedPluginPackage(bytes,{id:manifest.id,version:target,apiVersion,sha256});
   }else throw Error(tr('需要 ZIP 的 packageBase64、version 与 sha256，或 channel=true','Pass ZIP packageBase64, version and sha256, or channel=true'));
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
   const native=official();
   if(native){
    ctx.status.set(tr('正在验证官方 DKTS 插件 v','Verifying the official DKTS plugin v')+info.version);
    const result=await native.install({version:info.version,sha256:info.sha256});
    const outcome=nativeInstallOutcome(info,result);
    if(outcome.cancelled||outcome.hot)return;
   }else{
    // This only stores the package; the running version stays until a restart.
    hostInstaller();
    const pkg=await fetchChannelPackage(info);
    await hostInstaller()(pkg,{enable:true});
   }
   ws.pluginUpdate=null;rememberInstalled(info.version);
   ctx.status.set(tr('DKTS 插件 v','DKTS plugin v')+info.version+tr(' 已安装，重启 DKTS 后生效',' installed; restart DKTS to use it'));
   await ctx.ui.dialogs.alert({title:tr('插件更新已安装','Plugin update installed'),
    message:tr('请重启 DKTS，v','Restart DKTS to start v')+info.version+tr(' 将在重启后启用。',' after restart.')});
  }
  Object.assign(app,{pluginInstaller});
 }
 window.DKDSPluginModules.define('com.dkts.keithley-4200','updatePanel',Object.freeze({attach}),{replace:true});
})();

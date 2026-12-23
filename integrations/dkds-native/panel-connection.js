(()=>{
 'use strict';
 // Connecting to the 4200A, port list, wiring and SMU integration.
 // Part of the 4200A workbench: see panel-context.js for "late", "app" and "ws".
 function attach({ctx,app,late,ws}){
  const {tr,t,popoverShouldSkip,popoverOpened,popoverClosed,shutdownWarning,fsproField,state,active,
   commitTransaction,smuIntegrationPresets,render,syncInstrumentButtons}=late;
  const {popoverWithBody,model,units,wiringPreferences,instrumentProtection,timeDrafts,connectionSettings,measurementRuntime,manifest}=app;
  Object.assign(app,{updateInstrument,connectSavedInstrument,hasSavedInstrument,disconnectInstrument,scanPorts,connectFromToolbar,openSmuIntegration,openInstrumentProtection,
   runStatusPresentation,stopOrReviewShutdown});
  const sameHost=(left,right)=>String(left||'').trim().toLowerCase()===String(right||'').trim().toLowerCase();
  async function updateInstrument({settings,session}={}){
   if(!instrumentIdle()||ws.runConfirmationPending)return;
   let scanError='';
   const connect=Boolean(settings||session),saved=connectionSettings.get();
   const endpoint=session?.settings||settings;
   ws.instrumentBusy=true;syncInstrumentButtons();
   try{
    ctx.status.set(connect?tr('正在连接 4200A 并读取实装端口…','Connecting to 4200A and scanning ports…'):
     tr('正在读取 4200A 实装端口…','Scanning installed 4200A ports…'));
    if(connect){
     const profile={...saved,...endpoint,
      expectedSerial:!saved.host||sameHost(saved.host,endpoint.host)?saved.expectedSerial:''};
     const {identity}=await measurementRuntime.connect(profile,session?.sessionId);
     if(identity)connectionSettings.set({
      host:profile.host,port:Number(profile.port),networkMode:profile.networkMode,
      interfaceName:profile.interfaceName,expectedSerial:identity.serial,autoReconnect:true});
     await measurementRuntime.inspectModules();
    }else await measurementRuntime.inspectModules({refresh:true});
    try{measurementRuntime.setTopologyProfile(JSON.parse(wiringPreferences.get('profile')||'null'));}catch{measurementRuntime.setTopologyProfile(null);}
   }catch(error){
    const reason=String(error.message||error);
    const detail=/Host capability unavailable: tcpOpen|网页服务未提供通用 TCP 网关|远程 TCP 请求失败，HTTP 405/.test(reason)?
     tr('当前网页没有仪器连接网关。请在 DKTS 客户端或已配对的局域网页面连接。',
      'This page has no instrument gateway. Connect in the DKTS app or on a paired LAN page.'):reason;
    scanError=detail;
    ctx.status.set((connect?tr('4200A 连接失败','4200A connection failed'):
     tr('端口扫描失败','Port scan failed'))+' · '+detail);
   }
   finally{ws.instrumentBusy=false;render();}
   return scanError;
  }
  function hasSavedInstrument(){
   const saved=connectionSettings.get();
   return Boolean(String(saved.host||'').trim()&&String(saved.expectedSerial||'').trim());
  }
  async function connectSavedInstrument(){
   if(!hasSavedInstrument())throw Error(tr('没有已保存且核验过的 4200A 连接。','No saved and verified 4200A connection.'));
   const saved=connectionSettings.get(),current=measurementRuntime.status();
   if(current.shutdownUnknown||current.run.running||current.saving||current.closing||ws.instrumentBusy)
    throw Error(tr('仪器正忙或关断未确认。','Instrument is busy or shutdown is unconfirmed.'));
   if(current.connection.phase==='connected'){
    if(current.connection.identity?.serial!==saved.expectedSerial)throw Error(tr('当前仪器不是已保存的 4200A，不会自动换设备。','Current instrument differs from the saved 4200A. It was not changed.'));
    if(current.connection.inventoryVerified||current.connection.inventory)return {alreadyConnected:true};
    const scanError=await updateInstrument();
    if(scanError)throw Error(scanError);
    return {alreadyConnected:true};
   }
   const problem=await updateInstrument({settings:saved});
   if(problem)throw Error(problem);
   const next=measurementRuntime.status().connection;
   if(next.phase!=='connected'||next.identity?.serial!==saved.expectedSerial)throw Error(tr('未能验证已保存的 4200A。','The saved 4200A identity could not be verified.'));
   return {alreadyConnected:false};
  }
  async function disconnectInstrument(){
   if(!instrumentIdle()){
    ctx.status.set(tr('请先等待核验完成或停止测量，再断开仪器。','Wait for verification or stop the test before disconnecting.'));
    return;
   }
   ws.instrumentBusy=true;syncInstrumentButtons();
   try{await measurementRuntime.disconnect();connectionSettings.set({autoReconnect:false});}
   catch(error){ctx.status.set(String(error.message||error));}
   finally{ws.instrumentBusy=false;render();}
  }
  async function configureWiring(connection){
   const protocol=ctx.modules.require('dkts-kxci'),ports=protocol.portCatalog(connection.inventory);
   const rpms=ports.filter(p=>p.hasRpm&&p.verified),smus=ports.filter(p=>p.family==='SMU'&&p.verified).map(p=>p.id);
   if(!rpms.length){await ctx.ui.dialogs.alert({title:tr('接线','Wiring'),message:tr('未检测到 RPM。','No RPM detected.')});return;}
   let prior=null;try{prior=JSON.parse(wiringPreferences.get('profile')||'null');}catch{}
   const valid=prior?.signature===protocol.topologySignature(connection.inventory,connection.identity.serial);
   const links=[];
   // R-20261207-006: choose each RPM channel's SMU from a list; an SMU already
   // taken by an earlier channel is left out, so no SMU can be chosen twice.
   for(const port of rpms){
    const taken=new Set(links.map(link=>link.smu).filter(smu=>smu!=='None'));
    const free=smus.filter(smu=>!taken.has(smu));
    const saved=valid?prior.links.find(link=>link.pmu===port.id)?.smu:'';
    const options=[...free.map(smu=>({value:smu,label:smu})),{value:'None',label:tr('未接 SMU','No SMU')}];
    const answer=await ctx.ui.dialogs.prompt({title:port.id+' · RPM',
     message:tr('请按实际接线或 KCon 选择与该 RPM 连接的 SMU。','Choose the SMU connected to this RPM, as wired or shown in KCon.'),
     input:{type:'select',label:tr('连接的 SMU','Connected SMU'),options,value:options.some(row=>row.value===saved)?saved:'None'},
     cancelLabel:t('取消'),confirmLabel:tr('下一步','Next')});
    if(answer==null)return;
    const smu=String(answer);
    if(![...free,'None'].includes(smu))throw Error(tr('请选择实际存在的 SMU 或「未接 SMU」。','Choose an installed SMU or No SMU.'));
    links.push({pmu:port.id,smu});
   }
   const ok=await ctx.ui.dialogs.confirm({title:tr('确认实际接线','Confirm physical wiring'),message:links.map(l=>l.pmu+' ↔ '+(l.smu==='None'?tr('未接 SMU','No SMU'):l.smu)).join('\n'),detail:tr('这里只保存接线记录，不改变硬件输出。','This saves wiring only; it does not change instrument outputs.'),confirmLabel:t('保存'),cancelLabel:t('取消')});
   if(!ok)return;
   const profile=measurementRuntime.confirmWiring(links);
   wiringPreferences.set({profile:JSON.stringify(profile)});
   ctx.status.set(tr('已保存 RPM 接线。','RPM wiring saved.'));
  }
  // The saved RPM ↔ SMU links for this instrument, or none when it was saved for another set of modules.
  function savedWiring(connection){
   const protocol=ctx.modules.require('dkts-kxci');
   let prior=null;try{prior=JSON.parse(wiringPreferences.get('profile')||'null');}catch{}
   return prior?.signature===protocol.topologySignature(connection.inventory,connection.identity?.serial)&&Array.isArray(prior.links)?prior.links:[];
  }
  // R-20261223-005: choices stay in a draft until 「确认接线」 saves all of them together. The draft outlives a
  // closed panel or a rescan, and is dropped when the installed modules change.
  function wiringDraft(connection,rpms,wiring){
   const signature=ctx.modules.require('dkts-kxci').topologySignature(connection.inventory,connection.identity?.serial);
   const saved=rpms.map(port=>({pmu:port.id,smu:wiring.find(link=>link.pmu===port.id)?.smu||'None'}));
   if(ws.rpmLinkDraft?.signature!==signature)ws.rpmLinkDraft=null;
   const same=links=>JSON.stringify(links)===JSON.stringify(saved);
   return {
    links:()=>ws.rpmLinkDraft?.links||saved,
    // Wiring never confirmed for these modules can be confirmed as it stands, all channels without an SMU included.
    pending:()=>!wiring.length||!same(ws.rpmLinkDraft?.links||saved),
    // One SMU sits behind one RPM: choosing it for this channel frees it on the other.
    choose(pmu,smu){
     const links=(ws.rpmLinkDraft?.links||saved).map(link=>({pmu:link.pmu,
      smu:link.pmu===pmu?smu:smu!=='None'&&link.smu===smu?'None':link.smu}));
     ws.rpmLinkDraft=same(links)?null:{signature,links};
    }};
  }
  function saveRpmLinks(links){
   if(!instrumentIdle()){
    ctx.status.set(tr('测试或仪器操作进行中，结束后再确认接线。','Finish the current test or instrument operation before confirming the wiring.'));
    return;
   }
   try{
    const profile=measurementRuntime.confirmWiring(links);
    wiringPreferences.set({profile:JSON.stringify(profile)});
    ws.rpmLinkDraft=null;
    ctx.status.set(tr('已保存 RPM 接线：','RPM wiring saved: ')+links.map(l=>l.pmu+' ↔ '+(l.smu==='None'?tr('未接','none'):l.smu)).join('，'));
   }catch(error){ctx.status.set(String(error.message||error));}
   renderPortScan(measurementRuntime.status().connection);
  }
  function instrumentRecords(inv){
   return [...(inv?.instrumentInfoRecords||[]),...(inv?.remoteModuleInfoRecords||[])].map(record=>[
    tr('槽位 ','Slot ')+record.slotNo,record.name,record.model,record.serialNo&&'S/N '+record.serialNo,
    record.hardwareVersion&&'HW '+record.hardwareVersion,record.firmwareVersion&&'FW '+record.firmwareVersion,
    record.calibrationDate&&tr('校准 ','Calibrated ')+record.calibrationDate,
    record.calibrationDueDate&&tr('到期 ','Due ')+record.calibrationDueDate
   ].filter(Boolean).join(' · '));
  }
  function renderPortScan(connection,error=''){
   const pop=ws.portScanPopover;
   if(!pop)return;
   const {body}=pop;
   body.replaceChildren();
   body.scrollTop=0;pop.element.scrollTop=0;
   const status=units.layout.create(body,{variant:'identity',tagName:'p'});
   status.setAttribute('role','status');
   if(ws.portScanPending){
    status.textContent=tr('正在读取 4200A 的槽位、模块和 PA／RPM…','Reading 4200A slots, modules and PA/RPM…');
    return;
   }
   const inv=connection.inventory,protocol=ctx.modules.require('dkts-kxci');
   const ports=protocol.portCatalog(inv);
   const verified=ports.filter(port=>port.verified).length;
   const failure=error||connection.diagnostic||connection.inventoryError;
   status.textContent=failure?tr('端口扫描未完成。','Port scan incomplete.'):
    tr('扫描完成，已核验 ','Scan complete. Verified ')+verified+' / '+ports.length+tr(' 个端口。',' ports.');
   const system=inv?.systemInfo;
   const identity=[connection.identity?.model,connection.identity?.serial&&'S/N '+connection.identity.serial,
    system?'Clarius '+system.clariusVersion:connection.identity?.version&&tr('固件 ','Firmware ')+connection.identity.version];
   if(identity.some(Boolean))units.note.create(body,{variant:'meta',text:identity.filter(Boolean).join(' · ')});
   if(failure){
    units.note.create(body,{variant:'warning',text:failure});
    units.note.create(body,{variant:'meta',
     text:tr('核验失败的模块暂不可用于选择实装档位。','Hardware ranges require verification.')});
   }
   const serial=connection.identity?.serial;
   if(app.localConsentHost&&serial){
    const enabled=app.savedStandingSerial()===serial;
    const row=units.layout.create(body,{variant:'row',geometry:{gap:'8px',flexWrap:'wrap'}});
    units.action.create(row,{id:'dkts-local-standing-measurement',variant:'secondary',direct:true,
     label:enabled?tr('结束 AI 长期授权','End ongoing AI consent'):tr('允许 AI 长期测量','Allow ongoing AI measurements'),
     title:tr('仅此 4200A；不限制次数和时长，可随时撤销。仍执行仪器预检。','For this 4200A only, without run or time limits. Per-run hardware checks still apply.'),
     enabled:enabled||(!failure&&instrumentIdle()&&!measurementRuntime.status().shutdownUnknown),
     onInvoke:({event})=>{try{
      if(app.setLocalStandingMeasurement(event,serial,!enabled))renderPortScan(measurementRuntime.status().connection);
     }catch(error){ctx.status.set(String(error.message||error));}}});
   }
   const terminalMap=model.visible(active());
   // R-20261210-014: each RPM channel picks its SMU right here.
   const rpms=ports.filter(port=>port.verified&&port.hasRpm),smus=ports.filter(port=>port.family==='SMU'&&port.verified).map(port=>port.id);
   const draft=wiringDraft(connection,rpms,savedWiring(connection)),linkFields=new Map();
   let confirmLinks=null;
   const syncLinks=()=>{
    for(const {pmu,smu} of draft.links()){
     const control=linkFields.get(pmu);
     if(control&&control.value!==smu)control.value=smu;
    }
    if(confirmLinks?.button)confirmLinks.button.disabled=!(draft.pending()&&instrumentIdle());
   };
   for(const port of ports){
    const slot=inv.slots.find(row=>row.slot===port.slot);
    const mapped=terminalMap.filter(term=>term.resource===port.id).map(term=>term.logical).join('/');
    const line=units.layout.create(body,{variant:'identity',className:'dkts-port-scan-row'});
    const name=units.layout.create(line,{variant:'identity',tagName:'strong'});
    name.textContent=port.id+(mapped?' · '+mapped:'');
    const extras=[tr('槽位 ','Slot ')+(slot.physicalSlotNo??slot.slot),port.model,
     slot.preamplifier?'PA':'',port.hasRpm?'RPM':'',
     port.verified?tr('已核验','Verified'):tr('待核验','Unverified'),slot.inventoryReason];
    units.note.create(line,{variant:'meta',text:extras.filter(Boolean).join(' · ')});
    if(rpms.includes(port)){
     line.classList.add('dkts-port-scan-rpm');
     const value=draft.links().find(link=>link.pmu===port.id).smu;
     const field=fsproField(line,{kind:'select',label:false,value,disabled:!instrumentIdle(),
      options:[...smus.map(smu=>({value:smu,label:tr('接 ','To ')+smu})),{value:'None',label:tr('未接 SMU','No SMU')}],
      attributes:{'aria-label':port.id+' RPM '+tr('连接的 SMU','connected SMU'),'data-dkts-rpm-link':port.id},
      onChange:event=>{draft.choose(port.id,String(event.target.value));syncLinks();}});
     if(field?.control)linkFields.set(port.id,field.control);
    }
   }
   if(rpms.length){
    const row=units.layout.create(body,{variant:'row-wrap',className:'dkts-port-scan-confirm'});
    confirmLinks=units.action.create(row,{id:'dkts-confirm-rpm-links',label:tr('确认接线','Confirm wiring'),
     title:tr('选完全部通道后一起保存。只保存接线记录，不改变硬件输出。','Save all channels together. This saves wiring only; it does not change instrument outputs.'),
     variant:'primary',direct:true,enabled:draft.pending()&&instrumentIdle(),onInvoke:()=>saveRpmLinks(draft.links())});
   }
   const records=instrumentRecords(inv);
   const trace=(connection.inventoryTrace||[]).map(item=>item.command+' → '+(item.error||item.response||'∅'));
   for(const [label,lines] of [
    [tr('模块、附件与校准','Modules, accessories and calibration'),records],
    [tr('KXCI 诊断','KXCI diagnostics'),[inv?.systemInfoError,...trace].filter(Boolean)]
   ]){
    if(!lines.length)continue;
    const details=units.layout.create(body,{variant:'identity',tagName:'details'});
    const summary=units.layout.create(details,{variant:'identity',tagName:'summary'});
    summary.textContent=label;
    const output=units.layout.create(details,{variant:'identity',tagName:'pre'});
    output.textContent=lines.join('\n');
   }
   const actions=units.layout.create(body,{variant:'row-wrap'});
   units.action.create(actions,{id:'dkts-rescan-ports',label:tr('重新扫描','Rescan'),
    variant:'quiet',direct:true,onInvoke:()=>void scanPorts()});
   pop.reposition();
  }
  // Older hosts invoke title-bar actions without the clicked button. Open such
  // popovers under the right end of the title bar, where those buttons are,
  // instead of the window's top-left corner.
  const fallbackPoint=anchor=>anchor?.isConnected?undefined:{x:globalThis.innerWidth||0,y:48};
  async function scanPorts(anchor){
   if(anchor&&popoverShouldSkip('port-scan',anchor,ws.portScanPopover))return;
   if(!ws.portScanPending&&measurementRuntime.status().connection.phase!=='connected'){
    ws.portScanPopover?.close();
    await connectFromToolbar();
    return;
   }
   if(!ws.portScanPending&&(!instrumentIdle()||ws.runConfirmationPending||ws.executionDialogOpen||ws.connectionDialogOpen))return;
   if(!ws.portScanPopover){
    const title=tr('4200A 端口扫描','4200A port scan');
    const pop=popoverWithBody(null,{variant:'picker',className:'dkts-port-scan-popover',
     title,anchor,point:fallbackPoint(anchor),placement:'bottom-start',offset:4,dismissOnOutside:true,
     onClose:()=>{popoverClosed('port-scan');if(ws.portScanPopover===pop)ws.portScanPopover=null;}},
     {display:'grid',alignContent:'start',gap:'8px',padding:'10px 12px',flex:'1 1 auto',minHeight:'0',overflow:'auto'},{fixedHeader:true});
    ws.portScanPopover=pop;popoverOpened('port-scan',anchor);
    pop.element.addEventListener('keydown',event=>{if(event.key==='Escape')pop.close();});
   }
   const alreadyScanning=ws.portScanPending;
   ws.portScanPending=true;
   renderPortScan(measurementRuntime.status().connection);
   if(alreadyScanning)return;
   let error;
   try{error=await updateInstrument();}
   finally{
    ws.portScanPending=false;
    renderPortScan(measurementRuntime.status().connection,error);
    syncInstrumentButtons();
   }
  }
  async function showInstrumentDetails(connection){
   const inv=connection.inventory,system=inv?.systemInfo;
   const detail=[system?('Clarius '+system.clariusVersion+' · '+system.softwareVersion):tr('系统版本未确认','System version unverified'),...instrumentRecords(inv)].join('\n');
   await ctx.ui.dialogs.alert({title:tr('模块与校准信息','Modules and calibration'),message:detail||tr('尚未识别模块','Modules not detected')});
  }
  async function connectFromToolbar(){
   if(!instrumentIdle()||ws.connectionDialogOpen)return;
   ws.connectionDialogOpen=true;
   const advanced={id:'advanced',label:tr('高级设置','Advanced settings'),kind:'secondary'};
   const cancel={id:'cancel',label:t('取消'),kind:'secondary'};
   try{
    const {connection}=measurementRuntime.status();
    if(connection.phase==='connected'){
     const route=connection.route;
     const title=tr('4200A 已识别','4200A identified');
     const modules=connection.inventory?.slots?.filter(slot=>slot.family!=='empty')||[];
     const detail=connection.inventoryError||(!connection.inventory?.physicalModelsVerified?
      tr('实装模块仍待核验。','Installed modules still require verification.'):
      tr('已识别 ','Identified ')+modules.length+tr(' 个实装模块。',' installed modules.'));
     const result=await ctx.ui.dialogs.show({
      title,message:[connection.identity.serial,route?.remoteAddress&&route.remoteAddress+':'+route.remotePort].filter(Boolean).join(' · '),
      detail,detailOpen:true,defaultAction:'cancel',cancelAction:'cancel',
      actions:[{...cancel,label:tr('关闭','Close')},{id:'modules',label:tr('模块与校准','Modules & calibration'),kind:'secondary'},{id:'wiring',label:tr('接线','Wiring'),kind:'secondary'},advanced,{id:'disconnect',label:tr('断开','Disconnect'),kind:'secondary'}]
     });
     if(result==='disconnect')await disconnectInstrument();
     else if(result==='advanced')connectionSettings.open();
     else if(result==='modules')await showInstrumentDetails(connection);
     else if(result==='wiring')await configureWiring(connection);
     return;
    }
    const session=await measurementRuntime.currentTcp();
    if(!instrumentIdle())return;
    if(session){
     if(session.owner&&session.owner!==manifest.id)throw Error(tr(
      '当前 TCP 会话由另一工作区管理，请先断开。','Disconnect the session owned by the other workspace first.'));
     await updateInstrument({session});
     return;
    }
    const saved=connectionSettings.get();
    const result=await ctx.ui.dialogs.show({
     title:tr('连接 4200A','Connect to 4200A'),
     message:tr('输入仪器地址。连接后会自动读取序列号与实装模块。',
      'Enter the instrument address. The serial number and installed modules are read automatically.'),
     input:{type:'text',label:t('仪器 IP / 主机名'),value:saved.host||''},
     defaultAction:'connect',cancelAction:'cancel',
     actions:[advanced,cancel,{id:'connect',label:t('连接'),kind:'primary'}]
    });
    if(result?.action==='advanced'){connectionSettings.open();return;}
    if(result?.action==='connect'){
     const host=String(result.value||'').trim();
     if(!host){
      ctx.status.set(tr('请输入 4200A 的 IP 地址或主机名。','Enter the 4200A IP address or hostname.'));
      return;
     }
     const current=await measurementRuntime.currentTcp();
     if(current){
      if(!sameHost(current.settings.host,host))throw Error(tr(
       '通信已连接其他地址，请先断开。','Communication connected to another address. Disconnect it first.'));
      await updateInstrument({session:current});
     }else await updateInstrument({settings:{...connectionSettings.get(),host}});
    }
   }catch(error){ctx.status.set(String(error.message||error));}
   finally{ws.connectionDialogOpen=false;}
  }
  const connectionLabel=()=>ws.instrumentBusy&&!ws.portScanPending?tr('处理中','Working'):
   measurementRuntime.status().connection.phase==='connected'?tr('已识别','Identified'):t('连接');
  const instrumentIdle=()=>{
   const {run,closing,saving,shutdownUnknown}=measurementRuntime.status();
   return !ws.instrumentBusy&&!run.running&&!closing&&!saving&&!shutdownUnknown;
  };
  const instrumentButtonEnabled=()=>ws.portScanPending||instrumentIdle();
  // R-20261211-018: SMU overvoltage limit (KXCI OV) and PMU connection compensation.
  // These belong to the instrument and cables, not to one test page, so they live in plugin settings.
  function openInstrumentProtection(anchor){
   if(!instrumentIdle())return;
   if(popoverShouldSkip('instrument-protection',anchor,ws.protectionPopover))return;
   ws.protectionPopover?.close?.();
   const title=tr('过压上限与 PMU 补偿','Overvoltage limit and PMU compensation');
   const pop=popoverWithBody(null,{variant:'picker',className:'dkts-instrument-protection-popover',title,role:'dialog',ariaLabel:title,anchor,point:fallbackPoint(anchor),placement:'bottom-start',
    dismissOnOutside:true,offset:4,onClose:()=>{popoverClosed('instrument-protection');if(ws.protectionPopover===pop)ws.protectionPopover=null;}},{padding:'10px 12px'});
   ws.protectionPopover=pop;popoverOpened('instrument-protection',anchor);
   // R-20261213-007: laid out like the SMU 积分档 popover (same width and padding): the SMU limits in Core's
   // two-column form grid, the compensation switches on one row, the PMU measurements on the next. No note text
   // in the panel; the empty box says "不设置", and the measure dialogs explain what to do.
   const form=units.layout.create(pop.body,{variant:'stack'});
   const connection=measurementRuntime.status().connection,slots=connection.inventory?.slots||[];
   const saved={...instrumentProtection.get('smuOv')};
   const smus=[...new Set([...slots.filter(x=>x.family==='SMU').map(x=>'SMU'+x.channel),...Object.keys(saved)])]
    .filter(name=>/^SMU[1-9]$/.test(name)).sort();
   if(!smus.length)smus.push('SMU1','SMU2','SMU3','SMU4');
   const limits=units.layout.create(form,{variant:'form-grid-2',className:'dkts-protection-limits'});
   const numeric=app.numberField;
   for(const name of smus){
    const spec={kind:'number',label:name+' '+tr('过压上限 (V)','OV limit (V)'),value:saved[name]??'',min:0,max:221,step:1,
     placeholder:tr('不设置','Not set'),onChange:event=>{
      const raw=String(event.target.value??'').trim(),value=Number(raw);
      if(raw&&!(Number.isFinite(value)&&value>=0&&value<=221)){event.target.value=saved[name]??'';ctx.status.set(tr('过压上限须在 0 至 221 V','OV limit must be 0 to 221 V'));return;}
      const next={...instrumentProtection.get('smuOv')};
      if(raw)next[name]=String(value);else delete next[name];
      instrumentProtection.set({smuOv:next});saved[name]=next[name];render();
     }};
    (numeric?.(limits,{...spec,padTitle:spec.label})||fsproField(limits,spec));
   }
   const checks=units.layout.create(form,{variant:'row-wrap',className:'dkts-protection-checks'});
   for(const [key,label] of [['shortComp',tr('启用短路补偿','Enable short compensation')],['offsetComp',tr('启用开路漏电补偿','Enable offset-current compensation')]])
    units.check.create(checks,{kind:'checkbox',label,checked:instrumentProtection.get(key)===true,
     onChange:event=>{instrumentProtection.set({[key]:event.target.checked===true});render();}});
   const cards=slots.filter(x=>x.family==='PMU'&&x.physicalIdentityVerified).map(x=>x.channel).sort((a,b)=>a-b);
   if(connection.phase==='connected'&&cards.length){
    const actions=units.layout.create(form,{variant:'row-wrap'});
    for(const card of cards)for(const [type,label,setup] of [
     [1,tr('测短路','Measure short'),tr('把两个通道的探针压在同一块焊盘（或直通结构）上。','Land both channel probes on one common pad or THRU structure.')],
     [3,tr('测开路漏电','Measure offset'),tr('抬起两个通道的探针，或取下器件。','Lift both channel probes or remove the device.')]])
     units.action.create(actions,{id:'dkts-pmu-comp-'+card+'-'+type,label:'PMU'+card+' '+label,variant:'quiet',direct:true,onInvoke:async()=>{
      pop.close();
      const ok=await ctx.ui.dialogs.confirm({title:'PMU'+card+' '+label,message:setup,
       detail:tr('仪器会测量并保存这张卡的补偿数据，测量时 PMU 会输出信号。勾选「启用」后，每次 PMU 初始化都会重新启用补偿。',
        'The instrument measures and stores compensation for this card; the PMU outputs signals while measuring. With the switch ticked, compensation is re-enabled after every PMU initialisation.'),
       confirmLabel:tr('开始测量','Measure'),cancelLabel:t('取消')});
      if(!ok)return;
      ws.instrumentBusy=true;syncInstrumentButtons();
      try{ctx.status.set(tr('正在测量 PMU 补偿…','Measuring PMU compensation…'));await measurementRuntime.measurePmuCompensation(card,type);
       ctx.status.set('PMU'+card+' '+tr('补偿已测量并保存在仪器中','compensation measured and stored on the instrument'));}
      catch(error){ctx.status.set(tr('PMU 补偿失败','PMU compensation failed')+' · '+String(error?.message||error));}
      finally{ws.instrumentBusy=false;render();}
     }});
   }
  }
  function openSmuIntegration(anchor){
   if(!instrumentIdle())return;
   if(popoverShouldSkip('smu-integration',anchor,ws.smuIntegrationPopover))return;
   ws.smuIntegrationPopover?.close?.();
   const title=tr('SMU 积分档','SMU integration'),s=state(),p=s.pages.find(row=>row.id===s.activeId);
   const pop=popoverWithBody(null,{variant:'picker',className:'dkts-smu-integration-popover',title,role:'dialog',ariaLabel:title,anchor,point:fallbackPoint(anchor),placement:'bottom-start',
    dismissOnOutside:true,offset:4,onClose:()=>{popoverClosed('smu-integration');if(ws.smuIntegrationPopover===pop)ws.smuIntegrationPopover=null;}},{padding:'10px 12px'});
   ws.smuIntegrationPopover=pop;popoverOpened('smu-integration',anchor);
   const form=units.layout.create(pop.body,{variant:'stack-compact'});
   const change=(apply,event,previous)=>{
    if(!instrumentIdle()){
     event.target.value=previous;
     return;
    }
    commitTransaction(()=>apply(event.target.value));
    pop.close();
   };
   const presets=smuIntegrationPresets();
   fsproField(form,{kind:'select',label:tr('工程默认','Project default'),value:s.smuIntegration,options:presets,
    onChange:event=>change(value=>model.editSmuIntegration(state(),value),event,s.smuIntegration)});
   if(p.kind==='time'&&p.timing.mode===model.SMU_TIMED_MODE){
    const value=p.timing.integrationS?'legacy':p.timing.integrationPreset;
    const options=[{value:'instrument',label:tr('自动（按段时长）','Auto (fits the segments)')},...presets];
    if(value==='legacy')options.push({value:'legacy',label:p.timing.integrationS+' s · '+tr('旧方案','Legacy plan')});
    fsproField(form,{kind:'select',label:tr('当前时间扫描','Current time sweep'),value,options,onChange:event=>{
     if(event.target.value==='legacy')return;
     change(preset=>{
      const settings={integrationPreset:preset,integrationS:''};
      const next=model.editTiming(model.select(state(),p.id),settings);
      const draft=timeDrafts.get(p.id);
      if(draft)Object.assign(draft.settings,settings);
      return next;
     },event,value);
    }});
   }
  }
  function runStatusPresentation({run,runInfo,saving,shutdownUnknown}=measurementRuntime.status()){
   const objectName=[runInfo?.projectName,runInfo?.name].filter(Boolean).join(' / ');
   const name=Array.from(runInfo?.name||'');
   const shortName=name.length>8?name.slice(0,7).join('')+'…':name.join('');
   const display=(label,{phase='',enabled=false,visible=true,shortLabel=label}={})=>({
    label:shortName?shortLabel+' · '+shortName:shortLabel,title:objectName?label+' · '+objectName:label,phase,enabled,visible
   });
   if(shutdownUnknown)return display(tr('关断未确认','Shutdown unconfirmed'),
    {phase:'unconfirmed',enabled:!run.running});
   if(saving||run.state==='stopping'&&run.shutdown==='commands-sent')return display(
    tr('关断指令已确认，正在保存数据','Shutdown commands acknowledged, saving data'),{phase:'saving',shortLabel:tr('保存数据中','Saving data')});
   if(run.state==='stopping'){
    if(run.stopPhase==='waiting-for-module')return display(tr('已请求停止；等待定时模块结束，仍可能输出','Stop requested; timed module still running and may be sourcing'),
     {phase:'stopping',shortLabel:tr('停止待定时结束','Stopping after timed module')});
    if(run.stopPhase==='reading-results')return display(tr('定时模块已结束；正在读取数据，关断指令尚未确认','Timed module ended; reading data, shutdown commands not yet acknowledged'),
     {phase:'stopping',shortLabel:tr('正在读取数据','Reading data')});
    if(run.stopPhase==='sending-shutdown')return display(tr('正在执行关断指令','Sending shutdown commands'),{phase:'stopping'});
    return display(tr('正在中止','Stopping'),{phase:'stopping'});
   }
   if(run.running)return display(runInfo?.kind==='routine'?tr('停止流程','Stop routine'):tr('停止测试','Stop test'),
    {phase:'running',enabled:true});
   if(run.state==='stopped')return display(run.shutdown==='not-started'?tr('已中止，未开始输出','Stopped before output'):
    run.timedModuleCompletedBeforeStop?
     tr('定时阶段完成后停止，仪器已确认关断指令','Stopped after the timed stage finished; instrument acknowledged shutdown commands'):
     tr('已中止，仪器已确认关断指令','Stopped, instrument acknowledged shutdown commands'),{phase:'stopped',shortLabel:tr('已停止','Stopped')});
   return display('',{visible:false});
  }
  async function stopOrReviewShutdown(){
   const {run,shutdownUnknown,runInfo}=measurementRuntime.status();
   if(run.state==='running'){try{measurementRuntime.stop();}finally{app.endStandingMeasurement?.();}return;}
   if(!shutdownUnknown||run.running)return;
   const result=await ctx.ui.dialogs.show({
    title:tr('确认仪器已关断','Confirm instrument shutdown'),tone:'warning',
    message:shutdownWarning(),
    detail:[runInfo?.serial,tr('确认全部活动通道的输出已关闭后，再解除软件锁定。',
     'Unlock only after checking that all active channels are off at the instrument.')].filter(Boolean).join('\n'),
    defaultAction:'cancel',cancelAction:'cancel',
    actions:[{id:'cancel',label:t('取消'),kind:'secondary',autofocus:true},
     {id:'verified',label:tr('已在仪器上确认关断','Shutdown verified at instrument'),kind:'danger'}]
   });
   if(result==='verified')measurementRuntime.acknowledgeShutdown(true);
  }
  Object.assign(app,{sameHost,connectionLabel,instrumentIdle,instrumentButtonEnabled});
 }
 window.DKDSPluginModules.define('com.dkts.keithley-4200','connectionPanel',Object.freeze({attach}),{replace:true});
})();

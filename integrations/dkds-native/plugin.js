(() => {
 'use strict';
 const manifest={"id":"com.dkts.keithley-4200","name":"DK Test Studio - Keithley 4200A","version":"0.8.292","apiVersion":"1.19.0","entry":"plugin.js","scripts":["hardware-capabilities.js","kxci-protocol.js","corun-wire.js","corun-task.js","identity-core.js","measurement-plan.js","kxci-measurement.js","model.js","plot-lod.js","measurement-data.js","bench-evidence.js","measurement-runtime.js","offline-parameters.js","offline-routine.js","paired-smu-time-policy.js","ai-workflow.js","workspace-recovery.js","acquisition-chunks.js","language-en.js","ui-shell.js","panel-context.js","panel-results.js","panel-edit.js","panel-connection.js","panel-run.js","panel-numeric-pad.js","panel-fields.js","panel-controls.js","panel-pulse.js","panel-preview.js","panel-waveform.js","panel-mixed-timeline.js","panel-plan-check.js","panel-dc.js","panel-time.js","panel-settings.js","plot-live.js","panel-plots.js","panel-history.js","panel-ordering.js","panel-navigation.js","panel-render.js","panel-editor.js","plugin-update.js","paired-test-context.js","paired-routine-bridge.js","paired-archive-recovery.js","plugin.js"],"enabled":true,"order":82,"description":"Native DKDS TOP workbench: FS-Pro scan editor, verified KXCI connection and guarded SMU execution; raw TI data is published to the DKDS Data Center.","pluginType":"workbench","requiresCore":["runtime","runtime.automation-data-protection","status","events","workspace","project","state","modules","io","data.model","data.sources","data.artifacts","ui.workspace","ui.dom","ui.interaction","ui.sortable","ui.sortable.row-surface","ui.unit-templates","ui.unit-templates.presentation","ui.scientific-plot","ui.scientific-plot.break-before","ui.table","ui.activities","ui.toolbar","ui.context-menus","ui.top-workspace","ui.pages","capabilities","execution.commands","ui.settings","ui.dialogs","ui.parts","ui.edit","recovery","packages","execution.tasks"],"capabilities":["ui.page","ui.top-workspace","ui.plugin-workspace","ui.scientific-plot","data.scoped-sources","project.slice"],"platformPresentation":{"desktop":{"mode":"shared"},"mobile":{"mode":"adaptive"}},"workspace":{"role":"top","activity":"dkts-keithley-4200","icon":"▦","title":"4200A 测试","defaultSuper":true},"window":{"activity":"dkts-keithley-4200","title":"DK Test Studio 4200A","width":1380,"height":860,"minWidth":820,"minHeight":560,"dependencies":["scientific-renderer"],"prewarm":false,"reuse":true,"persistence":"project","artifactHydration":"live"},"data":{"accepts":["science.transport.iv","data.table"],"assignment":"explicit"},"styles":["ui-shell.css","ui-page.css"],"pluginDependencies":[{"id":"builtin.connectivity-center"}],"tasks":[{"id":"project-plot-rows","entry":"plot-lod-task.js","imports":["model.js","plot-lod.js"]}]};
 DKDSPlugins.define(manifest,async ctx=>{
  const {app,late,ws}=ctx.modules.require('panelContext').create();
  const {syncGraphSettings,saveGraphSetting,refreshRawTables,refreshData,renderHistory,fitRunPlots,sameHost,updateInstrument,
   disconnectInstrument,closeTimeTimingTip,createFramePlot,frameCsv,copyFrameText,openAxisPicker,
   exportFrameImage,frameDataMenu,applyFrameLayout,updateEditorLayout,render,scanPorts,connectFromToolbar,
   connectionLabel,instrumentIdle,instrumentButtonEnabled,openSmuIntegration,openInstrumentProtection,
   runStatusPresentation,stopOrReviewShutdown,pluginInstaller,checkPluginUpdate,installPluginForAutomation}=late;
  const model=ctx.modules.require('model'),measurementData=ctx.modules.require('measurementData'),
   measurementRuntimeModule=ctx.modules.require('measurementRuntime'),units=ctx.ui.unitTemplates,
   uiShell=ctx.modules.require('uiShell'),aiModule=ctx.modules.require('aiWorkflow');
  if(typeof measurementData?.publishRaw!=='function')throw Error('KXCI Data Center publisher missing');
  const ACTIVITY='dkts-keithley-4200',PAGE='dktsKeithley4200Page';
  const stagedActivation=ctx.runtime?.hotUpdateStaged===true;
  // The language belongs to the framework; a choice made in an older 4200A moves there once.
  const language=ctx.ui.parts.language;
  const preferences=ctx.ui.settings.define('workspace-language',{defaults:{language:''}});
  if(!stagedActivation&&preferences.get('language')==='en'&&!language.chosen())language.set('en');
  if(!stagedActivation&&preferences.get('language'))preferences.set({language:''});
  ws.language=language.current();
  language.register(manifest.id,{...ctx.modules.require('languageEn'),...uiShell.table});
  const wiringPreferences=ctx.ui.settings.define('instrument-wiring',{defaults:{profile:''}});
  const instrumentProtection=ctx.ui.settings.define('instrument-protection',{defaults:{smuOv:{},shortComp:false,offsetComp:false}});
  const navigationPreferences=ctx.ui.settings.define('workspace-navigation',{defaults:{templatesCollapsed:false,templateGroups:{}}});
  ws.templatesCollapsed=navigationPreferences.get('templatesCollapsed')===true;
  const templateGroups={...navigationPreferences.get('templateGroups')};
  const userTemplates=ctx.ui.settings.define('test-templates',{defaults:{items:[]}});
  ws.routineSettings=null; let aiWorkflow=null;
  const tr=(zh,en)=>ws.language==='en'?en:zh;
  const t=key=>uiShell.translate(key,ws.language);
  const compactTests=Object.freeze({
   'pmu-smu-timeline':['脉冲时序','Pulse sequence']
  });
  // Tests of the two former kinds keep the names they were saved with, so that two of them stay apart in the list.
  const compactTestLabel=kind=>compactTests[kind?.id]?tr(...compactTests[kind.id]):t(kind?.label||'');
  const compactPageLabel=page=>{
   const kind=model.KINDS.find(row=>row.id===model.templateOf(page));
   // Never shorten a user-renamed test. Default titles have a compact visual label only.
   const display=model.isMixedTimelineTemplate(model.templateOf(page))?model.MIXED_TIMELINE_KIND:kind;
   return display&&compactTests[display.id]&&([display.label,t(display.label)].includes(page.name))?compactTestLabel(display):page.name;
  };
  const testIcons=Object.freeze({iv:'↗',dc:'⊖',transfer:'⇥',output:'≋',dualgate:'⇉','dualgate-sync':'⇶',pund:'⊞','pe-loop':'∞','prog-erase':'⇅',
   endurance:'⟳',retention:'⊣',arb:'⌁','pmu-smu-hybrid':'⌁','pmu-smu-interleave':'⇄','pmu-smu-corun':'⇶',time:'◷','pmu-smu-timeline':'◷',pulse:'⊓',cv:'∥',stress:'⚡',bti:'⚡',hci:'⚡'});
  // Key into the stroke icon set in ui-shell.css (data-dkts-test-icon / data-dkts-icon).
  const testIconKey=page=>{
   const template=model.templateOf(page);
   // A DC-family test keeps its own icon; a plain DC page shows how it runs.
   if(template==='dc'&&page.dc?.preset==='point-by-point')return 'dc-pbp';
   if(model.isMixedTimelineTemplate(template))return model.MIXED_TIMELINE_KIND.id;
   return testIcons[template]?template:String(page?.kind||'');
  };
  // R-20261211-010: the PUND charges, shown once a PUND waveform has been saved.
  const pundNote=pund=>{
   if(!pund?.chargeC)return '';
   const q=value=>value==null?'—':value.toExponential(3)+' C';
   const parts=['P '+q(pund.chargeC.P),'U '+q(pund.chargeC.U),'N '+q(pund.chargeC.N),'D '+q(pund.chargeC.D),'P−U '+q(pund.qswPosC),'N−D '+q(pund.qswNegC)];
   if(pund.prUcPerCm2!=null)parts.push('Pr '+Number(pund.prUcPerCm2.toPrecision(4))+' µC/cm²');
   return tr('；PUND：','; PUND: ')+parts.join(tr('，',', '))+(pund.complete?'':tr('（数据不完整）',' (incomplete data)'));
  };
  // R-20261211-016: P-E loop values.
  const peNote=e=>{
   if(e?.method==='pulse-read'){
    const si=v=>v==null?'—':Number(v.toPrecision(3));
    return tr('；写读回线：','; write–read loop: ')+e.reads+' / '+e.writes+tr(' 次读取',' reads')+tr('，G ',', G ')+si(e.gMinS)+' – '+si(e.gMaxS)+' S'+
     (e.onOff?tr('，开关比 ',', on/off ')+Number(e.onOff.toPrecision(3)):'')+(e.complete?'':tr('（数据不完整）',' (incomplete data)'));
   }
   if(!e)return '';
   if(e.prUcPerCm2==null){
    if(!e.incompleteWindows?.length)return '';
    return tr('；P-E：未计算完整回线，采样不足或状态待确认的窗口：','; P-E: full loop unavailable; insufficient or unverified samples in ')+e.incompleteWindows.join(', ');
   }
   const num=v=>v==null?'—':Number(v.toPrecision(4));
   return tr('；P-E：','; P-E: ')+'Pr '+num(e.prUcPerCm2)+' µC/cm²'+tr('，',', ')+'Ps '+num(e.psUcPerCm2)+' µC/cm²'+tr('，',', ')+
    'Ec '+num(e.ecPosKVcm)+' / '+num(e.ecNegKVcm)+' kV/cm'+(e.method==='dhm'?tr('（PUND 修正）',' (PUND corrected)'):'')+(e.complete?'':tr('（数据不完整）',' (incomplete data)'));
  };
  // R-20261211-015: endurance read points, first and last.
  const enduranceNote=e=>{
   const pts=Array.isArray(e?.points)?e.points:[];if(!pts.length)return '';
   const first=pts[0],last=pts.at(-1),num=v=>v==null?'—':Number(v.toPrecision(4));
   const span=(key,unit)=>num(first[key])+' → '+num(last[key])+' '+unit;
   const parts=[tr(pts.length+' 个读取点（'+first.cycles+' → '+last.cycles+' 次）',pts.length+' reads ('+first.cycles+' → '+last.cycles+' cycles)')];
   if(e.readType==='resistance')parts.push(tr('正脉冲后 R ','R after + ')+span('rAfterPlusOhm','Ω'),tr('负脉冲后 R ','R after − ')+span('rAfterMinusOhm','Ω'));
   else if(last.prUcPerCm2!=null)parts.push('Pr '+span('prUcPerCm2','µC/cm²'));
   else parts.push('2Pr '+span('twoPrC','C'));
   return tr('；耐久：','; Endurance: ')+parts.join(tr('，',', '))+(e.complete?'':tr('（数据不完整或按点数分段）',' (incomplete or split by sample count)'));
  };
  const ICON_SPACER='⁠';
  const newTestKinds=model.KINDS.filter(kind=>kind.id!=='iv'&&!model.isMixedTimelineTemplate(kind.id)).flatMap(kind=>kind.id==='time'?[kind,model.MIXED_TIMELINE_KIND]:[kind]);
  const planOnlyKinds=new Set(['cv']);
  const testCategories=model.testCategories(newTestKinds);
  const uiParts=ctx.ui.parts,popoverToggle=uiParts.createPopoverToggle();
  const {shouldSkip:popoverShouldSkip,opened:popoverOpened,closed:popoverClosed}=popoverToggle;
  ws.updateGraphLanguage=()=>{};
  ws.treeMenu=null; ws.executionDialogOpen=false; ws.runPageId=null; ws.runConfirmationPending=false;
  const segmentDrafts=new Map();
  ws.sweepIssue=null;


  const store=ctx.state.create(model.initial(),{projectSlice:'settings'});
  // Assigned with the recovery block below; declared early because store patches may run first.
  let recovery=null,recoveryReady=false,recoveryFailed=false,cancelRecoverySave=null;
  let startup=null,activeRecovery=null,hotRecoveryWrites=0,hotJournalOffers=0;
  let recoveryGeneration=0,recoveryStopped=false,recoveryRetry=false,recoveryPendingOtherProject=false,recoveryPendingOwner=null,recoveryRetryOrigin=null;
  const targetPlotKeys=[];
  let wb=null,plot=null,plotView=null; ws.plots=[]; let plotViews=[]; ws.frameCards=[]; ws.frameSelections=['','','','']; ws.frameKinds=['iv','transfer','it','raw']; ws.frameGroup=null; ws.frameTableHosts=[]; ws.framePlotHosts=[]; ws.lodSlots=[]; ws.frameTables=[]; ws.frameTableEmpty=[]; ws.frameLayout='4'; ws.nav=null; ws.parameters=null; let dataNote=null; ws.pad=null; ws.portPopover=null; ws.editorTabs=null; ws.terminalRegion=null;
  ws.editorSection='sweep'; ws.editorOpen=false; ws.plotScope='project'; ws.foregroundRun=null; ws.workRegion=null; ws.editorRegion=null; ws.plotRegion=null; ws.projectSurface=null;
  ws.instrumentBusy=false; ws.connectionDialogOpen=false;
  ws.smuIntegrationPopover=null; ws.portScanPopover=null; ws.portScanPending=false;
  ws.layoutField=null; ws.historyHost=null; let plotsHeading=null;
  const historyChoices=new Map(),historyFilters=new Map();
  const timingDrafts=new Map();
  const dcDrafts=new Map();
  // R-20261212-010: the stress settings being typed on a stress–measure test.
  const stressDrafts=new Map();
  const timeDrafts=new Map();
  const fieldIssues=new Map(),runButtons=new Map();
  ws.editorPlan=null; ws.editorPageId=null; ws.parameterStatus=null; ws.parameterOutputs=null;
  ws.disposeTimePreview=null; ws.timeTimingTip=null; ws.pluginUpdate=null;
  const hardware=ctx.modules.require('dkts-capabilities');
  const defineConnectionSettings=()=>ctx.ui.settings.define('instrument-connection',{
   title:tr('4200A 高级连接设置','4200A advanced connection settings'),
   defaults:{host:'',port:1225,timeoutMs:5000,networkMode:'auto',
    interfaceName:'',expectedSerial:'',autoReconnect:false},
   fields:[
    {id:'port',label:t('KXCI TCP 端口'),type:'number',min:1,max:65535,
     description:tr('默认 1225。只有在仪器的 KCon 中修改过端口时才需要改。','Default 1225. Change only if the port was changed in KCon.')},
    {id:'expectedSerial',label:tr('已记住的序列号','Remembered serial number'),type:'text',
     description:tr('首次连接自动读取。更换同一地址上的仪器时，可清空后重新识别。','Read automatically on first connection. Clear it to identify a replacement instrument at the same address.')},
    {id:'timeoutMs',label:t('连接/读取超时 (ms)'),type:'number',min:250,max:30000},
    {id:'networkMode',label:t('网络接口模式'),type:'select',options:[
     {value:'auto',label:t('自动')},{value:'ethernet',label:t('以太网')},
     {value:'wifi',label:'Wi-Fi'},{value:'interface',label:t('指定网卡')}]},
    {id:'interfaceName',label:t('指定网卡名称'),type:'text',
     description:tr('自动模式留空。只有手动指定本机网络接口时才需要填写。','Leave blank in Auto mode. Required only when manually selecting a local network interface.')}
   ]
  });
  const connectionSettings=defineConnectionSettings();
  const standingConsent=ctx.ui.settings.define('standing-measurement-consent',{defaults:{serial:''},requirePersistence:true});
  const localConsentHost=ctx.runtime?.isWebClient===false&&ctx.runtime.isAuxiliaryWindow!==true;
  let standingSuppressed=false;
  const savedStandingSerial=()=>localConsentHost&&!standingSuppressed?String(standingConsent.get('serial')||''):'';
  function clearStandingMeasurement(){
   if(!localConsentHost||!standingConsent.get('serial'))return;
   standingSuppressed=true;
   standingConsent.set({serial:''});
  }
  function endStandingMeasurement(){
   try{clearStandingMeasurement();}finally{aiWorkflow?.revoke?.(false);}
  }
  function setLocalStandingMeasurement(event,serial,enabled){
   if(measurementRuntime.hotUpdateHeld()||!localConsentHost||event?.isTrusted!==true)return false;
   const s=measurementRuntime.status(),actual=s.connection?.identity?.serial;
   if(enabled&&(s.connection?.phase!=='connected'||!serial||serial!==actual||s.shutdownUnknown||
        s.run.running||s.saving||s.closing||ws.instrumentBusy))return false;
   if(!enabled&&savedStandingSerial()!==serial)return false;
   if(enabled){
    standingConsent.set({serial:actual});standingSuppressed=false;
    aiWorkflow?.invalidateAuthorization?.();
   }else{
    try{clearStandingMeasurement();}finally{aiWorkflow?.revoke?.();}
   }
   ctx.status.set(enabled?tr('已长期授权这台 4200A，测试不再弹窗。','Ongoing consent saved for this 4200A.'):
    tr('已撤销长期 AI 测量授权。','Ongoing AI measurement consent revoked.'));
   return true;
  }
  const outputSafety=ctx.ui.settings.define('instrument-output-state',{defaults:{pending:null}});
  const shutdownWarning=()=>tr('关断未确认，请在 4200A 现场检查输出。','Shutdown unconfirmed. Check outputs at the 4200A.');
  // R-20261210-014: an SMU pulse returns its data only at the end; until then the status bar and
  // empty plots show the planned segment and time left, refreshed twice a second.
  const smuProgressLabel=timer=>{
   const at=model.smuPulseProgress(timer);
   if(!at)return '';
   return at.reading?tr('SMU 脉冲 · 已到预计时长，等待读回','SMU pulse · estimated duration elapsed, waiting for readback'):
    tr('SMU 脉冲 · 第 ','SMU pulse · segment ')+at.segment+'/'+at.segments+tr(' 段 · 约剩 ',' · about ')+at.leftS+tr(' s',' s left');
  };
  let stopModuleTicker=null;
  function followModuleTimer(run){
   if(run?.moduleTimer&&run.running&&!run.stopRequestedAt){
    if(stopModuleTicker)return;
    stopModuleTicker=ctx.ui.dom?.interval?.(()=>{
     const current=measurementRuntime.status({summary:true}),now=current.run;
     if(!now.moduleTimer||!now.running||now.stopRequestedAt){stopModuleTicker?.();stopModuleTicker=null;app.refreshPlotProgress?.(current);return;}
     if(!current.shutdownUnknown)ctx.status.set(smuProgressLabel(now.moduleTimer));
     app.refreshPlotProgress?.(current);
    },500)||null;
   }else if(stopModuleTicker){stopModuleTicker();stopModuleTicker=null;}
  }
  // Keep the original device bucket discoverable across upgrades. The owner's
  // persistent project ID lives in the manifest; the title is display only.
  const JOURNAL_SCOPE='dkts-device',sessionRuns=new Set();
  // Exact original owner for the single native paired run. No ordinary local
  // run is collected here. References never cross the private host mailbox.
  const pairedRunOrigins=new Map();
  let pairedRunControl=null;
  const acquisitionChunks=ctx.modules.require('acquisitionChunks');
  const journalAvailable=globalThis.indexedDB&&typeof acquisitionChunks?.openChunkJournal==='function';
  let journalOpening=null;
  function openJournal(){
   if(!journalOpening&&journalAvailable){
    journalOpening=acquisitionChunks.openChunkJournal(globalThis.indexedDB);
    journalOpening?.catch(error=>console.warn('DKTS acquisition journal',error));
   }
   return journalOpening;
  }
  if(!stagedActivation)openJournal();
  const journal=journalAvailable&&Object.freeze(Object.fromEntries(['begin','append','finalize','recover','listPending','markArchived','markEmptyTerminal','markPairedArchiveAcknowledged','pruneArchived']
   .map(name=>[name,async(...args)=>{
    if(stagedActivation&&ctx.runtime?.hotUpdateStaged===true)throw Error('DKTS_PLUGIN_UPDATE_PENDING');
    return (await openJournal())[name](...args);
   }])));
  const benchEvidence=ctx.modules.require('benchEvidence');
  app.benchEvidence=benchEvidence;
  app.benchRunRecord=id=>aiWorkflow?.readRunRecord(id);
  // Private, native-authenticated handoff only. Resolve on each invocation:
  // the source witness and candidate grant can appear after plugin activation.
  const nativeAdoptionHost=()=>{
   try{return ctx.runtime?.hotUpdateConnectionReceipt||null;}catch{return null;}
  };
  const nativeAdoptionCall=(name,...args)=>{
   const host=nativeAdoptionHost();
   return typeof host?.[name]==='function'?host[name](...args):undefined;
  };
  const connectionAdoptionHost=Object.freeze({
   get staged(){return nativeAdoptionHost()?.staged===true;},
   readOldOwner:()=>nativeAdoptionCall('readOldOwner'),
   canLease:(...args)=>nativeAdoptionCall('canLease',...args),
   nonce:()=>nativeAdoptionCall('nonce'),
   canRelease:(...args)=>nativeAdoptionCall('canRelease',...args),
   canRetire:(...args)=>nativeAdoptionCall('canRetire',...args),
   readCandidate:()=>nativeAdoptionCall('readCandidate'),
   isPublished:receipt=>receipt===null?ctx.runtime?.hotUpdateStaged===false:nativeAdoptionCall('isPublished',receipt)
  });
  const measurementRuntime=measurementRuntimeModule.createRuntime(ctx,{
   benchEvidence,benchPluginVersion:manifest.version,hotUpdateStaged:stagedActivation,hotUpdateAuthorityPublished:()=>ctx.runtime?.hotUpdateStaged===false,connectionAdoptionHost,
   onPublished:entry=>recordPublication(entry),
   ...(journal?{durableProjectId:()=>JOURNAL_SCOPE,
    createAcquisitionPump:(meta,read)=>{
     const project=ctx.project?.current?.();
     sessionRuns.add(meta.runId);
     // createAcquisitionPump precedes the synchronous startRoutine return.
     // Capture the exact owner now, but admit it only after the controller
     // actually binds this run ID (ordinary/local starts are not recorded).
     if(pairedRunControl){
      const control=pairedRunControl,origin=owner(),runId=meta.runId;
      if(origin?.projectId&&origin.tabId&&origin.history&&project?.projectId===origin.projectId){
       void Promise.resolve().then(()=>{if(pairedRunControl===control&&control.ownsRun(runId)===true&&!pairedRunOrigins.has(runId))
        pairedRunOrigins.set(runId,{origin:Object.freeze({...origin}),control,pending:null,writing:false});});
      }
     }
     return acquisitionChunks.createBatchPump(journal,{...meta,projectName:project?.title||'',
      ownerProjectId:project?.projectId||'',requireReceipt:true},read);
    }}:{}),
   getSmuIntegration:()=>state().smuIntegration,
   getInstrumentSettings:()=>({smuOv:{...instrumentProtection.get('smuOv')},pmuComp:{short:instrumentProtection.get('shortComp')===true,offset:instrumentProtection.get('offsetComp')===true}}),
   readSafetyMarker:()=>outputSafety.get('pending'),
   writeSafetyMarker:pending=>outputSafety.set({pending}),
   onChange:update=>{
    if(['connected','disconnected','connection-lost'].includes(update.event))aiWorkflow?.connectionChanged?.();
    if(update.event==='measurement-started')aiWorkflow?.recordStart?.(update);
    if(update.event==='measurement-progress'){
     if(update.run.currentStage&&ws.runPageId!==update.run.currentStage.pageId){ws.runPageId=update.run.currentStage.pageId;render();}
     const received=update.run.receivedRows??update.run.totalRows;
     if(update.run.state==='running'&&!update.shutdownUnknown)ctx.status.set(smuProgressLabel(update.run.moduleTimer)||'4200A 测量执行中：已接收 '+received+' / '+update.run.totalPoints+' 点');
     followModuleTimer(update.run);
     app.refreshPlotProgress?.(update);
     if(update.run.state!=='running'||update.shutdownUnknown){
      syncInstrumentButtons();
      ctx.status.set(runStatusPresentation(update).label);
     }
     late.requestLivePlotFrames(update);
     return;
    }
    if(update.event==='connected')ctx.status.set('4200A 身份已验证：'+(update.connection.identity?.serial||''));
    else if(update.event==='modules-inspected'){
     const inventory=update.connection.inventory;
     const modules=inventory?.slots||[];
     const count=family=>modules.filter(slot=>slot.family===family).length;
     const counts=inventory?'4200A · '+count('SMU')+' SMU / '+count('PMU')+' PMU':'4200A';
     const issue=update.connection.diagnostic||update.connection.inventoryError||(!inventory?.hardwareLimitsVerified||!inventory?.physicalModelsVerified
      ?tr('模块型号或额定值待核验','Module models or ratings need verification'):
      !(update.protocolVerified||update.systemModeProtocolVerified)?tr('测量执行模式待核验','Measurement mode needs verification'):
      !update.executionAdapterAvailable?tr('宿主定时服务不可用','Host timing unavailable'):tr('模块扫描完成','Port scan complete'));
     ctx.status.set(counts+' · '+issue);
    }else if(update.event==='measurement-started'){fitRunPlots();
     ctx.status.set(update.run.stopCapability?tr('4200A 测量进行中；SMU 定时阶段会在模块结束后停止','4200A measurement running; an SMU timed stage stops when its module finishes'):
      tr('4200A 正在执行测量','4200A measurement running'));
    }else if(update.event==='measurement-saving'){followModuleTimer(null);app.refreshPlotProgress?.(update);ctx.status.set(runStatusPresentation(update).label);}
    else if(update.event==='measurement-finished'){
     followModuleTimer(null);app.refreshPlotProgress?.(update);
     let finishRecorded=false;
     try{aiWorkflow?.recordFinish(update);finishRecorded=true;}catch(error){console.warn('DKTS AI journal',error);}
     if(finishRecorded)recordPairedEmptyTerminal(update);
     app.clearLivePlotData();app.finishRunPlots(update);ws.runPageId=null;
     const run=update.run,snapshot=run.drainPreTriggerSnapshot;
     const preTriggerNote=snapshot?tr('；触发前 D 快照（非同步）：','; pre-trigger D snapshot (not synchronized): ')+
      snapshot.voltageV.toPrecision(5)+' V, '+snapshot.currentA.toExponential(4)+' A':'';
     if(update.shutdownUnknown)ctx.status.set(shutdownWarning());
     else if(run.state==='failed'){
      const dataStatus=update.publicationDeferred?'；已采集数据等待原工程重新打开标签':update.publishError?'；数据发布失败：'+update.publishError:'';
      ctx.status.set('测量失败：'+(run.error||'未知错误')+dataStatus);
      const trace=(update.commandTrace||[]).slice(-12).map(item=>item.command+' → '+(item.error||item.response||'')+' ['+item.durationMs+' ms]').join('\n');
      void ctx.ui.dialogs.alert({title:'4200A 测量失败',message:(run.error||'未知错误')+dataStatus,detail:trace});
     }
     else if(update.publicationDeferred)ctx.status.set(tr(
      '测量已结束。请切回启动测量的工程标签，将原始数据写入该工程的数据中心。',
      'Measurement ended. Return to the originating project tab to save the raw data to its Data Center.'));
     else if(update.publishError)ctx.status.set('测量结束，但原始数据发布失败：'+update.publishError);
     else if(update.published){
      const ps=update.pointStatus,roles={drain:'D',gate:'G',source:'S',body:'B'};
      const hit=ps?.compliancePoints&&update.markCompliance?'；其中 '+ps.compliancePoints+' 点触及限流（'+Object.entries(ps.complianceByRole).map(([r,n])=>(roles[r]||r)+' '+n).join('，')+'，首次在第 '+ps.firstComplianceSequence+' 点）':'';
      // R-20261211-008: a journal failure never blocks the measurement or its publication; say so once.
      const journalNote=update.journalError?tr('（断电保护日志未写全：','(crash-recovery journal incomplete: ')+update.journalError+tr('；本次数据已正常写入）','; this data was saved normally)'):'';
      const resultLabel=run.timedModuleCompletedBeforeStop?tr('定时阶段已完成，停止请求已处理','Timed stage completed before stopping'):'测量 '+run.state;
      ctx.status.set(resultLabel+'；'+update.rows+' 行 KXCI 原始数据已写入 DKDS Data Center'+hit+pundNote(update.pund)+enduranceNote(update.endurance)+peNote(update.peLoop)+journalNote+preTriggerNote);
     }
     else ctx.status.set('测量 '+run.state+'；没有可发布的仪器原始读数'+preTriggerNote);
     if(update.benchError&&!update.shutdownUnknown)ctx.status.set(tr('现场证据归档未完成：','Bench evidence not fully archived: ')+update.benchError);
     // Terminal state does not change the project tree. Refresh catalog
     // ownership, then perform the existing results pass once without
     // discarding live navigation nodes and rebuilding their Unit styling.
     app.invalidatePlotCatalog();
     render(true);
     return;
    }else if(update.event==='measurement-data-restored'){
     app.finishRunPlots(update);
     try{aiWorkflow?.recordRestore(update);}catch(error){console.warn('DKTS AI journal',error);}
     ctx.status.set(update.publishError?'测量数据写入失败：'+update.publishError:
      '已将 '+update.rows+' 行待写入数据保存到当前工程的数据中心');
     app.invalidatePlotCatalog();
     render(true);
     return;
    }else if(update.event==='measurement-stopping'){followModuleTimer(null);app.refreshPlotProgress?.(update);ctx.status.set(runStatusPresentation(update).label);}
    else if(update.event==='shutdown-acknowledged')ctx.status.set(tr('已记录现场关断确认。','Instrument-side shutdown confirmation recorded.'));
    else if(update.event==='connection-lost')ctx.status.set(update.connection.diagnostic);
    else if(update.event==='disconnected')ctx.status.set('4200A 已断开');
    render();
   }
  });
  // A closed local capability for the native paired-status listener.
  // Report only the controller's current verified connection phase; do not
  // initiate a test, read measurements, or touch the instrument.
  ctx.capabilities?.register?.('dkts.paired-status',{
   version:manifest.version,remote:false,methods:{snapshot:()=>{
    if(ctx.runtime?.hotUpdateStaged===true)throw Error('Paired status unavailable during staged update.');
    return {connected:measurementRuntime.status({summary:true}).connection.phase==='connected'};
   }}
  });
  const PAGE_TABS=[['sweep','Sweep'],['target','Target'],['strategy','Strategy']];
  const IG_VG='xy|gateVoltageV|gateCurrentA',PE_PLOT='xy|peFieldKVcm|pePolarizationUCcm2',PULSE_READ_PLOT='xy|peWriteV|peReadConductanceS';
  const pagePlots={dc:['iv','transfer',IG_VG,'target','target-h'],iv:['iv','it'],transfer:['transfer',IG_VG,'iv'],output:['iv','transfer',IG_VG],
   pulse:['iv','it','vt'],retention:['rt','it','vt'],time:['it','vt'],pund:['it','vt'],
   arb:['vt','it'],endurance:['it','iv'],cv:[]};
  const pulseView=()=>{const page=ws.plotScope==='page'?active():null;
   return Boolean(page&&(['pulse','pund','arb','endurance'].includes(page.kind)||page.kind==='time'&&page.timing?.mode===model.TIME_PMU_MODE));};
  // R-20261209-038: the programmed sweep is named after its terminal (Vds, Vg…), never "Xsweep".
  function sweepTerminal(role){
   const s=state();
   const pages=ws.plotScope==='page'?s.pages.filter(page=>page.id===s.activeId):
    ws.plotScope==='routine'?s.pages.filter(page=>page.routineId===s.activeRoutineId):s.pages;
   const keys=new Set(pages.filter(page=>page.kind==='dc'&&page.dc).flatMap(page=>{
    const mapped=new Set(model.dcTerminals(page,page.dc).map(term=>term.logical));
    return Object.entries(page.dc.terminals||{}).filter(([key,row])=>row.role===role&&mapped.has(key)).map(([key])=>key);
   }));
   return keys.size===1?[...keys][0]:null;
  }
  const sweepName=(role,current=false)=>{
   const terminal=sweepTerminal(role);
   // R-20261210-013/023: the set level of the terminal is its bare symbol (Vd, or Id for a current source);
   // Xsweep / Psweep only when no terminal is known.
   return /^[DGSB]$/.test(terminal||'')?(current?'I':'V')+terminal.toLowerCase():role+'sweep';
  };
  const xyName=key=>key==='plannedXVoltageV'?sweepName('X'):key==='plannedXCurrentA'?sweepName('X',true):
   key==='corunPmuTimeS'?tr('PMU 卡时钟','PMU Card Time'):key==='corunHostBeginS'?tr('SMU 调用起始','SMU Call Start'):
   key==='corunHostEndS'?tr('SMU 调用结束','SMU Call End'):model.XY_SIGNALS[key][0];
  const xyTitle=key=>xyName(key)+' ('+model.XY_SIGNALS[key][1]+')';
  const plotLabel=kind=>{
   const xy=model.parseXyKind(kind);
   return xy?xy.y.map(xyName).join(', ')+'–'+xyName(xy.x):basicPlotLabel(kind);
  };
  const basicPlotLabel=kind=>({iv:pulseView()?'I–V':'Id–Vd',transfer:'Id–Vg',it:'I–t',vt:'V–t',rt:'R–t',target:tr('自定义目标','Target'),'target-h':tr('目标 H','Target H'),raw:t('数据表')})[kind];
  const isTargetPlot=kind=>kind==='target'||kind==='target-h';
  function frameOptions(s){
   if(ws.plotScope==='project')return ['iv','transfer',IG_VG,...model.PLOT_KINDS.filter(k=>!['iv','transfer'].includes(k)&&!isTargetPlot(k))];
   const kinds=s.pages.filter(page=>ws.plotScope==='page'?page.id===s.activeId:page.routineId===s.activeRoutineId)
    .flatMap(page=>page.template==='pmu-smu-corun'?model.CORUN_PLOT_KINDS:page.kind==='time'&&page.timing.mode===model.TIME_PMU_MODE?['it','vt','iv']:page.kind==='pulse'&&page.timing?.peLoop?[page.timing.peLoop.method==='pulse-read'?PULSE_READ_PLOT:PE_PLOT,'it','vt']:pagePlots[page.kind]||[]);
   return [...new Set([...kinds,'raw'])].filter(k=>!isTargetPlot(k)||ws.plotScope==='page'&&(k!=='target-h'||Boolean(s.pages.find(p=>p.id===s.activeId)?.dc?.target?.h?.trim())));
  }
  const TEST_TYPE_LABELS=Object.freeze({DC:'直流',Pulse:'脉冲',Cycle:'循环',Time:'时间',IVT:'I–V–t',CV:'C–V',Stress:'应力'});
  const testTypeLabel=value=>t(TEST_TYPE_LABELS[value]||String(value||''));
  const touchNumeric=Boolean(window.matchMedia?.('(pointer: coarse)')?.matches);
  // The numeric Field stays a Unit in both pointer modes.
  // R-20261217-017: a field in the page editor keeps its rows at the top; Core writes that geometry.
  const FIELD_INLINE=Object.freeze({
   fill:Object.freeze({fill:true,minPx:0,maxPx:null}),
   contentFill:Object.freeze({fill:true,maxPx:null}),
   boundedFill:Object.freeze({fill:true,minPx:0}),
   preset:Object.freeze({minPx:136,maxPx:210,capAtParent:true}),
   unbounded:Object.freeze({maxPx:null})
  });
  function fieldInlineSize(field,policy){
   return field?.control?units.field.controlInlineSize(field,FIELD_INLINE[policy]):field;
  }
  function fieldContainerFit(target,spec){
   if(target)units.field.containerFit(target,spec);
  }
  function fieldShellLayout(field,spec){
   if(field?.element)units.field.shellLayout(field.element,spec);
  }
  function fieldPresentation(host,field,{leadingDisplay=false,inlineLabel=false}={}){
   if(!field?.element||!field.control)return;
   const has=key=>host?.classList?.contains?.(key);
   const inside=selector=>host?.closest?.(selector);
   const spec={},label={};
   const overlay=has('dkts-dc-terminal-id')&&Boolean(inside('.dkts-dc-terminal'))&&Boolean(field.labelRow);
   if(field.labelRow){
    // Per-label policies keep the original row, label association and options.
    // A stacked label may add breathing room before its control. A label
    // alongside the control shares its centerline; block-end margin would lift it.
    if(inside('.dkts-page-editor')&&!overlay&&!inlineLabel)label.marginBottomPx=3;
    if(inside('.dkts-sweep-segment'))label.visibility='container-below-621';
    if(inside('.dkts-fspro-target-row'))label.visibility='viewport-below-621';
    // Repeated Time signal labels are actually visible in the standard Field.
    if(inside('.dkts-smu-pulse-options .dkts-timing-fields'))label.resetMargin=true;
    if(inside('.dkts-pmu-setup'))label.fixedChildren=true;
    if(leadingDisplay)label.fillAfterLabel=true;
    if(Object.keys(label).length)spec.label=label;
   }
   const input=field.control.tagName==='INPUT',select=field.control.tagName==='SELECT';
   if(input&&inside('#'+PAGE))spec.readonlyAppearance='muted-plain';
   if(has('dkts-terminal-setting'))spec.sharedRows='two-stack-through-620';
   if(has('dkts-segment-footer'))Object.assign(spec,{inlineSizePx:85,minWidthPx:0});
   if((input||select)&&inside('.dkts-dc-editor')){
    if(inside('.dkts-dc-plot'))spec.controlWidth='native-fill';
    else if(inside('.dkts-dc-strategy-fields'))spec.controlWidth='native-unbounded';
   }
   if(has('dkts-dc-reference-fields')&&host.parentElement?.classList.contains('dkts-page-reference')&&
      host.parentElement?.parentElement?.classList.contains('dkts-editor-tabs'))spec.contentTrack='last-fills';
   if(overlay)spec.leadingInset={blockPx:14,paddingPx:[7,5],textIndentPx:31};
   if(Object.keys(spec).length)units.field.presentation(field,spec);
  }
  function editorField(host,field){
   const control=field?.control;
   const timingInline=host?.classList?.contains?.('dkts-timing-fields')&&host.closest?.('.dkts-smu-pulse-options');
   const referenceInline=control?.matches?.('input,select')&&host?.closest?.('.dkts-dc-reference');
   fieldPresentation(host,field,{inlineLabel:Boolean(timingInline||referenceInline)});
   if(field?.element&&host?.closest?.('.dkts-page-editor'))units.layout.apply(field.element,{variant:'identity',geometry:{alignContent:'start'}});
   if(host?.classList?.contains?.('dkts-dc-segment-fields')){
    const select=control?.tagName==='SELECT',track={basisPx:select?82:58};
    if(host.closest?.('[data-dkts-editor-kind="dc"]')){
     track.atOrAbovePx=670;
     // The stock numeric Field floor is 0px; the old 40px declaration is
     // shadowed by the 4200 theme. Keep the existing select look tokens.
     track.expanded=select?{grow:1.2,basisPx:84}:{basisPx:48};
    }
    fieldShellLayout(field,{track});
   }
   if(timingInline)
    fieldShellLayout(field,{inlineLabel:{controlMinPx:48,singleRow:true},track:{basisPx:180,atOrAbovePx:560,expanded:{basisPx:0}}});
   if(referenceInline){
    fieldShellLayout(field,{inlineLabel:{}});
    return fieldInlineSize(field,control.tagName==='SELECT'&&host.closest('.dkts-page-reference .dkts-dc-preset')?'preset':'unbounded');
   }
   return field;
  }
  function numberField(host,spec){
   const className=['dkts-native-field',spec.className].filter(Boolean).join(' ');
   return editorField(host,uiParts.createNumericField(units,host,{...spec,className,padHost:ws.editorRegion?.closest?.('#'+PAGE)||null}));
  }
  function fsproField(host,spec){
   const variant=['select','textarea'].includes(spec.kind)?spec.kind:'input';
   const className=['dkts-native-field',spec.className].filter(Boolean).join(' ');
   return editorField(host,uiParts.createCompactField(units,host,{...spec,variant,className}));
  }
  const state=()=>model.validate(store.get());
  let editRevision=0,creating=false;
  const offlineRoutine=ctx.modules.require('offlineRoutine');
  let pairedSdk=null,pairedMount=null,pairedMountBinding=null,pairedMountDisposing=false;
  async function bindPairedMount(){
   if(pairedMountDisposing||pairedMount||pairedMountBinding||!journal||!ctx.recovery||ctx.runtime?.hotUpdateStaged===true)return;
   const sdk=ctx.runtime?.pairedRoutineControl;if(typeof sdk?.bind!=='function')return;
   pairedSdk=sdk;
   const pending=sdk.bind(({session,native})=>ctx.modules.require('pairedRoutineBridge').createBridge({
    enabled:true,session,native,supportsSmuTimeSystem:sdk.supportsSmuTimeSystem===true,createControl:authority=>(pairedRunControl=aiWorkflow.createPairedRoutineControl(authority))
   }));
   pairedMountBinding=pending;
   try{pairedMount=await pending;if(!pairedMount)pairedSdk=null;}
   catch{pairedSdk=null;}
   finally{if(pairedMountBinding===pending)pairedMountBinding=null;}
  }
  aiWorkflow=aiModule.create(ctx,{model,offlineRoutine,runtime:measurementRuntime,state,newTestKinds,planOnlyKinds,
   get pairedControlEnabled(){return typeof pairedSdk?.bind==='function';},
   get supportsSmuTimeSystem(){return pairedSdk?.supportsSmuTimeSystem===true;},
   pairedSmuTimePolicy:ctx.modules.require('pairedSmuTimePolicy'),
   get requireDurablePublication(){return typeof pairedSdk?.bind==='function';},
   durablePublicationReady:()=>!!journal&&!!recovery&&recoveryReady&&!recoveryFailed&&!recoveryPendingOtherProject,
   recoveryJournalChanged:()=>scheduleRecoverySave(),
   persistPairedHistory:proof=>persistPairedHistory(proof),
   // Only the private paired actor supplies this callback after its actual
   // native durable ACK. No renderer command/export or current tab fallback.
   markPairedArchiveAcknowledged:proof=>journal?journal.markPairedArchiveAcknowledged(JOURNAL_SCOPE,proof.runId,proof).catch(recoveryLog):false,
   editRevision:()=>typeof store.subscribe==='function'?editRevision:null,
   workspaceEditBlocker,
   installPlugin:(args,source)=>installPluginForAutomation(args,source),
   topology:()=>measurementRuntime.topologyReceipt(),
   protection:()=>({smuOv:instrumentProtection.get('smuOv'),shortComp:instrumentProtection.get('shortComp'),offsetComp:instrumentProtection.get('offsetComp')}),
   promptOnStart:true,standingSerial:savedStandingSerial,
   canRetireHotHistory:()=>!!journal&&!!recovery&&recoveryReady&&!recoveryFailed&&!recoveryPendingOtherProject&&
    !activeRecovery&&!hotRecoveryWrites&&!cancelRecoverySave&&!hotJournalOffers&&!sessionRuns.size,
   clearStanding:clearStandingMeasurement,
   hasSavedInstrument:()=>app.hasSavedInstrument?.()===true,
   connectSaved:()=>app.connectSavedInstrument(),
   confirmGrant:({device,routine,pages,ports,runCount,minutes,unlimited,serial})=>ctx.ui.dialogs.confirm({
    title:unlimited?tr('允许 AI 长期测量？','Allow ongoing AI measurements?'):tr('确认器件和实际输出范围','Confirm DUT and output scope'),
    message:[device.name+' · '+routine.name+' × '+routine.loops,
     pages.map((page,i)=>(i+1)+'. '+page.name).join(' → '),
     '4200A '+serial+' · '+Object.entries(ports||{}).map(([k,v])=>k+'='+v).join(' / '),
     tr('最多启动次数：','Start budget: ')+(runCount??'∞')+' · '+(minutes??'∞')+' min'].join('\n'),
    detail:unlimited?tr('允许当前工程在这台 4200A 上执行测试，不限次数、时长或流程。每次仍校验接线、模块和输出限值。停止或撤销授权会发出停止请求；正在运行的 SMU 定时模块需等该阶段结束。','Allow tests in this project on this 4200A with no time, count or routine limit. Each run still checks wiring, modules and output limits. Stop or revoke to request a stop; an active SMU timed module must finish its stage.'):tr('仅确认该流程或其中单项的已保存参数和接线。请先核对器件允许的电压、电流、功率、脉冲和累计应力。参数变动或实际关断未知后须重新确认。','Only the saved routine or its individual steps. Verify wiring, voltage, current, power, pulses and cumulative stress for this DUT. Changed settings or unknown shutdown require fresh approval.'),
    confirmLabel:unlimited?tr('允许长期测量','Allow ongoing measurements'):tr('确认器件限值和接线','Confirm limits and wiring'),cancelLabel:tr('取消','Cancel')}),

   busy:()=>measurementRuntime.hotUpdateHeld()||ws.instrumentBusy||ws.runConfirmationPending||ws.executionDialogOpen||ws.connectionDialogOpen||
    [...timeDrafts].some(([id,draft])=>draft.legacyPending&&state().pages.some(p=>p.id===id&&model.isLegacyNativeTime(p.timing))),
   refresh:()=>render(),
   started:(page,runId,routine)=>{ws.runPageId=page.id;app.openRunResults(page,runId,routine);},
   // An AI edit replaces what the open editor shows: drop that page's unsaved drafts first.
   save:(value,message,pageId,creation)=>{
    if(creation?.separate)return saveOfflineEdit(value,message,creation);
    for(const drafts of [dcDrafts,timeDrafts,timingDrafts])drafts.delete(pageId);
    stressDrafts.delete(pageId);persist(value);ctx.status.set(message);
   },
   presence:{step:(...args)=>app.presenceStep?.(...args),arrived:(...args)=>app.presenceArrived?.(...args)}});
  // Staged candidates have no native mount. On actual final publication a
  // one-shot readiness event re-evaluates the same official SDK gate.
  const stopPairedMountReady=ctx.ui.dom?.on?.(window,'dkds:paired-routine-mount-ready',()=>{void bindPairedMount();});
  await bindPairedMount();
  const active=()=>{const s=state();return s.pages.find(x=>x.id===s.activeId);};
  // Private, bounded local current-test projection for Core's paired-resource
  // witness. No remote provider exposure or measurement/connection methods.
  ctx.capabilities?.register?.('dkts.paired-test-context',{
   version:manifest.version,remote:false,methods:{snapshot:ctx.modules.require('pairedTestContext').createSnapshot({
    status:()=>measurementRuntime.status({summary:true}),active,catalogTemplateOf:model.catalogTemplateOf,
    staged:()=>ctx.runtime?.hotUpdateStaged===true
   })}
  });
  // R-20261211-019: undo/redo of project edits (Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y through the DKDS edit
  // history). Each content change keeps the project as it was before; quick edits of the same kind (typing in a
  // field) fold into one step. Selecting a test is not an edit and is never undone on its own.
  const editHistory={past:[],future:[]},EDIT_HISTORY_LIMIT=200,EDIT_MERGE_MS=1000;
  // Plot choices (ui) are view settings saved on their own; an undo keeps the current ones.
  const editContent=value=>{const {activeId,activeDeviceId,activeRoutineId,ui,...rest}=value||{};return JSON.stringify(rest);};
  const editLabel=(before,after)=>{
   const count=value=>value?.pages?.length||0,routines=value=>JSON.stringify(value?.routines||[]);
   if(count(after)>count(before))return tr('添加测试','Add test');
   if(count(after)<count(before))return tr('删除测试','Delete test');
   if(routines(after)!==routines(before))return tr('流程修改','Routine change');
   if(JSON.stringify(after?.devices||[])!==JSON.stringify(before?.devices||[]))return tr('器件修改','Device change');
   return tr('参数修改','Parameter change');
  };
  const historyRow=row=>({label:row.label,createdAt:row.createdAt,updatedAt:row.updatedAt});
  function recordEdit(before,after,separate=false){
   if(editContent(before)===editContent(after))return;
   const now=Date.now(),label=editLabel(before,after),last=editHistory.past.at(-1);
   if(!separate&&last&&!last.separate&&!editHistory.future.length&&last.label===label&&now-last.updatedAt<EDIT_MERGE_MS)last.updatedAt=now;
   else{
    editHistory.past.push({state:before,label,separate,createdAt:now,updatedAt:now});
    if(editHistory.past.length>EDIT_HISTORY_LIMIT)editHistory.past.splice(0,editHistory.past.length-EDIT_HISTORY_LIMIT);
   }
   editHistory.future.length=0;
   ctx.ui.edit?.changed?.({reason:'edit'});
  }
  function stepEditHistory(direction){
   const from=direction==='undo'?editHistory.past:editHistory.future,to=direction==='undo'?editHistory.future:editHistory.past;
   const row=from.pop();
   if(!row)return false;
   const now=Date.now();
   to.push({state:store.snapshot?.()||JSON.parse(JSON.stringify(store.get())),label:row.label,separate:row.separate,createdAt:row.createdAt,updatedAt:now});
   store.set({...row.state,ui:store.get()?.ui??row.state.ui},{reason:direction});
   scheduleRecoverySave();ctx.project.capture?.();
   ctx.status.set((direction==='undo'?tr('已撤销：','Undone: '):tr('已重做：','Redone: '))+row.label);
   ctx.ui.edit?.changed?.({reason:direction});
   return true;
  }
  ctx.ui.edit?.register?.({id:'dkts-4200-edits',order:10,
   canUndo:()=>editHistory.past.length>0,canRedo:()=>editHistory.future.length>0,
   undo:()=>stepEditHistory('undo'),redo:()=>stepEditHistory('redo'),
   historyState:()=>({canUndo:editHistory.past.length>0,canRedo:editHistory.future.length>0,
    past:editHistory.past.map(historyRow),future:editHistory.future.map(historyRow)})});
  const saveProject=(value,creation=null)=>{
   const before=creation?.before||store.snapshot?.()||JSON.parse(JSON.stringify(store.get()));
   patchStore(value);recordEdit(before,store.get(),!!creation);ctx.project.capture?.();
  };
  const persist=value=>{saveProject(model.validate(value));render();};
  function workspaceEditBlocker(){
   if(!ctx.ui.edit?.register||!ctx.project.capture||!store.snapshot)return 'HOST_UNAVAILABLE';
   if(recovery&&!recoveryReady)return recoveryFailed?'RECOVERY_FAILED':recoveryPendingOtherProject?'RECOVERY_PENDING_OTHER_PROJECT':'RECOVERY_LOADING';
   if(measurementRuntime.hotUpdateHeld())return 'PLUGIN_UPDATE_PENDING';
   if(creating||ws.portScanPending||ws.routineSettings||ws.routineLoopPrompt)return 'EDITOR_BUSY';
   return null;
  }
  function saveOfflineEdit(value,message,{tabId,revision,renamePageId,move,loopEdit,offlineChange}){
   if(workspaceEditBlocker())
    throw Error('工程尚未就绪，暂不能编辑测试');
   // A field may hold an incomplete literal that never reached the store.
   // Do not replace the focused editor or discard its unsaved draft.
   const field=ws.editorRegion?.ownerDocument?.activeElement,current=state();
   const page=current.pages.find(p=>p.id===current.activeId);
   if((field&&ws.editorRegion?.contains(field)&&!field.readOnly&&
      (field.tagName==='INPUT'||field.tagName==='TEXTAREA'||field.isContentEditable))||
      app.numericDraftIssue?.(page)||fieldIssues.get(page.id)?.size||segmentDrafts.get(page.id)?.size)
    throw Error('编辑器有未完成的输入，请先完成或取消当前编辑');
   const draft=model.validate(value);
   if(offlineChange){
    const {kind,input}=offlineChange;
    const expected=offlineRoutine.change(model,current,offlineChange);
    if(!expected.next||JSON.stringify(draft)!==JSON.stringify(expected.next))
     throw Error('本次编辑超出所选离线操作的范围');
    if(kind!=='deviceEdit'&&kind!=='deviceNote'){
     const selected=current.pages.find(p=>p.id===input.pageId);
     const drafts=selected.kind==='dc'?dcDrafts:selected.kind==='time'?timeDrafts:timingDrafts;
     const pending=drafts.get(input.pageId)?.settings,stress=stressDrafts.get(input.pageId);
     if(stress&&JSON.stringify(stress)!==JSON.stringify(selected.stress))throw Error('目标测试有未提交的应力设置');
     if((pending&&JSON.stringify(pending)!==JSON.stringify(selected.dc||selected.timing))||fieldIssues.get(input.pageId)?.size||segmentDrafts.get(input.pageId)?.size)
      throw Error('目标测试有未提交的编辑，请先完成或取消');
    }
   }else if(loopEdit!==undefined){
    // Only the selected routine's loop count may change. Preserve selection,
    // saved test order, port mapping, parameters and table ownership.
    const {routineId,loops}=loopEdit;
    if(renamePageId!==undefined||move!==undefined||!Number.isSafeInteger(loops)||
       current.routines.some(r=>r.id===routineId&&Number(r.loops)===loops)||
       JSON.stringify(draft)!==JSON.stringify(model.setRoutineLoops(current,routineId,loops)))
     throw Error('调整循环次数只能修改指定流程的循环次数');
   }else if(move!==undefined){
    // Recompute over the current saved configuration. No edits to identity,
    // parameters, membership, selection or any other routine may ride along.
    if(renamePageId!==undefined||JSON.stringify(draft)!==JSON.stringify(model.moveRoutinePage(current,move)))
     throw Error('调整顺序只能移动同一流程中的一个测试');
   }else if(renamePageId!==undefined){
    // Existing tables belong to this ID. Allow an exact rename, not a general
    // bypass of the new-ID guard, a selection change or an artifact rewrite.
    const old=current.pages.find(p=>p.id===renamePageId),renamed=draft.pages.find(p=>p.id===renamePageId);
    if(!old||!renamed||old.name===renamed.name)throw Error('无法确认已保存测试的名称变更');
    const expected={...current,pages:current.pages.map(p=>p===old?{...p,name:renamed.name}:p)};
    if(JSON.stringify(draft)!==JSON.stringify(expected))throw Error('重命名不能改变选择、配置或测试归属');
   }else{
    // Removing a routine, or undoing the creation of a measured page, can
    // leave its tables behind. The history panel scopes by these same IDs.
    const tables=ctx.data.artifacts.listMetadata?.({kind:'data.table'});
    if(!Array.isArray(tables))throw Error('无法核对现有测量记录的归属');
    const newRoutine=!current.routines.some(r=>r.id===value.activeRoutineId);
    if(tables.some(meta=>{
     if(!meta.metadata?.dktsScope&&!String(meta.id).startsWith('dkts:kxci:'))return false;
     const scope=acquisition(meta);
     return scope.pageId===value.activeId||newRoutine&&scope.routineId===value.activeRoutineId;
    }))throw Error('新测试或流程的 ID 与已有记录冲突，请先核对工程历史');
   }
   // Recheck at commit, not before an asynchronous host/presence handoff.
   // One synchronous edit, one undo entry, no parallel project store.
   const before=store.snapshot(),origin=owner();
   const past=editHistory.past.slice(),future=editHistory.future.slice();
   if(origin.tabId!==tabId||editRevision!==revision)throw Error('tabId / revision：请重新读取 dkts_device_list');
   creating=true;
   try{
    saveProject(draft,{before});
    if(offlineChange?.input.pageId)for(const drafts of [dcDrafts,timeDrafts,timingDrafts,stressDrafts])drafts.delete(offlineChange.input.pageId);
    render();ctx.status.set(message);
    if(!isCurrent(origin)||editRevision!==revision+1)throw Error('编辑期间工程发生变化');
   }catch(error){
    // Never overwrite a different tab or an intervening editor change.
    if(!isCurrent(origin)||editRevision>revision+1)throw Error('工程已变更，请重读 dkts_device_list 核对，勿重复提交');
    editHistory.past=past;editHistory.future=future;
    try{
     if(offlineChange?.input.pageId)for(const drafts of [dcDrafts,timeDrafts,timingDrafts,stressDrafts])drafts.delete(offlineChange.input.pageId);
     store.set(before,{reason:'create-rollback'});ctx.project.capture();render();
     ctx.ui.edit.changed?.({reason:'create-rollback'});
    }catch{throw Error('无法确认编辑已完整回滚，请核对工程，勿重复提交');}
    throw error;
   }finally{creating=false;}
   scheduleRecoverySave();
  }
  const artifactMetadata=id=>ctx.data.artifacts.listMetadata?.({id})?.[0]||null;
  const acquisition=meta=>({...meta?.acquisition,...meta?.metadata?.acquisition,...meta?.metadata?.dktsRun,...meta?.metadata?.dktsScope});
  const scopeId=s=>ws.plotScope==='page'?s.activeId:ws.plotScope==='routine'?s.activeRoutineId:null;
  function sources(s=state()){
   const imported=ctx.data.sources.list();
   // Files imported for other plugins show here only when the user assigns them to the 4200A.
   const rows=new Map((Array.isArray(imported)?imported:[]).filter(row=>row.assignments?.includes(manifest.id))
    .map(row=>[row.artifactId,row]));
   // Core's source catalog is for file imports. Read native acquisition
   // metadata through the assigned Artifact facade, without copying any rows.
   for(const meta of ctx.data.artifacts.listMetadata?.({kind:'data.table'})||[]){
    if(meta.metadata?.rawInstrumentResponse!==true||!String(meta.id).startsWith('dkts:kxci:'))continue;
    rows.set(meta.id,{artifactId:meta.id,name:meta.name,excluded:meta.metadata.excluded===true,meta});
   }
   // R-20261202-008: a test shows its own type only, a routine its own tests,
   // a device its own routines (records without a known owner stay with devices).
   const known=new Set(s.routines.map(routine=>routine.id));
   const owned=new Set(s.routines.filter(routine=>routine.deviceId===s.activeDeviceId).map(routine=>routine.id));
   // R-20261210-004: a test shows the records of its own family. Pulse I–V (PMU or SMU pulse) and
   // the arbitrary waveform belong to DC testing, so a DC test shows all of them; time sweeps,
   // retention and the others are families of their own.
   const page=s.pages.find(item=>item.id===s.activeId);
   const family=kind=>['iv','transfer','output','dc','pulse'].includes(kind)?'dc':kind;
   const inScope=run=>ws.plotScope==='page'?run.pageId===s.activeId&&(!run.pageKind||family(run.pageKind)===family(page?.kind)):
    ws.plotScope==='routine'?run.routineId===s.activeRoutineId:!known.has(run.routineId)||owned.has(run.routineId);
   return [...rows.values()].filter(row=>row.excluded!==true&&
    inScope(acquisition(row.meta||artifactMetadata(row.artifactId))));
  }
  const tree=uiShell.navigationTree(uiParts,units);
  // R-20261223-005: Core draws the list of a select outside the popover that holds it. Hosts up to DKDS 3.72.94 take
  // a click in that list for a click outside and close the popover, so the same dismissal is done here without it.
  const selectListOf=target=>target?.closest?.('[data-owner="core-select-popup"]')||null;
  const popoverWithBody=(host,spec,bodyGeometry,chrome)=>{
   const own=spec.dismissOnOutside===true&&typeof ctx.ui.dom?.on==='function',stops=[],closed=spec.onClose;
   if(own)spec={...spec,dismissOnOutside:false,onClose:()=>{for(const stop of stops.splice(0))stop?.();closed?.();}};
   const pop=units.popover.create(host,bodyGeometry?{...spec,bodyGeometry}:spec);
   if(own&&pop?.element)stops.push(ctx.ui.dom.on(window,'pointerdown',event=>{
    if(!pop.element.contains(event.target)&&!selectListOf(event.target))pop.close();
   },true),ctx.ui.dom.on(window,'keydown',event=>{
    if(event.key!=='Escape'||selectListOf(event.target))return;
    event.stopPropagation();pop.close();
   },true));
   if(chrome&&pop?.element)units.popover.chrome(pop,chrome);
   return pop;
  };
  const actionPresentation=(action,preset)=>units.action.presentation(action,preset);
  const selectionFit=(field,policy)=>units.field.selectFit(field,policy);
  const fieldColumnLabels=(row,px,scope='nearest')=>{
   if(row)units.field.columnLabels(row,{revealAtOrBelowPx:px,scope});
   return row;
  };
  const panelBodyBox=(body,spec)=>{
   if(body)units.panel.bodyBox(body,spec);
  };
  const panelHeaderChrome=(header,spec)=>{
   if(header?.element)units.header.panelChrome(header,spec);
  };
  const scopedPanelHeader=(panel,host)=>{
   const has=key=>host?.classList?.contains?.(key);
   if(has('dkts-dc-bottom')&&host.closest?.('[data-dkts-dc-editor="sweep"]'))
    panelHeaderChrome(panel.header,{minBlockSizePx:35,paddingBlockPx:4});
   else if((has('dkts-time-workspace')||has('dkts-bias-step-layout'))&&host.closest?.('.dkts-page-editor'))
    panelHeaderChrome(panel.header,{height:35,minHeightPx:35});
  };
  app.plotLod=ctx.modules.require('plotLod');
  Object.assign(app,{selectListOf,panelBodyBox,panelHeaderChrome,scopedPanelHeader,fieldColumnLabels,fieldInlineSize,fieldContainerFit,fieldPresentation,popoverWithBody,model,measurementRuntimeModule,units,ACTIVITY,PAGE,wiringPreferences,instrumentProtection,navigationPreferences,
   templateGroups,userTemplates,tr,t,testIcons,testIconKey,compactTestLabel,compactPageLabel,ICON_SPACER,newTestKinds,testCategories,planOnlyKinds,
   popoverShouldSkip,popoverOpened,popoverClosed,segmentDrafts,targetPlotKeys,historyChoices,historyFilters,
   timingDrafts,dcDrafts,timeDrafts,stressDrafts,fieldIssues,runButtons,hardware,connectionSettings,shutdownWarning,
   localConsentHost,savedStandingSerial,setLocalStandingMeasurement,endStandingMeasurement,
   smuProgressLabel,measurementRuntime,PAGE_TABS,pagePlots,xyName,xyTitle,sweepName,plotLabel,isTargetPlot,frameOptions,testTypeLabel,
   touchNumeric,fsproField,numberField,state,active,saveProject,persist,artifactMetadata,acquisition,scopeId,sources,
   syncInstrumentButtons,patchStore,manifest,tree,actionPresentation,selectionFit});
  for(const name of ['results','edit','connection','run','numericPad','fields','controls','pulse','preview','waveform','mixedTimeline',
   'planCheck','dc','time','settings','plots','history','ordering','navigation','render','editor','update'])
   ctx.modules.require(name+'Panel').attach({ctx,app,late,ws});
  ctx.modules.require('plotLive').attach({ctx,app,late,ws});
  const stopLanguage=language.subscribe(next=>{
   ws.language=next;
   defineConnectionSettings();
   const scroll=ws.parameters.scrollTop;
   render();
   ws.parameters.scrollTop=scroll;
   for(let index=0;index<ws.frameKinds.length;index++)createFramePlot(index);
   ws.updateGraphLanguage();
   if(measurementRuntime.status().connection.phase==='disconnected')showOfflineStatus();
  });
  const instrumentCommands=[
   {id:'dkts-workspace-connect',order:8,label:connectionLabel,
    enabled:instrumentButtonEnabled,
    onInvoke:()=>void connectFromToolbar()},
   {id:'dkts-workspace-scan',order:9,label:()=>tr('端口','Ports'),enabled:instrumentButtonEnabled,
    title:()=>tr('扫描并查看 4200A 实装端口','Scan and view installed 4200A ports'),
    onInvoke:({button}={})=>void scanPorts(button)},
   {id:'dkts-workspace-smu-integration',order:10,label:()=>tr('积分','Integration'),title:()=>tr('SMU 积分档','SMU integration'),enabled:instrumentButtonEnabled,
    onInvoke:({button}={})=>openSmuIntegration(button)},
   {id:'dkts-workspace-protection',order:11,label:()=>tr('保护','Protection'),title:()=>tr('SMU 过压上限与 PMU 连接补偿','SMU overvoltage limit and PMU connection compensation'),enabled:instrumentButtonEnabled,
    onInvoke:({button}={})=>openInstrumentProtection(button)}
  ].map(action=>({variant:'quiet',...action}));
  // A dedicated plugin window (plain DKDS desktop) has no main-window toolbar and
  // refuses the contribution; there the same actions show through the native
  // presenter below instead of stopping the whole workbench.
  const contributeToolbar=spec=>{try{return units.toolbar.contribute(spec);}
   catch(error){if(/Toolbar mount not found/.test(String(error?.message||error)))return null;throw error;}};
  const desktopInstrumentButtons=instrumentCommands.map(action=>contributeToolbar({
   id:action.id,order:action.order,label:action.label(),activity:ACTIVITY,section:'instrument',
   group:'analysis',priority:100,variant:action.variant,onClick:event=>action.onInvoke({button:event.currentTarget})
  }));
  // The native presenter reads the same activity-scoped actions from the SDK.
  // The detached Unit has no workspace geometry or duplicate visible controls.
  const nativeInstrumentCommands=units.toolbar.create(units.layout.create(null,{variant:'identity'}),{
   variant:'ordinary',activity:ACTIVITY,actions:instrumentCommands
  }).actionGroup;
  const runStatusItem=units.status.contribute({
   id:'dkts-run-status',order:1,side:'right',scope:'global',className:'dkts-run-status',
   colorPolicy:'semantic',hidden:true,onClick:()=>void stopOrReviewShutdown()
  });
  let instrumentButtonState='';
  function syncInstrumentButtons(){
   const next=JSON.stringify(instrumentCommands.map(action=>[action.label(),action.enabled?.()]));
   const changed=next!==instrumentButtonState;
   instrumentButtonState=next;
   for(const [index,button] of desktopInstrumentButtons.entries()){
    const action=instrumentCommands[index],label=action.label(),title=action.title?.()||label;
    if(!button||!changed)continue;
    button.textContent=label;
    button.title=title;
    button.setAttribute('aria-label',title);
    button.disabled=action.enabled?.()===false;
   }
   const display=runStatusPresentation();
   runStatusItem.update({label:display.label,title:display.title||display.label,icon:display.phase==='running'?'■':display.phase==='unconfirmed'?'!':'',
    state:display.phase==='unconfirmed'?'error':display.phase==='stopping'?'waiting':display.phase==='stopped'?'done':display.phase,
    hidden:!display.visible,disabled:!display.enabled});
   runStatusItem.element?.setAttribute('data-dkts-run-phase',display.phase);
   if(changed)nativeInstrumentCommands?.update();
  }
  const page=ctx.ui.pages.add({id:'dkts-4200a-page',pageId:PAGE,activity:ACTIVITY,
   label:'4200A',title:'',toolbar:false,html:''});
  (page?.element||page)?.setAttribute?.('data-dkds-fields','compact');
  // The Core SUPER activity bar already identifies this testing workspace.
  // A duplicate Page Header wastes 42px; SUPER hides its import action slot.
  // Keep the DKDS-owned page body, tabs, plotting and status intact.
  const body=units.page.create(page,{variant:'analysis'}).element;
  const container=units.layout.create(body,{variant:'identity'});
  // The workbench never scrolls as a whole (navigation, plots and parameters
  // scroll inside), so it reserves no scrollbar lane and keeps its own 8px
  // right edge instead of Core's extra 12px.
  wb=units.workspace.create(container,{variant:'standard',header:false,
   activity:ACTIVITY,primaryScroll:'contained',primaryEndInset:{mode:'content'}});
  // R-20261212-012 item 7: a plot floated "on the canvas" goes to this workbench's own overlay, so it keeps the
  // workbench surface and the page's layout instead of landing on the app root (black plot, loose header).
  ws.portableLayout=typeof wb?.layout==='function'?wb.layout():null;
  // The plugin composes standard DKDS Units, including in an unmodified DKDS host.
  ws.workspace=units.layout.create(null,{variant:'identity',className:'dkts-workbench'});
  const projectToolbar=units.layout.create(ws.workspace,{variant:'identity',className:'dkts-project-toolbar'});
  ws.projectControls=units.layout.create(projectToolbar,{variant:'identity',className:'dkts-project-controls'});
  const resizePanels=(container,target,id,axis,token,label,limits)=>{
   const handle=units.splitHandle.create(container,{
    axis:axis==='x'?'vertical':'horizontal',className:'dkts-'+id+'-handle'
   });
   handle.setAttribute('data-dkts-resize',id);
   handle.setAttribute('aria-label',label);
   return units.splitPane.adopt({container,target,handle,id,axis,trackToken:'--dkds-unit-'+token,
    layoutOwner:'host',...limits});
  };
  const main=units.layout.create(ws.workspace,{variant:'identity',className:'dkts-main-grid'});
  const projectPanel=units.panel.create(main,{variant:'control-card',
   header:false,sizing:'fill',className:'dkts-project-panel'});
  projectPanel.body?.setAttribute?.('data-dkts-project-body','true');
  ws.nav=units.layout.create(projectPanel.body,{variant:'identity',
   className:'dkts-project-navigation'});
  ws.navigation=units.layout.create(ws.nav,{variant:'stack-compact',className:'dkts-navigation-scroll'});
  ws.librarySection=units.layout.create(ws.nav,{variant:'stack-compact',className:'dkts-library-section'});
  units.layout.treeChrome(main,'rail');
  units.layout.treeChrome(ws.nav,'panel');
  units.layout.treeChrome(ws.navigation,'viewport');
  ws.templateSplit=resizePanels(ws.nav,ws.librarySection,'template','y','template-height',
   tr('调整测试模板高度','Resize test templates'),{defaultSize:258,min:66,max:400,reverse:true});
  const navigationSplit=resizePanels(main,projectPanel.element,'navigation','x','project-width',
   tr('调整工程导航宽度','Resize project navigation'),{defaultSize:270,min:240,max:510,mobileStateScope:true});
  // DKDS owns the drawer surface paint, not plugin CSS.
  ws.projectSurface=uiShell.attach(units,main,projectPanel.element,uiParts);
  // FS-Pro keeps the Page inspector and independent PlotGroup in sibling
  // columns. Selecting a Page never replaces or unmounts the graph surface.
  const work=units.layout.create(main,{variant:'identity',className:'dkts-work-region'});
  work?.setAttribute?.('data-dkts-work','true');
  ws.editor=units.layout.create(work,{variant:'identity',className:'dkts-page-editor'});
  ws.editor?.setAttribute?.('data-dkts-editor','true');
  ws.editorTabs=units.layout.create(ws.editor,{variant:'identity',className:'dkts-editor-tabs'});
  ws.parameters=units.layout.create(ws.editor,{variant:'identity',
   className:'dkts-parameter-content'});
  const plotArea=units.layout.create(work,{variant:'stack-comfortable',
   className:'dkts-project-plot-area',geometry:{display:'flex',flexDirection:'column',
    minWidth:'0',minHeight:'0',flex:'1 1 auto',overflow:'hidden',gap:'0px'}});
  // DKTS-owned markers let Electron validate real frames independently of
  // internal DKDS Unit attribute naming or temporary detached Page views.
  plotArea?.setAttribute?.('data-dkts-view','graph');
  ws.workRegion=work;ws.editorRegion=ws.editor;ws.plotRegion=plotArea;
  // Four independent DKDS PlotView subwindows, each with its own host controls.
  // Never synthesize measurement samples in an offline UI.
  plotsHeading=units.header.create(plotArea,{kind:'panel',
   variant:'content',title:t('绘图区'),meta:'',actionHost:true});
  plotsHeading.element?.setAttribute?.('data-dkts-workspace-heading','true');
  if(plotsHeading.actions)units.layout.apply(plotsHeading.actions,{variant:'identity',geometry:{alignSelf:'center',margin:'0'}});
  const frameTools=units.layout.create(plotsHeading.actions,{variant:'row-wrap',
   className:'dkts-plot-toolbar'});
  syncGraphSettings();
  ws.layoutField=fsproField(frameTools,{kind:'select',label:t('图窗布局'),controlOnly:true,
    attributes:{'aria-label':'图窗布局','title':'图窗布局'},value:ws.frameLayout,
   options:[{value:'1',label:t('单窗口')},{value:'2',label:t('双窗口')},
    {value:'4',label:t('四宫格')}],
   onChange:e=>saveGraphSetting(-1,'count',e.target.value)});
  selectionFit(ws.layoutField,'bounded');
  const groupHost=units.layout.create(plotArea,{variant:'identity',
   className:'dkts-project-plot-group'});
  groupHost?.setAttribute?.('data-dkts-plot-group','four-independent-frames');
  ws.frameGroup=units.plotGroup.create(groupHost,{columns:2,maxColumns:2,responsive:false,density:'compact'});
  ws.historyHost=units.layout.create(plotArea,{variant:'identity',className:'dkts-history'});
  const historySplit=resizePanels(plotArea,ws.historyHost,'history','y','history-height',
   tr('调整历史数据高度','Resize history'),{defaultSize:226,min:64,reserve:220,reverse:true});
  const frameTitles=[1,2,3,4].map(index=>tr('图窗 ','Plot ')+index);
  const graphUpdates=[];
    for(let index=0;index<4;index++){
   const graphic=units.panel.detached({variant:'plot-card',
    header:false,sizing:'fill'});
   ws.frameCards.push(graphic.element);
   graphic.element?.setAttribute?.('data-dkts-plot-frame',String(index+1));
   units.panel.fillColumn(graphic.body,true);
   const graphicHeader=units.header.create(graphic.body,{kind:'plot',
    variant:'plot',title:frameTitles[index],actionHost:true});
   graphicHeader.element?.setAttribute?.('data-dkts-plot-header',String(index+1));
   uiParts.markHeader(graphicHeader.element,'line');
   const frameActions=units.layout.create(graphicHeader.actions,{
    variant:'identity',className:'dkts-frame-actions'});
   const frameKind=units.action.create(frameActions,{
    id:'dkts-frame-kind-'+(index+1),label:()=>ICON_SPACER,
    title:tr('选择 X / Y 数据','Choose X / Y data'),
    menu:true,variant:'quiet',items:()=>frameOptions(state()).map(kind=>({
     id:'kind-'+kind,
     label:(ws.frameKinds[index]===kind?'✓ ':'')+plotLabel(kind),
     onInvoke:()=>saveGraphSetting(index,'kind',kind)
    })).concat([{id:'kind-custom',label:(model.parseXyKind(ws.frameKinds[index])&&!frameOptions(state()).includes(ws.frameKinds[index])?'✓ '+plotLabel(ws.frameKinds[index])+' · ':'')+tr('自选 X / Y…','Choose X / Y…'),
     onInvoke:()=>openAxisPicker(index,frameKind?.element)}])
   });
   const frameData=units.action.create(frameActions,{
    id:'dkts-frame-data-'+(index+1),
    label:()=>ICON_SPACER,title:tr('选择测试记录或导出原始 CSV','Choose a run or export original CSV'),
    menu:true,variant:'quiet',items:()=>frameDataMenu(index)
   });
   ctx.ui.parts.plotIcon(frameKind,'view');
   ctx.ui.parts.plotIcon(frameData,'data');
   graphUpdates.push(()=>{
    if(graphicHeader.title)graphicHeader.title.textContent=tr('图窗 ','Plot ')+(index+1);
    frameKind?.actionGroup?.update?.();
    frameData?.actionGroup?.update?.();
   });
   const plotHost=units.layout.create(graphic.body,{variant:'identity'});
   plotHost?.setAttribute?.('data-dkts-plot-host','true');
   ws.framePlotHosts.push(plotHost);
   const rawHost=units.layout.create(graphic.body,{variant:'scroll-pane'});
   rawHost?.setAttribute?.('data-dkts-raw-host','true');
   ws.frameTableHosts.push(rawHost);
   ws.frameTableEmpty.push(units.emptyState.create(graphic.body,{className:'dkts-frame-raw-empty',
    message:tr('暂无可显示的数据','No data to display')}).element);
   ws.frameTables.push(units.table.mount('dkts-frame-'+(index+1)+'-raw',rawHost,{
    variant:'standard',persistKey:'dkts-frame-'+(index+1)+'-raw',
    appearance:{density:'compact',stripe:'subtle'},columns:[],rows:[]}));
   const view=ws.frameGroup.adoptPlot('dkts-4200a-frame-'+(index+1),graphic.element,{
    variant:'complete',title:frameTitles[index],plot:plotHost,
    header:graphicHeader.element,actionsHost:graphicHeader.actions,
    fileStem:'DKTS_4200A_frame_'+(index+1),images:true,exportImage:({format,fileStem})=>exportFrameImage(index,format,fileStem),copy:true,csv:()=>frameCsv(index),copyText:text=>copyFrameText(text),
    // Home plots use Core-owned available height, not a fixed 2.25:1 aspect
    // ratio that left a second empty-looking band below each plot on tablet.
    placements:['home','left','right','bottom','float','global'],stateVersion:'dkts-native-v5',
    ...(ws.portableLayout?{portableSpec:{layout:ws.portableLayout}}:{})});
   units.plotView.legendChrome(view,'fixed-items');
   // Recreate only the scientific surface when this window changes axes.
   const instance=createFramePlot(index);
   plotViews.push(view);
   if(index===0){plotView=view;plot=instance;}
  }
  ws.updateGraphLanguage=()=>{
   ws.plotRegion?.setAttribute?.('lang',ws.language);
   navigationSplit.handle.setAttribute('aria-label',tr('调整工程导航宽度','Resize project navigation'));
   ws.templateSplit.handle.setAttribute('aria-label',tr('调整测试模板高度','Resize test templates'));
   historySplit.handle.setAttribute('aria-label',tr('调整历史数据高度','Resize history'));
   const s=state(),scope=scopeId(s);
   const owner=s.pages.find(page=>page.id===scope)||s.routines.find(routine=>routine.id===scope);
   if(plotsHeading.title)plotsHeading.title.textContent=owner?(owner.kind?compactPageLabel(owner):owner.name)+' · '+t('绘图区'):t('绘图区');
   if(ws.layoutField?.control){
    ws.layoutField.control.setAttribute('aria-label',t('图窗布局'));
    ws.layoutField.control.title=t('图窗布局');
    for(const [i,key] of ['单窗口','双窗口','四宫格'].entries())
     if(ws.layoutField.control.options?.[i])ws.layoutField.control.options[i].text=t(key);
   }
   for(const update of graphUpdates)update();
   refreshRawTables();
   for(const plot of ws.plots)plot?.requestRender?.('language');
  };
  ws.updateGraphLanguage();
  applyFrameLayout();
  refreshRawTables();
  wb.compose({primary:{id:'main',label:t('测试工程'),
   presentationRole:'scientific-primary',scroll:'contained',
   titlePolicy:'host-only',mainNode:ws.workspace},primes:[],subs:[]});
  ctx.ui.topWorkspace.register({id:ACTIVITY,activity:ACTIVITY,
   label:'4200A',icon:'▦',layout:{mode:'native',
    root:{selector:'#'+PAGE+' '+ctx.ui.parts.part('plugin-workspace')},
    primary:{id:'main',role:'analysis-primary',
     presentationRole:'scientific-primary',priority:100,collapsible:false},
    prime:[],sub:[]}});
  const off=ctx.events?.on?.('data:artifacts-changed',refreshData);
  // The editor must show the restored project, not what was open before it.
  function dropDrafts(){
   for(const drafts of [dcDrafts,timeDrafts,timingDrafts,stressDrafts,fieldIssues,segmentDrafts])drafts.clear();
   ws.sweepIssue=null;
   ws.editorPlan=null;
  }
  const offProjectRestore=store.subscribe?.((_,meta)=>{
   // A tab-local optimistic edit guard only. Undo/redo also invalidate old requests.
   editRevision++;
   aiWorkflow.observePairedOwner?.();
   aiWorkflow.invalidateSimulation?.();
   if(['project-restore','project-reset'].includes(meta?.reason))aiWorkflow.invalidateAuthorization?.();
   if(!['project-restore','project-reset','undo','redo'].includes(meta?.reason))return;
   // Another project is open now: its edits start a new history.
   if(meta.reason!=='undo'&&meta.reason!=='redo'){editHistory.past.length=0;editHistory.future.length=0;ctx.ui.edit?.changed?.({reason:meta.reason});}
   ws.routineSettings?.close();dropDrafts();
   if((startup||stagedActivation)&&ctx.project?.current?.())render();
  });
  const restoreProjectResults=()=>ctx.ui.dom?.frame?.(()=>{
   if(measurementRuntime.hotUpdateHeld())return;
   aiWorkflow.flush();
   measurementRuntime.flushPendingResults();
   retryPairedPublications();
  });
  const stopListening=[];
  const listen=(name,handler)=>stopListening.push(ctx.ui.dom?.on?.(window,name,handler));
  listen('dkds:project-changed',restoreProjectResults);
  listen('resize',updateEditorLayout);
  listen('resize',applyFrameLayout);
  // Workspace recovery (R-20261201-006): an unsaved DKDS project lives only in
  // memory, so keep the DKTS state and the raw input of each publication in
  // IndexedDB and restore them when the app starts on a fresh project.
  const recoveryModule=ctx.modules.require('workspaceRecovery').attach(ctx.recovery);
  // Optional private native challenge registry. Binding itself is a local
  // registration only: no journal scan, request, measurement or data write.
  let pairedArchiveMount=null,pairedArchiveBinding=null,pairedArchiveDisposing=false;
  async function bindPairedArchiveMount(){
   if(pairedArchiveDisposing||pairedArchiveMount||pairedArchiveBinding||!journal)return;
   try{
    if(ctx.runtime?.hotUpdateStaged===true)return;
    const sdk=ctx.runtime?.pairedArchiveRecovery;if(typeof sdk?.bind!=='function')return;
    const module=ctx.modules.require('pairedArchiveRecovery');
    const verify=module.createOriginalArchiveVerifier({ctx,journal,bucket:JOURNAL_SCOPE,data:measurementData,recovery:recoveryModule,
     timePolicy:ctx.modules.require('pairedSmuTimePolicy'),parseSystemValues:ctx.modules.require('dkts-kxci-measurement').parseSystemValues});
    const pending=module.bindOriginalArchiveRecovery({ctx,verify,recovery:recoveryModule,sdk});
    pairedArchiveBinding=pending;
    const mounted=await pending;
    if(typeof mounted?.dispose==='function'){
     if(pairedArchiveDisposing){try{void Promise.resolve(mounted.dispose()).catch(()=>{});}catch{}}
     else pairedArchiveMount=mounted;
    }
   }catch{/* Absent/closed private registry is not an instrument or startup failure. */}
   finally{pairedArchiveBinding=null;}
  }
  const stopPairedArchiveReady=ctx.ui.dom?.on?.(window,'dkds:paired-routine-mount-ready',()=>{void bindPairedArchiveMount();});
  void bindPairedArchiveMount();
  let recoveryStorage=null;
  function initializeRecovery(){
   recoveryStorage=recoveryModule?.indexedDbStorage?.(globalThis.indexedDB);
   recovery=recoveryStorage?recoveryModule.create(recoveryStorage):null;
   app.recoveryCapabilities=Object.freeze({deferred:typeof recovery?.loadDeferred==='function'});
  }
  if(!stagedActivation)initializeRecovery();
  else app.recoveryCapabilities=Object.freeze({deferred:false});
  const recoveryLog=error=>console.warn('DKTS recovery',error);
  const dktsArtifactIds=()=>(ctx.data.artifacts.listMetadata?.()||[]).map(row=>String(row?.id||'')).filter(id=>id.startsWith('dkts:kxci:'));
  const freshWorkspace=()=>JSON.stringify(state())===JSON.stringify(model.validate(model.initial()))&&!dktsArtifactIds().length&&!benchEvidence.reports(ctx.data.artifacts).length&&aiWorkflow.recoveryJournalEmpty();
  function saveRecoverySnapshot(){
   if(!recovery||!recoveryReady||measurementRuntime.hotUpdateHeld())return;
   // An empty new project (fresh launch, "+" tab) must not replace the last
   // unsaved work in the snapshot.
   if(freshWorkspace())return;
   hotRecoveryWrites++;
   try{recovery.saveSnapshot(recoverySnapshot()).then(()=>recovery.prune()).catch(recoveryLog).finally(()=>{hotRecoveryWrites--;});}
   catch(error){hotRecoveryWrites--;recoveryLog(error);}
  }
  function scheduleRecoverySave(){
   // Defer snapshot scheduling until a synchronous create either commits or rolls back.
   if(creating||!recovery||!recoveryReady||measurementRuntime.hotUpdateHeld())return;
   cancelRecoverySave?.();
   cancelRecoverySave=ctx.ui.dom?.timeout?.(()=>{cancelRecoverySave=null;saveRecoverySnapshot();},800)||null;
   if(!cancelRecoverySave)saveRecoverySnapshot();
  }
  const owner=()=>recoveryModule.owner(ctx.project);
  const isCurrent=origin=>recoveryModule.current(ctx.project,origin);
  Object.assign(app,{owner,isCurrent});
  const recoverySnapshot=()=>recoveryModule.snapshotWithWorkflow({state:state(),artifactIds:dktsArtifactIds(),projectId:owner().projectId},
   aiWorkflow.recoveryJournalEmpty()?null:aiWorkflow.recoveryJournal());
  // The paired controller has the exact captured original owner and detailed
  // terminal row. A different mounted project cannot stand in for it; the
  // Core recovery queue copies this snapshot at invocation and uses strict
  // serialized IDB writes, so older snapshots cannot overtake this commit.
  async function persistPairedHistory({projectId,owner:originalOwner,row}){
   if(!recovery||!recoveryReady||!originalOwner||ctx.project.current?.()!==originalOwner||owner().projectId!==projectId||
      row?.source!=='paired-selected-routine'||row.publicationDeferred)return false;
   const snapshot=recoverySnapshot(),workflow=recoveryModule.splitWorkflowSnapshot(snapshot).workflow;
   const exact=workflow?.runs?.find(run=>run.id===row.id);
   if(!exact||!Object.keys(row).every(key=>JSON.stringify(exact[key])===JSON.stringify(row[key]))||
      !(row.artifactIds||[]).every(id=>snapshot.artifactIds.includes(id)))return false;
   hotRecoveryWrites++;
   try{
    const saved=await recovery.saveSnapshot(snapshot);
    return saved?.projectId===projectId&&JSON.stringify(saved.artifactIds)===JSON.stringify(snapshot.artifactIds);
   }catch(error){recoveryLog(error);return false;}
   finally{hotRecoveryWrites--;}
  }

  function pairedPublication(runId){
   const tracked=pairedRunOrigins.get(runId);
   return tracked&&tracked.control===pairedRunControl&&tracked.control.ownsRun(runId)===true?tracked:null;
  }
  function matchPairedOrigin(tracked,origin){
   const expected=tracked?.origin;
   return !!expected&&origin?.projectId===expected.projectId&&origin.tabId===expected.tabId&&origin.history===expected.history;
  }
  function finishPairedPublication(runId,tracked,rows,proof){
   if(pairedPublication(runId)!==tracked||!Number.isSafeInteger(rows)||rows<0||
      !Array.isArray(proof?.artifactIds)||!journal||!recovery)return false;
   if(rows===0?proof.artifactIds.length!==0:proof.artifactIds.length===0)return false;
   if(aiWorkflow?.publicationSettled?.({runId,projectId:tracked.origin.projectId,rows,artifactIds:[...proof.artifactIds]})!==true)return false;
   // The original storage receipt is durable. Native archive ACK may still
   // be pending inside the paired controller; never forge that ACK here.
   pairedRunOrigins.delete(runId);sessionRuns.delete(runId);return true;
  }
  async function persistPublication({result,published,kind},origin,interrupted=false){
   if(!recoveryReady&&startup)await startup;
   if(!recoveryReady)throw Error('Workspace recovery not ready; journal kept');
   const tracked=pairedPublication(result.runId);
   if(pairedRunControl?.ownsRun(result.runId)===true&&(!tracked||!matchPairedOrigin(tracked,origin)||!journal||!recovery))
    throw Error('Original paired publication owner not attested; journal kept');
   const proof=await recoveryModule.persist({ctx,recovery,journal,bucket:JOURNAL_SCOPE,origin,
    result,kind,published,snapshot:recoverySnapshot,interrupted});
   if(tracked){
    if(!finishPairedPublication(result.runId,tracked,result.rows.length,proof))
     throw Error('Original paired publication receipt pending; journal kept');
   }else sessionRuns.delete(result.runId);
   recovery.prune().catch(recoveryLog);
   return proof;
  }
  function persistPairedTracked(runId,tracked){
   if(!tracked||pairedPublication(runId)!==tracked||tracked.writing||!tracked.pending||!isCurrent(tracked.origin)||
      !journal||!recovery||!recoveryReady||measurementRuntime.hotUpdateHeld())return;
   const pending=tracked.pending;tracked.writing=true;hotRecoveryWrites++;
   void (async()=>{
    if(pending.kind==='empty'){
     // Zero acquired rows are not a fake table. The recovery module verifies
     // the original actual durable terminal journal record and reads it back.
     const proof=await recoveryModule.persistEmptyTerminal({ctx,journal,bucket:JOURNAL_SCOPE,origin:tracked.origin,runId,
      state:pending.state,shutdown:pending.shutdown});
     if(!finishPairedPublication(runId,tracked,0,proof))throw Error('Original paired empty terminal receipt pending; journal kept');
    }else await persistPublication(pending.entry,tracked.origin);
   })().catch(error=>{
    recoveryLog(error);
    if(isCurrent(tracked.origin)&&!measurementRuntime.status().shutdownUnknown)
     ctx.status.set(tr('恢复副本未确认，请保存工程：','Recovery copy not confirmed. Save the project: ')+String(error?.message||error));
   }).finally(()=>{tracked.writing=false;hotRecoveryWrites--;});
  }
  function retryPairedPublications(){
   // Only user returning to the exact original project retries a pending
   // receipt. No automatic tab switch, no writes to a different project.
   for(const [runId,tracked] of pairedRunOrigins)persistPairedTracked(runId,tracked);
  }
  function recordPairedEmptyTerminal(update){
   const runId=update?.runId,tracked=pairedPublication(runId);
   if(!tracked||update.rows!==0||update.journalError!==''||update.publishError||!update.run||
      !['completed','stopped','failed'].includes(update.run.state)||typeof update.run.shutdown!=='string'||!update.run.shutdown)return;
   // Only the successful monitor path supplies the exact empty journalError
   // field. An exception/absent field never establishes a zero-row receipt.
   if(!tracked.pending)tracked.pending={kind:'empty',state:update.run.state,shutdown:update.run.shutdown};
   persistPairedTracked(runId,tracked);
  }
  function recordPublication(entry){
   // The runtime does not wait for storage. Never treat publication in RAM
   // as a durable receipt. A failed write leaves the raw journal pending.
   if(!recovery&&!journal)return;
   const runId=entry?.result?.runId,tracked=pairedPublication(runId);
   if(pairedRunControl?.ownsRun(runId)===true){
    if(!tracked)return; // No safe original owner: keep actual journal only.
    if(!tracked.pending)tracked.pending={kind:'rows',entry};
    persistPairedTracked(runId,tracked);return;
   }
   const origin=owner();
   hotRecoveryWrites++;
   void persistPublication(entry,origin).catch(error=>{
    recoveryLog(error);
    if(isCurrent(origin)&&!measurementRuntime.status().shutdownUnknown)
     ctx.status.set(tr('恢复副本未确认，请保存工程：','Recovery copy not confirmed. Save the project: ')+String(error?.message||error));
   }).finally(()=>{hotRecoveryWrites--;});
  }
  async function restoreWorkspace(generation,retry){
   const original=owner(),controller=new AbortController(),job={scope:original,controller,generation};
   const yieldFrame=()=>new Promise(resolve=>{
    const signal=controller.signal;
    if(signal.aborted||typeof ctx.ui.dom?.timeout!=='function'){resolve();return;}
    let cancel=null;
    const finish=()=>{
     signal.removeEventListener('abort',finish);cancel?.();resolve();
    };
    signal.addEventListener('abort',finish,{once:true});
    cancel=ctx.ui.dom.timeout(finish,0);
   });
   let rendered=false;
   const showWorkspace=()=>{
    if(rendered||!ctx.project?.current?.())return;
    render();refreshData();rendered=true;
   };
   const current=()=>{
    if(recoveryStopped||generation!==recoveryGeneration||controller.signal.aborted||!job.scope||!isCurrent(job.scope)){
     const error=Error('Project switched during history restore; original data kept');error.code='DKTS_RECOVERY_OWNER_CHANGED';throw error;
    }
   };
   if(!recovery){showWorkspace();return 'unavailable';}
   activeRecovery=job;
   try{
    // After an aborted startup we must establish whether a durable prior
    // snapshot exists even if the newly selected project is nonempty. Never
    // restore a different project's crash data into a newly selected tab.
    const saved=!freshWorkspace()&&!retry?null:await (typeof recovery.loadDeferred==='function'?recovery.loadDeferred():recovery.load());
    current();
    if(saved&&retry&&(!freshWorkspace()||(!recoveryRetryOrigin||!isCurrent(recoveryRetryOrigin))&&(!saved.projectId||saved.projectId!==original.projectId))){
     recoveryPendingOtherProject=true;recoveryPendingOwner=original;showWorkspace();return 'pending-other';
    }
    recoveryPendingOtherProject=false;recoveryPendingOwner=null;
    if(saved){
     if(!freshWorkspace())throw Error('Project changed while loading recovery');
     const {settings,workflow}=recoveryModule.splitWorkflowSnapshot(saved);
     const restored=model.validate(settings),restoredWorkflow=workflow===null?null:aiWorkflow.validateRecoveryJournal(workflow);
     // Only the preview uses restored settings. The Core document stays
     // completely unchanged and any ordinary Save or close-save sees it.
     showWorkspace();
     const preview=units.panel.create(ws.workspace,{variant:'headed',sizing:'content',
      title:tr('恢复预览（尚未载入工程）','Recovery preview (not loaded into the project)')});
     ws.workspace?.prepend?.(preview.element);
     preview.element?.setAttribute?.('data-dkts-recovery-preview','true');
     units.note.create(preview.body,{variant:'meta',text:tr('正在校验历史记录。此预览不会保存到工程。','Checking history. This preview is not saved into the project.')});
     const activePage=restored.pages.find(page=>page.id===restored.activeId);
     if(activePage)units.note.create(preview.body,{variant:'meta',text:activePage.name+' · '+activePage.testType});
     const names=restored.pages.slice(0,5).map(page=>page.name).join(' · ');
     units.note.create(preview.body,{variant:'meta',text:names+(restored.pages.length>5?' …':'')});
     units.note.create(preview.body,{variant:'meta',text:Object.entries(restored.portMapping).map(([id,port])=>id+' / '+port).join(' · ')});
     job.preview=preview.element;
     const staged=recoveryModule.stageWorkspace(ctx);
     await yieldFrame();
     current();
     let runs=0;
     const loadingLabel=()=>tr('正在后台加载历史数据','Loading history in the background')+
      (ws.historyLoading?.total?' '+ws.historyLoading.done+' / '+ws.historyLoading.total:'');
     if(saved.artifactIds.length){ws.historyLoading={done:0,total:0};ctx.status.set(loadingLabel());}
     try{
      const history=typeof saved.loadHistory==='function'?await saved.loadHistory({signal:controller.signal}):saved.runs;
      current();
      if(!Array.isArray(history))throw Error('Recovery history is unreadable');
      const remaining=new Set(saved.artifactIds);
      if(history.length){ws.historyLoading={done:0,total:history.length};ctx.status.set(loadingLabel());}
      let slice=Date.now();
      const stamp=run=>Date.parse(run.result?.startedAt||run.result?.finishedAt||'')||0;
      for(const run of history.slice().sort((a,b)=>stamp(b)-stamp(a))){
       if(Date.now()-slice>=8){await yieldFrame();slice=Date.now();}
       current();
       const {published}=recoveryModule.restoreTables(staged.staged,measurementData,run.result,
        {write:true,kind:run.kind,expectedArtifactIds:run.artifactIds,checkCurrent:current});
       if(run.result.benchEvidence)benchEvidence.publish(staged.staged,run.result.benchEvidence,
        (published?.artifacts||[published]).map(a=>a?.artifactId),{capture:false});
       for(const id of run.artifactIds)remaining.delete(id);
       runs++;
       ws.historyLoading.done++;
       if(runs%16===0)ctx.status.set(loadingLabel());
      }
      if(remaining.size)throw Error('Recovery snapshot has unretained artifact references; original data kept');
     }finally{ws.historyLoading=null;}
     current();
     if(!freshWorkspace())throw Error('Project changed during recovery preview; original data kept');
     const before=state(),beforeWorkflow=restoredWorkflow===null?null:aiWorkflow.recoveryJournal();
     // Commit only after the full candidate and its annotations have passed.
     // Scope identity changes once and never leaks into the preview document.
     const rebind=fn=>{
      if(!saved.projectId||saved.projectId===original.projectId)return fn();
      if(typeof ctx.project?.withRestoredIdentity!=='function')
       throw Error('This Core cannot atomically restore this separate project; original data kept');
      const committed=ctx.project.withRestoredIdentity(saved.projectId,original.tabId,()=>{
       job.scope=owner();
       if(job.scope.tabId!==original.tabId||(original.history&&job.scope.history!==original.history))
        throw Error('Recovery tab changed');
       return fn();
      });
      if(!committed)throw Error('Recovery project identity not available');
      return true;
     };
     try{
      staged.commit({check:current,withIdentity:rebind,applyState:()=>{store.patch(restored);if(restoredWorkflow!==null)aiWorkflow.restoreRecoveryJournal(restoredWorkflow);},
       rollbackState:()=>{store.patch(before);if(beforeWorkflow!==null)aiWorkflow.restoreRecoveryJournal(beforeWorkflow);}});
     }catch(error){job.scope=original;throw error;}
     dropDrafts();
     job.preview?.remove?.();job.preview=null;
     render();refreshData();
     ctx.project.capture?.();
     ctx.status.set(tr('已恢复上次未保存的工程：','Restored the last unsaved project: ')+restored.pages.length+
      tr(' 个测试页，',' tests, ')+runs+tr(' 条测量记录。',' measurement records.'));
    }else showWorkspace();
    current();
    recoveryReady=true;return 'ready';
   }catch(error){
    // Only our explicit owner-change cancellation or the matching abort
    // signal is retryable. A real storage/restore error stays failed, even
    // if the user happens to switch tabs concurrently.
    if(error?.code==='DKTS_RECOVERY_OWNER_CHANGED'||(controller.signal.aborted&&error?.name==='AbortError'))return 'cancelled';
    recoveryFailed=true;
    recoveryLog(error);
    if(!controller.signal.aborted&&job.scope&&isCurrent(job.scope)){
     showWorkspace();
     ctx.status.set(tr('工程恢复数据读取失败，本次不会覆盖：','Recovery data unreadable; it will not be overwritten: ')+String(error?.message||error));
    }
    return 'failed';
   }finally{job.preview?.remove?.();if(activeRecovery===job)activeRecovery=null;}
  }
  function patchStore(value){store.patch(value);scheduleRecoverySave();}
  listen('dkds:project-changed',()=>scheduleRecoverySave());
  // R-20261209-041: a project closed without saving is gone; never bring it back on the next start.
  listen('dkds:project-closed',event=>{
   if(measurementRuntime.hotUpdateHeld()||!recovery||event?.detail?.saved)return;
   if(!recoveryReady){
    if(activeRecovery?.scope&&(!isCurrent(activeRecovery.scope)||event?.detail?.id===activeRecovery.scope.tabId))
     activeRecovery.controller.abort();
    return;
   }
   cancelRecoverySave?.();cancelRecoverySave=null;
   const current=!freshWorkspace()?recoverySnapshot():null;
   recoveryModule.forgetProject(recovery,recoveryStorage,current).catch(recoveryLog);
  });
  // Journal recovery is data-only: never resend a plan or touch an instrument.
  const deferredRuns=new Set();
  let offerQueue=Promise.resolve(),lastOffered=null;
  const eligible=run=>recoveryModule.pendingHere(run,measurementRuntime.status(),sessionRuns);
  async function offerInterruptedRuns(){
   if(!journal||!recoveryReady)return;
   const original=owner();
   if(lastOffered&&isCurrent(lastOffered))return;
   lastOffered=original;
   try{
    const pending=await journal.listPending(JOURNAL_SCOPE);
    await journal.pruneArchived(JOURNAL_SCOPE,Date.now()-7*864e5).catch(recoveryLog);
    let imported=0,rows=0,waiting=0;const failures=[];
    for(const entry of pending){
     if(!isCurrent(original))break;
     if(!eligible(entry)||deferredRuns.has(entry.runId))continue;
     // The same name is never proof of project identity. Old journals without
     // a persistent ID require an explicit, per-run destination confirmation.
     const other=entry.ownerProjectId&&entry.ownerProjectId!==original.projectId;
     const reclaim=other&&freshWorkspace()&&typeof ctx.project?.restoreIdentity==='function';
     if(other&&!reclaim){waiting++;continue;}
     try{
      const run=await journal.recover(JOURNAL_SCOPE,entry.runId);
      if(!isCurrent(original)||!eligible(run))continue;
      const result=recoveryModule.recoveredResult(run),kind=result.scope?.routineSequence?'sequence':'run';
      const base='dkts:kxci:'+run.runId;
      const present=dktsArtifactIds().some(id=>id===base||id.startsWith(base+'-'));
      // A crash may occur between the durable snapshot and archive. Reconcile
      // only after verifying ALL expected tables, including their numeric data.
      let replay=present&&run.ownerProjectId&&!other?recoveryModule.restoreTables(ctx,measurementData,result):null;
      if(!replay){
       const name=run.projectName||tr('未命名工程','Untitled project');
       const unknown=!run.final||['unconfirmed','unknown'].includes(run.final.shutdown);
       const confirmed=await ctx.ui.dialogs.confirm({title:tr('待恢复的测量记录','Pending measurement recovery'),
        message:name+' · '+measurementData.localStamp(run.startedAt)+' · '+run.cursor+tr(' 点原始数据。',' raw points. ')+
         (reclaim?tr('在空白标签恢复原工程身份并导入缺失数据？','Restore the original project identity in this empty tab and import missing tables?'):
          tr('只将缺失的数据表导入当前工程？','Import only missing tables into this project?'))+
         (unknown?tr('仪器输出关断未确认，请先到仪器旁确认。',' Instrument shutdown was not confirmed. Check the instrument first.'):''),
        detail:tr('仅导入已采集的原始数据，不重跑测量；选「以后再说」则下次启动再问。','Only acquired data is imported. Nothing is re-run. Later asks again at next startup.'),
        confirmLabel:tr('导入','Import'),cancelLabel:tr('以后再说','Later')});
       if(!isCurrent(original)||!eligible(run))continue;
       if(!confirmed){deferredRuns.add(run.runId);continue;}
       if(reclaim){
        if(!freshWorkspace()||!ctx.project.restoreIdentity(run.ownerProjectId,original.tabId))throw Error('Open the originating project first');
        original.projectId=run.ownerProjectId;
        if(!isCurrent(original))throw Error('Project changed while restoring identity');
       }
       replay=recoveryModule.restoreTables(ctx,measurementData,result,{write:true});
      }
      if(result.benchEvidence)try{
       const target=measurementData.pairedRunId(result.runId)?measurementData.appendOnlyContext(ctx,()=>isCurrent(original)):ctx;
       benchEvidence.publish(target,result.benchEvidence,(replay.published?.artifacts||[replay.published]).map(a=>a?.artifactId),{capture:false});
      }catch(error){recoveryLog(error);}
      if(replay.inserted){ctx.project.capture?.();refreshData();}
      await persistPublication({result,kind,published:replay.published},original,!run.final);
      if(replay.inserted){imported++;rows+=run.rows.length;}
     }catch(error){failures.push(entry.runId+': '+String(error?.message||error));}
    }
    if((imported||failures.length||waiting)&&isCurrent(original)&&!measurementRuntime.status().shutdownUnknown){
     ctx.status.set(tr('已恢复 ','Recovered ')+imported+tr(' 次测量，共 ',' runs covering ')+rows+tr(' 点',' points')+
      (waiting?tr('；请打开原工程，待恢复记录数：','; open originating project for pending runs: ')+waiting:'')+
      (failures.length?tr('；未完成，日志已保留：','; incomplete, journal retained: ')+failures.join('；'):''));
    }
   }catch(error){
    recoveryLog(error);
    ctx.status.set(tr('断电恢复日志读取失败：','Crash-recovery journal unreadable: ')+String(error?.message||error));
   }
  }
  const checkJournal=()=>{
   if(measurementRuntime.hotUpdateHeld())return;
   hotJournalOffers++;
   offerQueue=offerQueue.then(offerInterruptedRuns).catch(recoveryLog).finally(()=>{hotJournalOffers--;});
  };
  // Core activates plugins before it creates and mounts the first tab. Wait
  // for that tab before capturing the identity used across recovery.load().
  // A plugin enabled later already has a tab and can start immediately.
  function startRecovery(){
   if(recoveryStopped||measurementRuntime.hotUpdateStaged()||startup||recoveryFailed||!ctx.project?.current?.()||recoveryPendingOwner&&isCurrent(recoveryPendingOwner))return;
   const generation=++recoveryGeneration,retry=recoveryRetry,origin=owner();
   const job=restoreWorkspace(generation,retry);startup=job;
   void job.then(result=>{
    if(recoveryStopped||generation!==recoveryGeneration||startup!==job)return;
    if(result==='cancelled'){
     startup=null;recoveryRetry=true;if(!recoveryRetryOrigin)recoveryRetryOrigin=origin;
     // The previous job has fully removed its staging preview before the
     // new owner starts. No two recovery jobs can overlap.
     startRecovery();
    }else if(result==='pending-other'){
     startup=null;recoveryRetry=true; // wait for an actual project change
    }else if(result==='ready'){
     recoveryRetry=false;recoveryRetryOrigin=null;checkJournal();
    }
   }).catch(error=>{
    if(recoveryStopped||generation!==recoveryGeneration||startup!==job)return;
    recoveryFailed=true;recoveryLog(error);
   });
  }
  listen('dkds:project-changed',()=>{
   if(!startup)startRecovery();
   else if(activeRecovery?.scope&&!isCurrent(activeRecovery.scope))activeRecovery.controller.abort();
   else if(recoveryReady)checkJournal();
  });
  startRecovery();
  function showOfflineStatus(){ctx.status.set(tr('DK Test Studio · 4200A 离线','DK Test Studio · 4200A offline'));}
  const isInstrumentSession=(session,saved)=>session&&!session.owner&&
   (Number(session.settings.port)===1225||
    (saved.host&&sameHost(session.settings.host,saved.host)&&Number(session.settings.port)===Number(saved.port)));
  const offTcp=ctx.events?.on?.('communication:interactive-tcp',({event,session})=>{
   if(measurementRuntime.hotUpdateHeld())return;
   if(event==='opened'&&isInstrumentSession(session,connectionSettings.get()))void updateInstrument({session});
   if(event==='disconnect-requested'&&session?.owner===manifest.id)void disconnectInstrument();
  });
  const stopConnectionCheck=ctx.ui.dom?.interval?.(()=>{
   if(!measurementRuntime.hotUpdateHeld()&&instrumentIdle()&&!ws.runConfirmationPending)void measurementRuntime.checkConnection();
  },15000);
  // In-app plugin updates. GitHub Pages serves the channel with CORS (release
  // asset downloads do not), see tools/publish-plugin-channel.cjs. Nothing is
  // installed without confirmation.
  // Browser previews have the public packages facade but no installer.
  // Do not schedule an external lookup while using the offline workbench.
  const canCheckPluginUpdate=()=>{
   const native=ctx.packages.officialDktsUpdate;
   return typeof native?.check==='function'&&typeof native?.install==='function'||typeof fetch==='function'&&typeof pluginInstaller()==='function';
  };
  const pluginUpdatesEnabled=!ctx.runtime?.isWebClient;
  // Native signed facade is owner-scoped and may only appear after Core
  // registers the active instance. Resolve it at callback time, not boot.
  const cancelFirstPluginCheck=pluginUpdatesEnabled?ctx.ui.dom?.timeout?.(()=>{if(!measurementRuntime.hotUpdateHeld()&&canCheckPluginUpdate())void checkPluginUpdate();},8000):null;
  const stopPluginUpdateCheck=pluginUpdatesEnabled?ctx.ui.dom?.interval?.(()=>{if(!measurementRuntime.hotUpdateHeld()&&instrumentIdle()&&canCheckPluginUpdate())void checkPluginUpdate();},30*60*1000):null;
  // R-20261209-023: 「检查更新」 on this plugin's card in DKDS Plugin Manager (hosts that show card actions).
  if(pluginUpdatesEnabled)ctx.registry?.add?.('ui.pluginManagerActions','check-update',{
   label:tr('检查更新','Check for updates'),
   onInvoke:()=>{if(measurementRuntime.hotUpdateHeld())return false;if(canCheckPluginUpdate())return checkPluginUpdate({manual:true});ctx.status.set(tr('当前宿主不支持插件更新','This host does not support plugin updates'));}});
  async function restoreInstrument(){
   try{
    const session=await measurementRuntime.currentTcp(),saved=connectionSettings.get();
    if(measurementRuntime.hotUpdateHeld())return;
    if(isInstrumentSession(session,saved))await updateInstrument({session});
    else if(!session&&saved.host&&saved.autoReconnect)await updateInstrument({settings:saved});
    else if(instrumentIdle()&&measurementRuntime.status().connection.phase==='disconnected')showOfflineStatus();
   }catch(error){ctx.status.set(String(error.message||error));}
  }
  function beforeUnload(event){
   const {run,runId,saving,shutdownUnknown}=measurementRuntime.status();
   // A genuinely unopened candidate carries no run ownership. But a live
   // candidate may lose its native marker after actual acquisition began;
   // do not skip the ordinary emergency-stop/unknown-shutdown path then.
   if((measurementRuntime.hotUpdateStaged()||measurementRuntime.hotUpdateTransportProtected?.())&&!run.running&&!saving&&!runId)return;
   if(!run.running&&!saving&&!shutdownUnknown)return;
   measurementRuntime.stop();
   event.preventDefault();
   event.returnValue='';
  }
  const EXIT_EVENTS=['dkds:prepare-to-close','dkts:prepare-to-close'];
  function prepareToExit(event){
   const {run,runId,saving}=measurementRuntime.status();
   if((measurementRuntime.hotUpdateStaged()||measurementRuntime.hotUpdateTransportProtected?.())&&!run.running&&!saving&&!runId)return;
   event.detail?.waitUntil?.(measurementRuntime.prepareToClose());
  }
  listen('beforeunload',beforeUnload);
  // Hosts up to V0.3.65 send the second name; a host sends only one that is answered.
  for(const name of EXIT_EVENTS)listen(name,prepareToExit);
  if(!stagedActivation){
   if(measurementRuntime.status().shutdownUnknown)ctx.status.set(shutdownWarning());
   else void restoreInstrument();
  }
  // The host must freeze this owner's UI/commands, then capture its existing
  // project slice and artifact references; this hook is not an activation or
  // teardown probe. The candidate must not run restoreInstrument while staged.
  // Rendering an editor creates a cache of the saved settings even when
  // it is hidden. Presence of that cache is not evidence of an unsaved edit.
  // Compare exact canonical content; never clear, transfer or rewrite drafts.
  function hotUpdateDraftsDirty(project,drafts){
   const pages=new Map((project?.pages||[]).map(page=>[page.id,page]));
   function canonical(value){
    const seen=new Set();
    function encode(v){
     if(v===null||typeof v==='string'||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v))return JSON.stringify(v);
     if(!v||typeof v!=='object'||seen.has(v)||(!Array.isArray(v)&&![Object.prototype,null].includes(Object.getPrototypeOf(v))))throw Error('Unsafe draft');
     seen.add(v);let out;
     if(Array.isArray(v)){const rows=[];for(let i=0;i<v.length;i++){if(!Object.hasOwn(v,i))throw Error('Sparse draft');rows.push(encode(v[i]));}out='['+rows.join(',')+']';}
     else out='{'+Object.keys(v).sort().map(k=>{const d=Object.getOwnPropertyDescriptor(v,k);if(!d||!Object.hasOwn(d,'value'))throw Error('Unsafe draft');return JSON.stringify(k)+':'+encode(d.value);}).join(',')+'}';
     seen.delete(v);return out;
    }
    return encode(value);
   }
   try{
    for(const [map,key,wrapped] of [[drafts.dc,'dc',true],[drafts.time,'timing',true],[drafts.timing,'timing',true],[drafts.stress,'stress',false]]){
     for(const [id,draft] of map){
      const page=pages.get(id),saved=page?.[key],value=wrapped?draft?.settings:draft;
      if(saved==null||value==null||canonical(saved)!==canonical(value))return true;
      if(wrapped&&(draft.legacyPending||draft.pmuTimingIssue||Object.keys(draft.legacyRanges||{}).length))return true;
      if(map===drafts.time&&((draft.turn||0)!==(page.timeline?.turn||0)||Boolean(draft.listPulse)!==(page.template==='smu-list-pulse')))return true;
     }
    }
    for(const issues of [drafts.field,drafts.segment])for(const [id,rows] of issues){
     if(!pages.has(id)||!rows||typeof rows.size!=='number'||rows.size>0)return true;
    }
    return false;
   }catch{return true;}
  }
  const hotSession=()=>{try{return globalThis.sessionStorage;}catch{return null;}};
  const editScope=()=>{const {projectId,tabId}=owner();return {projectId,tabId,content:editContent(state())};};
  function hotUpdateRefusal(request){
   const current=owner(),defer=reason=>({ready:false,reason});
   const field=ws.editorRegion?.ownerDocument?.activeElement;
   if(!request||request.pluginId!==manifest.id||request.version!==manifest.version||
      request.projectId!==current.projectId||request.tabId!==current.tabId||!request.projectId)return defer('OWNER_SCOPE');
   if(!recovery)return defer('RECOVERY_UNAVAILABLE');
   if(recoveryFailed)return defer('RECOVERY_FAILED');
   if(recoveryPendingOtherProject)return defer('RECOVERY_PENDING_OTHER_PROJECT');
   if(!recoveryReady||activeRecovery)return defer('RECOVERY_LOADING');
   if(hotRecoveryWrites||cancelRecoverySave)return defer('RECOVERY_WRITE_PENDING');
   if(hotJournalOffers)return defer('RECOVERY_JOURNAL_PENDING');
   if(sessionRuns.size)return defer('UNARCHIVED_RUN');
   if(!aiWorkflow.hotUpdateIdle())return defer('AI_SESSION');
   if(creating||ws.portScanPending||ws.routineSettings||ws.routineLoopPrompt)return defer('EDITOR_TRANSACTION');
   if(ws.instrumentBusy||ws.runConfirmationPending||ws.executionDialogOpen||ws.connectionDialogOpen)return defer('INSTRUMENT_UI_BUSY');
   if(field&&ws.editorRegion?.contains(field)&&!field.readOnly&&
      (field.tagName==='INPUT'||field.tagName==='TEXTAREA'||field.isContentEditable))return defer('FOCUSED_EDIT');
   const project=state();
   if(project.pages.some(page=>app.numericDraftIssue?.(page))||hotUpdateDraftsDirty(project,{dc:dcDrafts,time:timeDrafts,timing:timingDrafts,stress:stressDrafts,field:fieldIssues,segment:segmentDrafts}))return defer('DIRTY_DRAFT');
   return null;
  }
  function prepareMainHotUpdatePreflight(request){
   const refusal=hotUpdateRefusal(request);if(refusal)return refusal;
   const lease=measurementRuntime.prepareMainHotUpdatePreflight(request);
   if(lease?.ready!==true)return lease?.release?lease:{ready:false,reason:'RUNTIME_BUSY'};
   // The runtime has frozen new local commands. Retire only proven
   // historical signatures now, before Core captures the exact slice.
   if(!aiWorkflow.retireHotUpdateHistory()){
    if(lease.release?.()!==true)return Object.freeze({...lease,ready:false,reason:'AI_SESSION'});
    return {ready:false,reason:'AI_SESSION'};
   }
   // Core authenticates this exact per-plugin local preflight ID; preserve
   // its original release callback for native abort and recheck real gates.
   return Object.freeze({...lease,verify:()=>!hotUpdateRefusal(request)&&lease.verify()===true});
  }
  function prepareHotUpdate(request,preflightId){
   const refusal=hotUpdateRefusal(request);if(refusal)return refusal;
   const lease=measurementRuntime.prepareHotUpdate(request,preflightId);
   if(lease?.ready===true){
    // The legacy disconnected route has no main-preflight lease. Connected
    // upgrades have already retired history in the authenticated preflight.
    if(!preflightId&&!aiWorkflow.retireHotUpdateHistory()){
     if(lease.release?.()!==true)return Object.freeze({...lease,ready:false,reason:'AI_SESSION'});
     return {ready:false,reason:'AI_SESSION'};
    }
    recoveryModule.carryEdits(hotSession(),{...editScope(),past:editHistory.past,future:editHistory.future});
   }
   return lease?.ready===true||lease?.release?lease:{ready:false,reason:'RUNTIME_BUSY'};
  }
  // Kept only in this isolated plugin instance. Never add network receipts,
  // instrument identity or native grants to a project slice or recovery save.
  let boundConnectionAdoption=null,boundConnectionFingerprint=null;
  const adoptionOwnerKeys=['pluginId','ownerId','projectId','tabId','activityId','sessionId','documentGeneration','version'];
  const sameAdoptionOwner=(a,b)=>!!a&&!!b&&adoptionOwnerKeys.every(k=>typeof a[k]==='string'&&a[k]&&a[k]===b[k]);
  function restoreCandidateConnection(requestOwner,checkpointReceipt){
   const receipt=connectionAdoptionHost.readCandidate();
   if(receipt===undefined||receipt===null){
    // Legacy hosts can stage a disconnected candidate but never invent a
    // native session or silently disconnect a connected old owner.
    const current=measurementRuntime.status({summary:true}).connection;
    return boundConnectionAdoption===null&&current.phase==='disconnected'&&!current.sessionId;
   }
   if(receipt.schema!==1||typeof checkpointReceipt!=='string'||!checkpointReceipt||
      checkpointReceipt!==receipt.checkpointReceipt||!sameAdoptionOwner(requestOwner,receipt.owner))return false;
   let fingerprint,immutableReceipt;
   try{fingerprint=JSON.stringify(receipt,(_key,value)=>value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.keys(value).sort().map(key=>[key,value[key]])):value);immutableReceipt=JSON.parse(fingerprint);}catch{return false;}
   if(boundConnectionAdoption!==null)return boundConnectionFingerprint===fingerprint;
   if(measurementRuntime.restoreConnectionAdoption?.(immutableReceipt)!==true)return false;
   boundConnectionAdoption=immutableReceipt;boundConnectionFingerprint=fingerprint;
   return true;
  }
  const candidateAdmission=measurementRuntimeModule.createHotUpdateCandidate({
   // Core alone authenticates ownerId/sessionId/documentGeneration/receipt.
   // Abort may precede successful slice hydration, but must still address
   // this exact staged plugin/document's current project and activity.
   canBindRollback(requestOwner){
    const current=owner();
    return stagedActivation&&ctx.runtime?.hotUpdateStaged===true&&measurementRuntime.hotUpdateStaged()&&
     requestOwner.pluginId===manifest.id&&requestOwner.version===manifest.version&&requestOwner.activityId===ACTIVITY&&
     requestOwner.projectId===current.projectId&&requestOwner.tabId===current.tabId;
   },
   read(requestOwner,checkpointReceipt){
    const current=owner();
    if(!stagedActivation||ctx.runtime?.hotUpdateStaged!==true||!measurementRuntime.hotUpdateStaged()||
       !globalThis.indexedDB||!journalAvailable||typeof recoveryModule?.indexedDbStorage!=='function'||
       requestOwner.pluginId!==manifest.id||requestOwner.version!==manifest.version||requestOwner.activityId!==ACTIVITY||
       requestOwner.projectId!==current.projectId||requestOwner.tabId!==current.tabId||
       !aiWorkflow.hotUpdateIdle()||startup||activeRecovery||hotRecoveryWrites||hotJournalOffers||
       cancelRecoverySave||sessionRuns.size||!restoreCandidateConnection(requestOwner,checkpointReceipt))return null;
    const status=measurementRuntime.status({summary:true}),connected=status.connection.phase==='connected';
    if((connected?(!boundConnectionAdoption||status.connection.sessionId!==boundConnectionAdoption.nativeGrant?.sessionId):
       (status.connection.phase!=='disconnected'||status.connection.sessionId))||
       status.run.running!==false||status.shutdownUnknown||status.saving||status.closing)return null;
    // Core has strictly restored and compared both slices before invoking this.
    // Pin their local fingerprint until the authenticated native commit callback.
    const settings=store.snapshot?.(),workflow=aiWorkflow.hotUpdateSnapshot();
    if(!settings||!workflow||!Array.isArray(settings.pages)||!Array.isArray(workflow.runs))return null;
    return {ready:true,fingerprint:JSON.stringify([settings,workflow,boundConnectionFingerprint])};
   },
   commit(){
    // Synchronous creation of recovery facade only. Do not load the old IDB
    // snapshot or replay journals over the authenticated current project.
    initializeRecovery();
    if(!recovery||!journal||!measurementRuntime.commitHotUpdateStage())return false;
    recoveryReady=true;startup=Promise.resolve();lastOffered=owner();
    const edits=recoveryModule.carriedEdits(hotSession(),{...editScope(),validate:model.validate});
    if(edits)Object.assign(editHistory,edits);
    return true;
   },
   // Core calls this only after native durable publication. The Core getter
   // stays true until the exact publish receipt and frozen UI are reconciled.
   publishStage(){
    if(boundConnectionAdoption&&measurementRuntime.acknowledgeConnectionAdoption?.(boundConnectionAdoption)!==true)return false;
    // Render the already adopted metadata while native still denies I/O.
    if(boundConnectionAdoption)render();
    const published=measurementRuntime.publishHotUpdateStage();
    if(published===true){recoveryModule.dropCarriedEdits(hotSession());try{ctx.ui.edit?.changed?.({reason:'edit'});}catch{}}
    return published;
   },
   rollbackStage(){
    if(measurementRuntime.rollbackHotUpdateStage()!==true)return false;
    return !boundConnectionAdoption||measurementRuntime.rollbackConnectionAdoption?.(boundConnectionAdoption)===true;
   }
  });
  // Why an update would wait right now, for the message shown to the user.
  app.hotUpdateBlocker=()=>{const {projectId,tabId}=owner();return hotUpdateRefusal({pluginId:manifest.id,version:manifest.version,projectId,tabId})?.reason||null;};
  return {prepareMainHotUpdatePreflight,prepareHotUpdate,hotUpdateReady:candidateAdmission.ready,commitHotUpdate:candidateAdmission.commit,
   publishHotUpdate:candidateAdmission.publish,rollbackHotUpdate:candidateAdmission.rollback,async deactivate(){
   recoveryStopped=true;recoveryGeneration++;
   activeRecovery?.controller.abort();
   aiWorkflow.disposeSimulation?.();
   // Retire only the exact old paired owner before ordinary runtime teardown.
   // Native must retain uncertainty if durable old receipts cannot drain.
   pairedArchiveDisposing=true;stopPairedArchiveReady?.();
   // Do not delay actual instrument stop/close for a read-only registration
   // or challenge. SDK owner retirement cancels it; late bind results are disposed.
   try{void Promise.resolve(pairedArchiveMount?.dispose()).catch(()=>{});}catch{}
   pairedMountDisposing=true;stopPairedMountReady?.();
   try{await pairedMountBinding;await pairedMount?.dispose();}finally{aiWorkflow.revoke();}
   // A rolled-back candidate never had instrument rights and must not use
   // ordinary shutdown/dispose routines which can send hardware requests.
   const safe=await measurementRuntime.dispose().catch(()=>false); // runtime suppresses socket teardown when protected, still handles active stop
   if(!safe)ctx.status.set(shutdownWarning());
   followModuleTimer(null);
   for(const stop of stopListening)stop?.();
   stopLanguage();
   ws.treeOrderBinding?.dispose();ws.stopDialogPad?.();ws.routineSettings?.close();closeTimeTimingTip();ws.treeMenu?.dispose?.();ws.projectSurface?.dispose();ws.disposeTimePreview?.();
   ws.pad?.close?.();ws.portPopover?.close?.();ws.portScanPopover?.close();ws.smuIntegrationPopover?.close?.();off?.();offProjectRestore?.();offTcp?.();stopConnectionCheck?.();cancelFirstPluginCheck?.();stopPluginUpdateCheck?.();
   app.clearPlotCache();app.closePlotQueries?.();app.clearLivePlotData();
   for(const item of ws.plots)item?.dispose?.();
   for(const item of plotViews)item?.dispose?.();
   for(const item of ws.frameTables)item?.dispose?.();ws.frameGroup?.dispose?.();wb?.dispose?.();}};
 });
})();

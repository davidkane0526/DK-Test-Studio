(() => {
 'use strict';
 const manifest={"id":"com.dkts.keithley-4200","name":"DK Test Studio - Keithley 4200A","version":"0.8.106","apiVersion":"1.19.0","entry":"plugin.js","scripts":["hardware-capabilities.js","kxci-protocol.js","identity-core.js","measurement-plan.js","kxci-measurement.js","model.js","measurement-data.js","measurement-runtime.js","ai-workflow.js","workspace-recovery.js","ui-shell.js","plugin.js"],"enabled":true,"order":82,"description":"Native DKDS TOP workbench: FS-Pro scan editor, verified KXCI connection and guarded SMU execution; raw TI data is published to the DKDS Data Center.","pluginType":"workbench","requiresCore":["status","events","workspace","project","state","modules","io","data.model","data.sources","data.artifacts","ui.workspace","ui.dom","ui.unit-templates","ui.scientific-plot","ui.table","ui.activities","ui.toolbar","ui.context-menus","ui.top-workspace","ui.pages","capabilities","execution.commands","ui.settings","ui.dialogs"],"capabilities":["ui.page","ui.top-workspace","ui.plugin-workspace","ui.scientific-plot","data.scoped-sources","project.slice"],"platformPresentation":{"desktop":{"mode":"shared"},"mobile":{"mode":"adaptive"}},"workspace":{"role":"top","activity":"dkts-keithley-4200","icon":"▦","title":"4200A 测试","defaultSuper":true},"window":{"activity":"dkts-keithley-4200","title":"DK Test Studio 4200A","width":1380,"height":860,"minWidth":820,"minHeight":560,"dependencies":["scientific-renderer"],"prewarm":false,"reuse":true,"persistence":"project","artifactHydration":"live"},"data":{"accepts":["science.transport.iv","data.table"]},"styles":["ui-shell.css"],"pluginDependencies":[{"id":"builtin.connectivity-center"}]};
 DKDSPlugins.define(manifest,async ctx=>{
  const model=ctx.modules.require('model'),measurementData=ctx.modules.require('measurementData'),
   measurementRuntimeModule=ctx.modules.require('measurementRuntime'),units=ctx.ui.unitTemplates,
   uiShell=ctx.modules.require('uiShell'),aiModule=ctx.modules.require('aiWorkflow');
  if(typeof measurementData?.publishRaw!=='function')throw Error('KXCI Data Center publisher missing');
  const ACTIVITY='dkts-keithley-4200',PAGE='dktsKeithley4200Page';
  const preferences=ctx.ui.settings.define('workspace-language',{defaults:{language:'zh-CN'}});
  let language=preferences.get('language')==='en'?'en':'zh-CN';
  const wiringPreferences=ctx.ui.settings.define('instrument-wiring',{defaults:{profile:''}});
  const navigationPreferences=ctx.ui.settings.define('workspace-navigation',{defaults:{templatesCollapsed:false,templateGroups:{}}});
  let templatesCollapsed=navigationPreferences.get('templatesCollapsed')===true;
  const templateGroups={...navigationPreferences.get('templateGroups')};
  const userTemplates=ctx.ui.settings.define('test-templates',{defaults:{items:[]}});
  let routineSettings=null,aiWorkflow=null;
  const tr=(zh,en)=>language==='en'?en:zh;
  const t=key=>uiShell.translate(key,language);
  const testIcons=Object.freeze({iv:'↗',dc:'⊖',transfer:'⇥',output:'≋',pund:'⊞',
   endurance:'⟳',retention:'⊣',arb:'⌁',time:'◷',pulse:'⊓',cv:'∥'});
  const testIcon=page=>page?.kind==='pulse'&&page.timing?.testMode==='sequence'?testIcons.arb:
   page?.kind==='dc'&&page.dc?.preset==='point-by-point'?'⊙':testIcons[page?.kind];
  // Key into the stroke icon set in ui-shell.css (data-dkts-test-icon / data-dkts-icon).
  const testIconKey=page=>page?.kind==='pulse'&&page.timing?.testMode==='sequence'?'arb':
   page?.kind==='dc'&&page.dc?.preset==='point-by-point'?'dc-pbp':String(page?.kind||'');
  const ICON_SPACER='⁠';
  const newTestKinds=model.KINDS.filter(kind=>!['iv','arb'].includes(kind.id));
  const planOnlyKinds=new Set(['pund','endurance','cv']);
  // Anchored popovers toggle: tapping their button again closes them. With
  // dismissOnOutside the press on the button closes the popover first, so a
  // click that immediately follows that dismissal must not reopen it.
  const popoverState=new Map();
  function popoverShouldSkip(key,anchor,current){
   const row=popoverState.get(key);
   if(current){if(row?.anchor===anchor){current.close?.();return true;}return false;}
   return Boolean(row&&row.anchor===anchor&&row.closedAt&&Date.now()-row.closedAt<450);
  }
  const popoverOpened=(key,anchor)=>popoverState.set(key,{anchor,closedAt:0});
  const popoverClosed=key=>{const row=popoverState.get(key);if(row)row.closedAt=Date.now();};
  let updateGraphLanguage=()=>{};
  let treeMenu=null,executionDialogOpen=false,runPageId=null,runConfirmationPending=false;
  const segmentDrafts=new Map();
  let sweepIssue=null;


  const store=ctx.state.create(model.initial(),{projectSlice:'settings'});
  // Assigned with the recovery block below; declared early because store patches may run first.
  let recovery=null,recoveryReady=false,cancelRecoverySave=null;
  const targetPlotKeys=[];
  let wb=null,plot=null,plotView=null,plots=[],plotViews=[],frameCards=[],frameSelections=['','','',''],frameKinds=['iv','transfer','it','raw'],frameGroup=null,frameTableHosts=[],framePlotHosts=[],frameTables=[],frameTableEmpty=[],frameLayout='4',nav=null,parameters=null,dataNote=null,pad=null,portPopover=null,editorTabs=null,editorHeading=null,terminalRegion=null;
  let editorSection='sweep',editorOpen=false,plotScope='project',foregroundRun=null,workRegion=null,editorRegion=null,plotRegion=null,projectSurface=null;
  let instrumentBusy=false,connectionDialogOpen=false;
  let smuIntegrationPopover=null,portScanPopover=null,portScanPending=false;
  let layoutField=null,historyHost=null,plotsHeading=null;
  let specNavigation=null;
  const historyChoices=new Map(),historyFilters=new Map();
  const timingDrafts=new Map();
  const dcDrafts=new Map();
  const timeDrafts=new Map();
  const fieldIssues=new Map(),runButtons=new Map();
  let editorPlan=null,editorPageId=null,parameterStatus=null,parameterOutputs=null;
  let disposeTimePreview=null,timeTimingTip=null,pluginUpdate=null;
  const hardware=ctx.modules.require('dkts-capabilities');
  const defineConnectionSettings=()=>ctx.ui.settings.define('instrument-connection',{
   title:tr('4200A 高级连接设置','4200A advanced connection settings'),
   description:tr('通常只需输入仪器地址。其余设置用于修改 KXCI 端口、网络选路或已记住的序列号。',
    'Normally only the instrument address is needed. Change these settings for a custom KXCI port, network route or remembered serial number.'),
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
  const outputSafety=ctx.ui.settings.define('instrument-output-state',{defaults:{pending:null}});
  const shutdownWarning=()=>tr('关断未确认，请在 4200A 现场检查输出。','Shutdown unconfirmed. Check outputs at the 4200A.');
  const measurementRuntime=measurementRuntimeModule.createRuntime(ctx,{
   onPublished:entry=>recordPublication(entry),
   getSmuIntegration:()=>state().smuIntegration,
   readSafetyMarker:()=>outputSafety.get('pending'),
   writeSafetyMarker:pending=>outputSafety.set({pending}),
   onChange:update=>{
    if(update.event==='measurement-progress'){
     if(update.run.currentStage&&runPageId!==update.run.currentStage.pageId){runPageId=update.run.currentStage.pageId;render();}
     const received=Math.max(update.run.totalRows,update.run.liveRows?.at(-1)?.sequence||0);
     if(update.run.state==='running'&&!update.shutdownUnknown)ctx.status.set('4200A 测量执行中：已接收 '+received+' / '+update.run.totalPoints+' 点');
     if(update.run.state!=='running'||update.shutdownUnknown){
      syncInstrumentButtons();
      ctx.status.set(runStatusPresentation(update).label);
     }
     for(const item of plots)item?.requestRender?.('measurement-batch');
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
    }else if(update.event==='measurement-started')ctx.status.set('4200A 正在执行测量，停止时将关闭活动输出');
    else if(update.event==='measurement-saving')ctx.status.set(runStatusPresentation(update).label);
    else if(update.event==='measurement-finished'){
     try{aiWorkflow?.recordFinish(update);}catch(error){console.warn('DKTS AI journal',error);}
     runPageId=null;
     const run=update.run;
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
      const hit=ps?.compliancePoints?'；其中 '+ps.compliancePoints+' 点触及限流（'+Object.entries(ps.complianceByRole).map(([r,n])=>(roles[r]||r)+' '+n).join('，')+'，首次在第 '+ps.firstComplianceSequence+' 点）':'';
      ctx.status.set('测量 '+run.state+'；'+update.rows+' 行 KXCI 原始数据已写入 DKDS Data Center'+hit);
     }
     else ctx.status.set('测量 '+run.state+'；没有可发布的仪器原始读数');
     refreshData();
    }else if(update.event==='measurement-data-restored'){
     try{aiWorkflow?.recordRestore(update);}catch(error){console.warn('DKTS AI journal',error);}
     ctx.status.set(update.publishError?'测量数据写入失败：'+update.publishError:
      '已将 '+update.rows+' 行待写入数据保存到当前工程的数据中心');
     refreshData();
    }else if(update.event==='measurement-stopping')ctx.status.set(runStatusPresentation(update).label);
    else if(update.event==='shutdown-acknowledged')ctx.status.set(tr('已记录现场关断确认。','Instrument-side shutdown confirmation recorded.'));
    else if(update.event==='connection-lost')ctx.status.set(update.connection.diagnostic);
    else if(update.event==='disconnected')ctx.status.set('4200A 已断开');
    render();
   }
  });
  const PAGE_TABS=[['sweep','Sweep'],['target','Target'],['strategy','Strategy']];
  const IG_VG='xy|gateVoltageV|gateCurrentA';
  const pagePlots={dc:['iv','transfer',IG_VG,'target','target-h'],iv:['iv','it'],transfer:['transfer',IG_VG,'iv'],output:['iv','transfer',IG_VG],
   pulse:['iv','it','vt'],retention:['rt','it','vt'],time:['it','vt'],pund:['it','vt'],
   arb:['vt','it'],endurance:['it','iv'],cv:[]};
  const pulseView=()=>{const page=plotScope==='page'?active():null;
   return Boolean(page&&(['pulse','pund','arb','endurance'].includes(page.kind)||page.kind==='time'&&page.timing?.mode===model.TIME_PMU_MODE));};
  const xyName=key=>model.XY_SIGNALS[key][0];
  const xyTitle=key=>xyName(key)+' ('+model.XY_SIGNALS[key][1]+')';
  const plotLabel=kind=>{
   const xy=model.parseXyKind(kind);
   return xy?xy.y.map(xyName).join(', ')+'–'+xyName(xy.x):basicPlotLabel(kind);
  };
  const basicPlotLabel=kind=>({iv:pulseView()?'I–V':'Ids–Vds',transfer:'Ids–Vg',it:'I–t',vt:'V–t',rt:'R–t',target:tr('自定义目标','Target'),'target-h':tr('目标 H','Target H'),raw:t('数据表')})[kind];
  const isTargetPlot=kind=>kind==='target'||kind==='target-h';
  function frameOptions(s){
   if(plotScope==='project')return ['iv','transfer',IG_VG,...model.PLOT_KINDS.filter(k=>!['iv','transfer'].includes(k)&&!isTargetPlot(k))];
   const kinds=s.pages.filter(page=>plotScope==='page'?page.id===s.activeId:page.routineId===s.activeRoutineId)
    .flatMap(page=>page.kind==='time'&&page.timing.mode===model.TIME_PMU_MODE?pagePlots.pulse:pagePlots[page.kind]||[]);
   return [...new Set([...kinds,'raw'])].filter(k=>!isTargetPlot(k)||plotScope==='page'&&(k!=='target-h'||Boolean(s.pages.find(p=>p.id===s.activeId)?.dc?.target?.h?.trim())));
  }
  const TEST_TYPE_LABELS=Object.freeze({DC:'直流',Pulse:'脉冲',Cycle:'循环',Time:'时间',IVT:'I–V–t',CV:'C–V'});
  const testTypeLabel=value=>t(TEST_TYPE_LABELS[value]||String(value||''));
  const touchNumeric=Boolean(window.matchMedia?.('(pointer: coarse)')?.matches);
  function fsproField(host,spec){
   const variant=['select','textarea'].includes(spec.kind)?spec.kind:'input';
   const className=['dkts-native-field',spec.className].filter(Boolean).join(' ');
   return units.field.create(host,{...spec,variant,className});
  }
  const state=()=>model.validate(store.get());
  aiWorkflow=aiModule.create(ctx,{model,runtime:measurementRuntime,state,
   installPlugin:(args,source)=>installPluginForAutomation(args,source),
   busy:()=>instrumentBusy||runConfirmationPending||executionDialogOpen||connectionDialogOpen,
   refresh:()=>render(),
   confirm:async authorization=>{
    const result=await ctx.ui.dialogs.show({
     title:tr('授权 AI 自动测量','Authorize AI measurements'),tone:'warning',
     message:authorization.project+' · '+authorization.name+' · 4200A '+authorization.serial,
     detail:tr('授权 ', 'Authorize ')+authorization.runCount+tr(' 次，', ' runs for ')+authorization.minutes+
      tr(' 分钟。每次最多 ', ' minutes. Max ')+authorization.points+tr(' 个采样点。', ' samples per run.')+
      '\n'+authorization.terminals.map(row=>row.name+' · '+row.ports.join(' / ')).join('\n')+
      '\n'+tr('使用当前方案的接线、输出和限值。允许在已授权范围内自动读取。请确认现场接线和保护。授权到期将请求停止 AI 测量。',
       'The saved wiring, output and limits apply. Verify the physical wiring and protection. Expiry requests a stop of the AI run.'),
     defaultAction:'cancel',cancelAction:'cancel',
     actions:[{id:'cancel',label:t('取消'),kind:'secondary',autofocus:true},
      {id:'authorize',label:tr('确认接线并授权','Confirm wiring and authorize'),kind:'danger'}]
    });
    return result==='authorize';
   }});
  const active=()=>{const s=state();return s.pages.find(x=>x.id===s.activeId);};
  const saveProject=value=>{patchStore(value);ctx.project.capture?.();};
  const persist=value=>{saveProject(model.validate(value));render();};
  const artifactMetadata=id=>ctx.data.artifacts.listMetadata?.({id})?.[0]||null;
  const acquisition=meta=>({...meta?.acquisition,...meta?.metadata?.acquisition,...meta?.metadata?.dktsRun,...meta?.metadata?.dktsScope});
  const scopeId=s=>plotScope==='page'?s.activeId:plotScope==='routine'?s.activeRoutineId:null;
  function sources(s=state()){
   const imported=ctx.data.sources.list();
   const rows=new Map((Array.isArray(imported)?imported:[]).map(row=>[row.artifactId,row]));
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
   const page=s.pages.find(item=>item.id===s.activeId);
   const family=kind=>['iv','transfer','output','dc'].includes(kind)?'dc':kind;
   const inScope=run=>plotScope==='page'?run.pageId===s.activeId&&(!run.pageKind||family(run.pageKind)===family(page?.kind)):
    plotScope==='routine'?run.routineId===s.activeRoutineId:!known.has(run.routineId)||owned.has(run.routineId);
   return [...rows.values()].filter(row=>row.excluded!==true&&
    inScope(acquisition(row.meta||artifactMetadata(row.artifactId))));
  }
  // Frame sources: '' = automatic (frame 1 current run, others empty), 'latest'
  // = current run in any frame, otherwise newline-separated Artifact ids.
  const LATEST='latest';
  const selectedIds=index=>{const value=frameSelections[index]||'';return value&&value!==LATEST?value.split('\n'):[];};
  const followsRun=index=>frameSelections[index]===LATEST||!frameSelections[index]&&index===0;
  function runInScope(s=state()){
   if(!runPageId)return false;
   if(plotScope==='page')return s.activeId===runPageId;
   const page=s.pages.find(item=>item.id===runPageId);
   return plotScope==='routine'?page?.routineId===s.activeRoutineId:
    s.routines.find(routine=>routine.id===page?.routineId)?.deviceId===s.activeDeviceId;
  }
  // PMU channels and time events of one run are published separately.
  const baseRunId=run=>String(run?.routineRunId||run?.runId||'').replace(/-(?:PMU\d+-[12]|e\d+)$/i,'');
  // R-20261202-018: a record names only what its view cannot tell by itself. A device with
  // several routines names the routine; same-named tests of one routine get their tree position.
  function historyLabeler(s){
   const siblings=s.routines.filter(routine=>routine.deviceId===s.activeDeviceId),taken=new Set();
   const routineLabel=id=>{
    const at=siblings.findIndex(routine=>routine.id===id);
    if(at<0)return tr('其他流程','Other routine');
    const name=siblings[at].name.trim();
    const clear=/\d$/.test(name)&&siblings.filter(routine=>routine.name.trim()===name).length===1;
    return clear?name:tr('流程 ','Routine ')+(at+1)+' · '+name;
   };
   return run=>{
    const page=s.pages.find(item=>item.id===run.pageId);
    if(plotScope==='page')return page?.name||run.pageName;
    let name=page?.name||run.pageName;
    if(page){
     const same=s.pages.filter(item=>item.routineId===page.routineId&&item.name.trim()===page.name.trim());
     if(same.length>1)name+=' ('+(same.indexOf(page)+1)+')';
    }
    let label=plotScope!=='routine'&&siblings.length>1?routineLabel(run.routineId)+' › '+name:name;
    // Tests that left the tree must not look like one that is still there.
    for(let n=1,base=label;taken.has(label);n++)label=base+' · '+tr('其他','Other')+(n>1?' '+n:'');
    taken.add(label);
    return label;
   };
  }
  // Runs of every test, newest first; run #n counts up from the oldest.
  function historyRuns(available=sources()){
   const labelOf=historyLabeler(state());
   const entries=available.map(ref=>{const meta=ref.meta||artifactMetadata(ref.artifactId);return {ref,meta,run:acquisition(meta)};})
    .sort((a,b)=>String(b.run.timestamp||b.meta?.createdAt||'').localeCompare(String(a.run.timestamp||a.meta?.createdAt||'')));
   const groups=new Map();
   for(const entry of entries){
    const test=entry.run.pageId||entry.run.pageName||'',key=(entry.run.routineId||'')+'\n'+test;
    if(!groups.has(key))groups.set(key,{name:test?null:entry.ref.name||entry.ref.artifactId,run:entry.run,count:0,runs:new Map()});
    const group=groups.get(key),id=baseRunId(entry.run)||entry.ref.artifactId;group.count++;
    if(!group.runs.has(id))group.runs.set(id,[]);
    group.runs.get(id).push(entry);
   }
   // Tests still in the tree take their label first; routines stay together, newest first.
   const list=[...groups.values()],pages=new Set(state().pages.map(page=>page.id)),newest=[...new Set(list.map(group=>group.run.routineId))];
   for(const live of [true,false])for(const group of list)if(group.name===null&&pages.has(group.run.pageId)===live)group.name=labelOf(group.run);
   list.sort((a,b)=>newest.indexOf(a.run.routineId)-newest.indexOf(b.run.routineId));
   return list.map(group=>({name:group.name,count:group.count,runs:[...group.runs.values()].map((items,position)=>({
    name:items[0].run.pageName?group.name+' #'+(group.runs.size-position):items[0].ref.name||items[0].ref.artifactId,
    cycles:new Set(items.map(entry=>entry.run.routineCycle).filter(Boolean)).size,
    entries:items.slice().sort((a,b)=>(a.run.routineCycle||0)-(b.run.routineCycle||0))}))}));
  }
  function frameSources(index,available=sources()){
   const ids=selectedIds(index);
   if(ids.length)return available.filter(ref=>ids.includes(ref.artifactId));
   if(!followsRun(index))return [];
   const status=measurementRuntime.status();
   // A new round hides the previous one as soon as it starts.
   const focused=foregroundRun&&status.activeProjectRun&&status.runId===foregroundRun.id&&
    (scopeId(state())===foregroundRun.scope||status.run.running&&runInScope());
   const data=available.map(ref=>({ref,run:acquisition(ref.meta||artifactMetadata(ref.artifactId))}));
   // PMU channels and P1-04 time events of one run are published separately.
   const runKey=run=>String(run.runId||'').replace(/-(?:PMU\d+-[12]|e\d+)$/i,'');
   const matching=focused?data.filter(({run})=>run.routineRunId===foregroundRun.id||runKey(run)===foregroundRun.id):data;
   const latest=matching.filter(({run})=>run.runId).sort((a,b)=>
    (Date.parse(b.run.timestamp)||0)-(Date.parse(a.run.timestamp)||0)||
    (b.run.routineCycle||0)-(a.run.routineCycle||0)||(b.run.stageIndex||0)-(a.run.stageIndex||0))[0];
   if(!latest)return focused?[]:available.length===1?available:[];
   // R-20261201-015: all cycles of one multi-count run stay together.
   const groupKey=run=>run.routineRunId||runKey(run);
   return matching.filter(({run})=>groupKey(run)===groupKey(latest.run)).map(({ref})=>ref);
  }
  function openRunResults(page,runId,routine=false){
   editorOpen=false;
   plotScope=routine?'routine':'page';
   foregroundRun={id:runId,scope:routine?page.routineId:page.id};
   const s=model.select(state(),page.id),settings=graphSettings(s);
   const savedView=s.ui.scopedGraphs[foregroundRun.scope];
   const preferred=page.kind==='dc'&&page.dc?.terminals?.G?.role==='X'?'transfer':
    page.kind==='time'&&page.timing?.mode===model.TIME_PMU_MODE?'iv':pagePlots[page.kind]?.[0]||'raw';
   // Keep axes the user chose for this view; drop every previous-round curve.
   if(!savedView||!frameOptions(s).includes(settings.kinds[0])&&!model.parseXyKind(settings.kinds[0]))settings.kinds[0]=preferred;
   settings.sources=settings.sources.map((source,index)=>index&&source?LATEST:'');
   historyChoices.delete(foregroundRun.scope);
   s.ui.scopedGraphs[foregroundRun.scope]=settings;
   persist(s);
  }
  // Revision-aware caching prevents full column clones on plot repaints.
  const plotCache=new Map();
  function curves(axis='iv',rows=sources()){
   let target=null;if(isTargetPlot(axis)){try{target=model.targetForAxis(model.dcTargetColumns(active()),axis);}catch{return [];}}
   const key=JSON.stringify([axis,target,...rows.map(row=>[row.artifactId,row.name,
    ctx.data.artifacts.artifactRevision?.(row.artifactId)||0])]);
   if(plotCache.has(key))return plotCache.get(key);
   const available=target?.needsVector?rows.filter(row=>{const state=acquisition(row.meta||artifactMetadata(row.artifactId)).runState;return !state||state==='completed';}):rows;
   const refs=['it','vt'].includes(axis)?available.map(row=>({...row,
    timeSignals:acquisition(row.meta||artifactMetadata(row.artifactId)).timeSignals})):available;
   let next=model.curvesFromArtifacts(refs,ctx.data.artifacts,{axis:isTargetPlot(axis)?'target':axis,target});
   // Curves of several routine cycles are told apart by their cycle number.
   const cycleOf=new Map(rows.map(row=>[row.artifactId,acquisition(row.meta||artifactMetadata(row.artifactId)).routineCycle]));
   if(new Set([...cycleOf.values()].filter(Boolean)).size>1)
    next=next.map(curve=>{const cycle=cycleOf.get(curve.artifactId);return cycle?{...curve,seriesCycle:cycle,label:curve.label+' · '+tr('循环 ','Cycle ')+cycle}:curve;});
   if(rows.length>1){
    const names=new Map();
    for(const group of historyRuns())for(const run of group.runs)for(const entry of run.entries)names.set(entry.ref.artifactId,run.name);
    if(new Set(rows.map(row=>names.get(row.artifactId))).size>1)
     next=next.map(curve=>names.has(curve.artifactId)?{...curve,seriesRun:plotScope==='page'?names.get(curve.artifactId).match(/#\d+$/)?.[0]||names.get(curve.artifactId):names.get(curve.artifactId)}:curve);
   }
   plotCache.set(key,next);
   return next;
  }
  function graphSettings(s){
   const scope=scopeId(s);
   return scope?s.ui.scopedGraphs[scope]||model.initial().ui.graphs:s.ui.graphs;
  }
  function syncGraphSettings(s=state()){
   const settings=graphSettings(s);
   frameLayout=String(settings.count);
   const allowed=frameOptions(s);
   const fallback=allowed.filter(kind=>!settings.kinds.includes(kind));
   frameKinds=settings.kinds.map((kind,index)=>allowed.includes(kind)||model.parseXyKind(kind)?kind:fallback.shift()||allowed[index%allowed.length]);
   frameSelections=[...settings.sources];
   if(layoutField?.control)layoutField.control.value=frameLayout;
  }
  function saveGraphSetting(index,field,value){
   const s=state(),settings=graphSettings(s),scope=scopeId(s);
   settings.kinds=[...frameKinds];
   if(index<0)settings.count=Number(value);
   else if(field==='kind'){
    settings.kinds[index]=String(value);
    // Choosing axes on an empty window shows the current run there.
    if(index&&!settings.sources[index]&&value!=='raw')settings.sources[index]=LATEST;
   }
   else settings.sources[index]=String(value);
   if(scope)s.ui.scopedGraphs[scope]=settings;
   const next=model.validate(s);
   patchStore(next);
   ctx.project.capture?.();
   syncGraphSettings();
   applyFrameLayout();
   if(index>=0&&field==='kind')createFramePlot(index);
   refreshRawTables();
   renderHistory(next);
   for(const item of plots)item?.requestRender?.('frame-setting');
  }
  function refreshRawTables(){
   const available=sources();
   for(let index=0;index<frameTables.length;index++){
    const raw=frameKinds[index]==='raw';
    // An empty raw table renders no rows and only stray column chrome; show the
    // same centred empty message the scientific plots use instead.
    const showTable=hasRows=>{
     if(frameTableHosts[index]?.style)frameTableHosts[index].style.display=raw&&hasRows?'':'none';
     const empty=frameTableEmpty[index];
     if(empty){empty.textContent=tr('暂无可显示的数据','No data to display');if(empty.style)empty.style.display=raw&&!hasRows?'':'none';}
    };
    if(framePlotHosts[index]?.style)framePlotHosts[index].style.display=raw?'none':'';
    showTable(false);
    if(!raw)continue;
    const ref=frameSources(index,available)[0];
    if(!ref){frameTables[index].setData([],[]);continue;}
    const cols=ctx.data.artifacts.columnMetadata(ref.artifactId);
    if(!Array.isArray(cols)||!cols.length){frameTables[index].setData([],[]);continue;}
    const count=Math.min(200,...cols.map(col=>Number(col.length)||0));
    if(count<1){frameTables[index].setData([],[]);continue;}
    showTable(true);
    const slices=cols.map(col=>ctx.data.artifacts.readColumnRange(ref.artifactId,
     col.id||col.key,{start:0,limit:count}));
    // Display only: columns that are empty in every shown row (e.g. routine
    // indices of a single test, stored as NaN in float64 buffers) are hidden,
    // and stray NaN cells show blank. The stored DataTable is unchanged.
    const blank=v=>v==null||v===''||(typeof v==='number'&&!Number.isFinite(v));
    const shown=cols.map((col,c)=>({col,values:slices[c]?.values})).filter(({values})=>
     Array.from({length:count},(_,i)=>values?.[i]).some(v=>!blank(v)));
    const rows=Array.from({length:count},(_,i)=>Object.fromEntries(shown.map(({col,values})=>
     [col.key||col.id,blank(values?.[i])?null:values[i]])));
    frameTables[index].setData(shown.map(({col})=>({key:col.key||col.id,
     label:col.name||col.key||col.id})),rows);
   }
  }
  function refreshData(){
   plotCache.clear();
   refreshRawTables();
   if(historyHost)renderHistory(state());
   for(const item of plots)item?.requestRender?.('data-artifacts');
  }
  function commitTransaction(fn){
   try{persist(fn());}
   catch(error){ctx.status.set('参数无效：'+String(error.message||error));render();}
  }
  function change(logical,key,value){
   commitTransaction(()=>model.edit(state(),logical,{[key]:value}));
  }
  function changeSweep(key,value){
   commitTransaction(()=>model.editSweep(state(),{[key]:value}));
  }
  function displaySegmentError(error){
   const message=String(error?.message||error);
   if(message.startsWith('SWEEP_DIRECTION'))return tr('扫描起止值不同时，步进不能为 0。','A sweep with different endpoints requires a nonzero step.');
   if(message.startsWith('SWEEP_ENDPOINT'))return tr('该步进无法恰好到达终止值。','The step cannot reach the exact endpoint.');
   if(message.startsWith('SWEEP_STEP'))return tr('起始值与终止值相同时，步进须为 0。','Identical endpoints require zero step.');
   if(message.startsWith('SWEEP_POINTS'))return tr('该扫描段超过 4096 个点。','This segment exceeds 4096 points.');
   if(message.startsWith('Invalid numeric input'))return tr('这里需要有效的数字。','Enter a valid number.');
   return message;
  }
  function changeSegment(axis,index,key,value,live=false){
   const pageId=active().id,segmentKey=axis+'-'+index;
   const drafts=segmentDrafts.get(pageId)||new Map();
   const values={...drafts.get(segmentKey)?.values,[key]:value};
   try{
    const next=model.editSegment(state(),axis,index,values);
    drafts.delete(segmentKey);
    if(!drafts.size)segmentDrafts.delete(pageId);
    if(sweepIssue?.pageId===pageId&&sweepIssue.axis===axis&&sweepIssue.index===index)sweepIssue=null;
    if(live){
     saveProject(next);
     const page=next.pages.find(row=>row.id===pageId);
     const segments=axis==='X'?page.sweep.xSegments:page.sweep.pSegments;
     for(const control of parameters.querySelectorAll?.('[data-dkts-sweep-key][data-dkts-parameter-path]')||[]){
      const [owner,row,field]=control.getAttribute('data-dkts-parameter-path').split('.');
      if(owner!==axis||field==='range'||field==='speed'||(Number(row)===index&&field===key)||
         drafts.get(axis+'-'+row)?.values[field]!==undefined)continue;
      if(segments[row]?.[field]!==undefined)control.value=segments[row][field];
     }
     refreshParameterIssue(page);
    }else persist(next);
   }catch(error){
    const message=displaySegmentError(error);
    drafts.set(segmentKey,{axis,index,key,values,message});
    segmentDrafts.set(pageId,drafts);
    if(live)refreshParameterIssue(active());
    else{ctx.status.set(message);render();}
   }
  }
  function removeSweepSegment(axis,index){
   commitTransaction(()=>{
    const pageId=active().id,next=model.removeSegment(state(),axis,index);
    const drafts=segmentDrafts.get(pageId);
    if(drafts){
     const shifted=new Map();
     for(const draft of drafts.values()){
      if(draft.axis===axis&&draft.index===index)continue;
      const i=draft.axis===axis&&draft.index>index?draft.index-1:draft.index;
      shifted.set(draft.axis+'-'+i,{...draft,index:i});
     }
     if(shifted.size)segmentDrafts.set(pageId,shifted);else segmentDrafts.delete(pageId);
    }
    if(sweepIssue?.pageId===pageId)sweepIssue=null;
    return next;
   });
  }
  const sameHost=(left,right)=>String(left||'').trim().toLowerCase()===String(right||'').trim().toLowerCase();
  async function updateInstrument({settings,session}={}){
   if(!instrumentIdle()||runConfirmationPending)return;
   let scanError='';
   const connect=Boolean(settings||session),saved=connectionSettings.get();
   const endpoint=session?.settings||settings;
   instrumentBusy=true;syncInstrumentButtons();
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
   finally{instrumentBusy=false;render();}
   return scanError;
  }
  async function disconnectInstrument(){
   if(!instrumentIdle()){
    ctx.status.set(tr('请先等待核验完成或停止测量，再断开仪器。','Wait for verification or stop the test before disconnecting.'));
    return;
   }
   instrumentBusy=true;syncInstrumentButtons();
   try{await measurementRuntime.disconnect();connectionSettings.set({autoReconnect:false});}
   catch(error){ctx.status.set(String(error.message||error));}
   finally{instrumentBusy=false;render();}
  }
  // R-20261201-007: the run button asks only for the number of runs; no wiring
  // confirmation or execution narrative. Preflight and parameter checks remain.
  async function askRunCount(title,value=1){
   let message=title;
   for(;;){
    const result=await ctx.ui.dialogs.show({title:tr('测试次数','Number of runs'),message,
     defaultAction:'dkts-execute',cancelAction:'cancel',
     input:{type:'number',label:tr('测试次数','Number of runs'),value:String(value)},
     actions:[{id:'cancel',label:t('取消'),kind:'secondary'},
      {id:'dkts-execute',label:tr('执行','Run'),kind:'danger',autofocus:true}]});
    if(result?.action!=='dkts-execute')return null;
    value=String(result.value??'').trim();
    if(/^[1-9][0-9]*$/.test(value)&&Number(value)<=10000)return Number(value);
    message=tr('测试次数须为 1–10000 的整数。','Enter a whole number from 1 to 10000.');
   }
  }
  // R-20261201-015 item 10: one-line preflight notices use a compact centred
  // popover instead of the full-width modal dialog.
  function compactAlert({title,message}){
   return new Promise(resolve=>{
    let done=false;const finish=()=>{if(!done){done=true;resolve(true);}};
    const pop=units.popover.create(null,{variant:'picker',title,role:'alertdialog',className:'dkts-compact-alert',
     dismissOnOutside:true,onClose:finish});
    units.note.create(pop.body,{variant:'meta',className:'dkts-compact-alert-text',text:String(message||'')});
    const row=units.layout.create(pop.body,{variant:'identity',className:'dkts-compact-alert-actions'});
    units.action.create(row,{id:'dkts-compact-alert-ok',label:tr('知道了','OK'),variant:'primary',direct:true,onInvoke:()=>{pop.close();finish();}});
    const box=pop.element?.getBoundingClientRect?.();
    if(box)pop.reposition({point:{clientX:Math.max(8,(innerWidth-box.width)/2),clientY:Math.max(8,(innerHeight-box.height)/2-40)}});
   });
  }
  async function handleMeasurementAction(page,prepared,count=1){
   const current=measurementRuntime.status();
   if(current.run.running){
    measurementRuntime.stop();
    return;
   }
   if(!page||!prepared?.canExecute||runConfirmationPending)return;
   runConfirmationPending=true;
   try{
   const latest=state().pages.find(item=>item.id===page.id);
   if(!latest||pageParameterIssue(latest)||JSON.stringify({...latest,sweep:{...latest.sweep,loops:page.sweep.loops}})!==JSON.stringify(page)){
    ctx.status.set(tr('参数已变化，请重新检查后执行。','The parameters changed. Review them and run again.'));
    return;
   }
   const {pulse,smuPulse}=prepared.compiled;
   if(pulse||smuPulse){
    const latestPrepared=measurementRuntime.prepare(page);
    if(!latestPrepared.canExecute||JSON.stringify(latestPrepared.input)!==JSON.stringify(prepared.input)){
     ctx.status.set(tr('脉冲输出路径已变化，请重新检查后执行。','The pulse output path changed. Review it and run again.'));
     return;
    }
   }
   let started;
   try{
    if(count>1){
     // Repeated runs use the native routine executor: one record per run.
     const repeated=measurementRuntime.prepareRoutine([page],String(count));
     if(!repeated.canExecute){
      await compactAlert({title:tr('执行前检查','Execution preflight'),message:repeated.reason||tr('此测试暂不支持多次执行。','This test cannot run repeatedly.')});
      return;
     }
     runPageId=page.id;
     started=measurementRuntime.startRoutine([page],String(count),true,page.name);
    }else{
     runPageId=page.id;
     started=measurementRuntime.start(page,true);
    }
    ctx.status.set('4200A 测量已启动：'+(count>1?count+' × ':'')+prepared.pointCount.toLocaleString()+' 点');
   }catch(error){
    runPageId=null;
    ctx.status.set(tr('测量启动失败：','Unable to start: ')+String(error.message||error));
   }
   if(started)openRunResults(page,started.runId);
   else render();
   }finally{runConfirmationPending=false;}
  }
  async function openExecution(page){
   if(measurementRuntime.status().run.running){
    if(runPageId===page.id)handleMeasurementAction();
    else ctx.status.set(tr('另一项测试正在运行。','Another test is running.'));
    return;
   }
   page=state().pages.find(row=>row.id===page.id);
   if(!page)return;
   const issue=pageParameterIssue(page);
   if(issue){ctx.status.set(issue.message);return;}
   if(['dc','time','pulse','retention'].includes(page.kind)){
    const prepared=measurementRuntime.prepare(page);
    if(!prepared.canExecute){
     await compactAlert({title:tr('执行前检查','Execution preflight'),message:prepared.reason||'执行前检查未通过'});
     return;
    }
    if(executionDialogOpen||runConfirmationPending)return;
    executionDialogOpen=true;
    let count=null;
    try{count=await askRunCount(page.name);}finally{executionDialogOpen=false;}
    if(count)await handleMeasurementAction(page,prepared,count);
    return;
   }
   if(page.timing){
    await ctx.ui.dialogs.alert({title:'暂无法执行',message:'此测试执行器尚未接入'});
    return;
   }
   if(executionDialogOpen||runConfirmationPending)return;
   executionDialogOpen=true;
   try{
    let value=page.sweep.loops, message=page.name;
    for(;;){
     const result=await ctx.ui.dialogs.show({title:tr('执行次数设置','Execution count'),message,
      defaultAction:'dkts-execute',cancelAction:'cancel',
      input:{type:'number',label:tr('执行次数','Execution count'),value},
      actions:[
       {id:'cancel',label:t('取消'),kind:'secondary'},
       {id:'dkts-execute',label:tr('执行','Run'),kind:'danger',autofocus:true}
      ]});
     if(result?.action!=='dkts-execute')return;
     value=result.value.trim();
     if(!/^[1-9][0-9]*$/.test(value)||Number(value)>10000){
      message=tr('执行次数须为 1–10000 的整数。','Enter a whole number from 1 to 10000.');
      continue;
     }
     const currentPage=state().pages.find(row=>row.id===page.id);
     if(!currentPage)return;
     const parameterIssue=pageParameterIssue(currentPage);
     if(parameterIssue){ctx.status.set(parameterIssue.message);return;}
     const candidate=model.editSweep(model.select(state(),page.id),{loops:value});
     const planned=candidate.pages.find(row=>row.id===page.id);
     if(!['iv','transfer','output'].includes(planned.kind)){
      await ctx.ui.dialogs.alert({title:tr('暂无法执行','Execution unavailable'),
       message:tr('此测试类型的执行器尚未接入。','An executor is not available for this test type.')});
      return;
     }
     const summary=model.summary(planned);
     if(!summary.ready){
      revealSweepIssue(page.id,summary.reason.includes('Psweep')?'P':'X',null,'port',summary.reason);
      return;
     }
     const prepared=measurementRuntime.prepare(planned);
     if(!prepared.canExecute){
      await compactAlert({title:tr('执行前检查','Execution preflight'),
       message:prepared.reason||tr('执行前检查未通过。','Execution preflight failed.')});
      return;
     }
     await handleMeasurementAction(planned,prepared);
     return;
    }
   }catch(error){
    await compactAlert({title:tr('执行前检查','Execution preflight'),message:String(error?.message||error)});
   }finally{executionDialogOpen=false;}
  }
  function revealSweepIssue(pageId,axis,index,key,message){
   sweepIssue={pageId,axis,index,key,message};
   showEditor(pageId,'sweep');
   const row=index===null?parameters.querySelector?.('[data-dkts-sweep-panel="'+axis+'"]'):
    parameters.querySelector?.('[data-dkts-sweep-row="'+axis+'-'+index+'"]');
   const control=row?.querySelector?.('[data-dkts-sweep-key="'+key+'"]');
   control?.scrollIntoView?.({block:'nearest'});
   control?.focus?.({preventScroll:true});
   ctx.status.set(message);
  }

  // R-20261201-013: the v0.3.10 draggable nine-key pad the user preferred —
  // drag bar, ± / ×10ⁿ / 清空, 3×4 digits with backspace, ‹ › and 完成. Its
  // position is remembered across fields until the app restarts.
  function numericKeyEdit(value,start,end,key){
   const original=String(value??'');
   const left=Math.max(0,Math.min(original.length,Number(start)||0));
   const right=Math.max(left,Math.min(original.length,Number(end)||0));
   const replace=(insert,a=left,b=right)=>{const next=original.slice(0,a)+insert+original.slice(b);
    return {value:next,start:a+insert.length,end:a+insert.length};};
   const keep={value:original,start:left,end:right};
   if(key==='left'||key==='right'){const p=key==='left'?Math.max(0,left-1):Math.min(original.length,right+1);return {value:original,start:p,end:p};}
   if(key==='clear')return replace('',0,original.length);
   if(key==='backspace'){if(left!==right)return replace('');return left?replace('',left-1,left):keep;}
   if(key==='sign'){
    const exp=original.toLowerCase().indexOf('e');
    if(exp>=0&&left>exp)return original[exp+1]==='-'?replace('',exp+1,exp+2):replace('-',exp+1,exp+1);
    return original.startsWith('-')?replace('',0,1):replace('-',0,0);
   }
   const base=original.slice(0,left)+original.slice(right);
   if(key==='exp')return /e/i.test(base)||!/\d/.test(base)?keep:replace('e');
   if(key==='dot')return /e/i.test(base)||base.split(/e/i)[0].includes('.')?keep:replace('.');
   if(!/^[0-9]$/.test(key)||original.length>=48)return keep;
   return replace(key);
  }
  let padPosition=null;
  function openNumericPad(input,title,commit){
   if(!touchNumeric||!input)return;
   pad?.close?.();pad=null;
   const host=editorRegion?.closest?.('#'+PAGE)||null;
   const pop=units.popover.create(host,{
    variant:'picker',title:title||tr('数值','Value'),role:'dialog',className:'dkts-numeric-pad',
    ariaLabel:'科学计数法数字键盘',anchor:padPosition?null:input,placement:'bottom-start',
    dismissOnOutside:true,offset:4,
    onClose:()=>{if(pad===pop)pad=null;input.classList?.remove?.('dkts-numeric-active');}
   });
   pad=pop;
   input.classList?.add?.('dkts-numeric-active');
   const display=fsproField(pop.body,{kind:'input',controlOnly:true,className:'dkts-numeric-display',
    attributes:{'aria-label':title},value:input.value,inputMode:'none'});
   const value=display.control;
   const issue=units.note.create(pop.body,{variant:'warning',text:tr('请输入有效数字，例如 -1e-6','Enter a valid number, such as -1e-6')});
   issue.hidden=true;
   const accept=()=>{
    const draft=value.value.trim();
    if(draft&&(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(draft)||!Number.isFinite(Number(draft)))){
     issue.hidden=false;value.focus();return;
    }
    commit(draft);
    pop.close();if(pad===pop)pad=null;
   };
   value.addEventListener('input',()=>{issue.hidden=true;});
   value.addEventListener('keydown',event=>{
    if(event.key==='Enter'){event.preventDefault();accept();}
    else if(event.key==='Escape'){event.preventDefault();pop.close();}
   });
   const press=key=>{
    if(key==='done'){accept();return;}
    const next=numericKeyEdit(value.value,value.selectionStart??value.value.length,value.selectionEnd??value.value.length,key);
    value.value=next.value;value.focus();value.setSelectionRange?.(next.start,next.end);
    issue.hidden=true;
   };
   const row=(className,keys)=>{
    const group=units.layout.create(pop.body,{variant:'identity',className:'dkts-keypad-row '+className});
    for(const [key,label,aria] of keys)units.action.create(group,{id:'numeric-'+key,label,direct:true,
     variant:key==='done'?'primary':'quiet',title:aria||label,
     className:'dkts-key-'+key,onInvoke:()=>press(key)});
   };
   row('dkts-keypad-functions',[['sign','±','切换正负号'],['exp','×10ⁿ','科学计数法指数'],['clear',tr('清空','Clear'),'清空数值']]);
   row('dkts-keypad-grid',[['7','7'],['8','8'],['9','9'],['4','4'],['5','5'],['6','6'],['1','1'],['2','2'],['3','3'],
    ['dot','.','小数点'],['0','0'],['backspace','⌫','退格']]);
   row('dkts-keypad-foot',[['left','‹','光标左移'],['right','›','光标右移'],['done',tr('完成','Done')]]);
   value.focus();
   value.setSelectionRange?.(0,value.value.length);
   const place=(x,y)=>{padPosition={x,y};pop.reposition({anchor:null,point:{clientX:x,clientY:y}});};
   if(padPosition)place(padPosition.x,padPosition.y);
   else if(host&&pop.element){
    const field=input.getBoundingClientRect(),area=host.getBoundingClientRect();
    const footer=host.ownerDocument.getElementById('statusBar')?.getBoundingClientRect();
    const box=pop.element.getBoundingClientRect(),height=box.height,width=box.width;
    const bottom=Math.min(area.bottom,footer?.top||area.bottom)-8;
    const below=field.bottom+4,above=field.top-height-4;
    // Never cover the field being edited: below, else above, else beside it.
    let x=field.left,y=below;
    if(below+height>bottom){
     if(above>=area.top+8)y=above;
     else{y=Math.max(area.top+8,Math.min(field.top,bottom-height));
      x=field.right+8+width<=area.right?field.right+8:Math.max(area.left+8,field.left-width-8);}
    }
    pop.reposition({anchor:null,point:{clientX:x,clientY:y}});
   }
   // Drag from the title bar (not the close button).
   const handle=pop.header?.element;
   if(handle){
    handle.classList?.add?.('dkts-keypad-handle');
    let drag=null;
    handle.addEventListener('pointerdown',event=>{
     if(event.target?.closest?.('[data-dkds-unit-close],button'))return;
     const rect=pop.element.getBoundingClientRect();
     drag={id:event.pointerId,dx:event.clientX-rect.left,dy:event.clientY-rect.top};
     handle.setPointerCapture?.(event.pointerId);event.preventDefault();
    });
    handle.addEventListener('pointermove',event=>{
     if(!drag||event.pointerId!==drag.id)return;
     event.preventDefault();place(event.clientX-drag.dx,event.clientY-drag.dy);
    });
    const end=event=>{if(drag&&event.pointerId===drag.id)drag=null;};
    handle.addEventListener('pointerup',end);handle.addEventListener('pointercancel',end);
   }
  }
  function scalarField(host,label,value,commit,disabled=false,attributes={},readOnly=false,live=false){
   if(readOnly)return fsproField(host,{kind:'input',label,value,attributes,readOnly});
   let committed=String(value??'').trim();
   const save=value=>{committed=String(value??'').trim();commit(value);};
   const field=fsproField(host,{kind:'input',label,value,attributes,
    inputMode:touchNumeric?'none':'decimal',disabled,
    onFocus:event=>openNumericPad(event.target,label||attributes['aria-label'],next=>{
     event.target.value=next;save(next);
    }),
    onInput:live?event=>save(event.target.value):undefined,
    onBlur:event=>{
     if(!touchNumeric&&String(event.target.value??'').trim()!==committed)
      save(event.target.value);
    }
   });
   return {...field,setValue:next=>{
    committed=String(next??'').trim();
    if(field.control)field.control.value=next;
   }};
  }
  function numericField(host,logical,key,label,value,disabled=false){
   return validatedField(host,label,value,logical+'.'+key,
    v=>model.edit(state(),logical,{[key]:v}),{disabled,ariaLabel:logical+' '+label});
  }
  function saveField(pageId,path,label,value,edit){
   const issues=fieldIssues.get(pageId)||new Map();
   let page;
   try{
    const next=edit(value);
    saveProject(next);
    page=next.pages.find(item=>item.id===pageId);
    issues.delete(path);
   }catch(error){
    issues.set(path,{path,label,message:planMessage(error),value});
   }
   if(issues.size)fieldIssues.set(pageId,issues);
   else fieldIssues.delete(pageId);
   refreshParameterIssue(page||active());
  }
  function validatedField(host,label,value,path,edit,{disabled=false,ariaLabel=label,text=false}={}){
   const pageId=editorPageId;
   const change=value=>saveField(pageId,path,ariaLabel,value,edit);
   const raw=fieldIssues.get(pageId)?.get(path)?.value??value;
   const attributes={'aria-label':ariaLabel,'data-dkts-parameter-path':path};
   return text?fsproField(host,{kind:'input',label,value:raw,attributes,onInput:event=>change(event.target.value)}):
    scalarField(host,label,raw,change,disabled,attributes,false,true);
  }
  const logicalNames=Object.freeze({S:'Source',D:'Drain',G:'Gate',B:'Body'});
  const peakVoltage=segment=>Math.max(Math.abs(Number(segment.start)),Math.abs(Number(segment.stop)));
  function terminalPeaks(page,terminal){
   if(terminal.role==='X')return page.sweep.xSegments.map(peakVoltage);
   if(terminal.role==='P'&&page.sweep.pEnabled)return page.sweep.pSegments.map(peakVoltage);
   return [Math.abs(Number(terminal.bias))];
  }
  function currentRanges(terminal,peaks){
   if(terminal?.sourceMode!=='voltage')return null;
   return measurementRuntime.currentRanges?.(terminal.resource,peaks)??null;
  }
  function rangeChoices(available,saved,{auto=true}={}){
   const selected=available?.some(value=>value===Number(saved));
   const choices=available?.map(value=>{
    const formatted=value===1?'1':value.toExponential();
    return {value:value===Number(saved)?String(saved):formatted,label:formatted};
   })||[];
   if(auto)choices.unshift({value:'auto',label:'Auto'});
   const invalid=saved&&saved!=='auto'&&!selected;
   if(invalid)choices.push({value:saved,selected:true,disabled:true,label:String(saved)+' · '+
    (available===null?tr('待核验','Unverified'):tr('不适用','Unsupported'))});
   const help=available===null?tr('连接仪器并核验该 SMU 后显示可用量程。','Connect and verify the mapped SMU to see its ranges.'):
    tr('按实装 SMU、前放和所设电压筛选。','Filtered by the installed SMU, preamp and configured voltage.');
   return {choices,invalid:Boolean(invalid),help};
  }
  function terminalChoice(host,spec){
   const wrap=units.layout.create(host,{variant:'identity',className:'dkts-terminal-choice'});
   const selected=spec.options.some(option=>option.value===spec.value)&&logicalNames[spec.value];
   const field=fsproField(wrap,{...spec,controlDataset:{...spec.controlDataset,
    dktsTerminalChoice:selected?spec.value:''}});
   for(const option of field.control?.options||[]){
    if(logicalNames[option.value])option.setAttribute('data-dkts-terminal-tone',option.value);
   }
   if(selected){
    const badge=renderTerminalBadge(wrap,spec.value);
    badge?.classList?.add('dkts-terminal-selected');
    badge?.setAttribute?.('aria-hidden','true');
   }
   return field;
  }
  const speedOptions=()=>['Fast','Normal','Quiet'].map(value=>({value,label:t(value)}));
  const isSmu=term=>/^SMU[1-9]$/.test(term?.resource||'');
  const scanPortOptions=(p,axis)=>{
   const other=axis==='X'?'P':'X';
   return p.terminals.filter(term=>isSmu(term)&&
    term.role!==other).map(term=>({value:term.logical,label:t(logicalNames[term.logical])}));
  };
  function assignSweepPort(axis,logical){
   const term=active().terminals.find(row=>row.logical===logical);
   if(!isSmu(term)){
    ctx.status.set('Xsweep/Psweep 必须选择已分配的 SMU 端口');return;
   }
   commitTransaction(()=>{const next=model.edit(state(),logical,{role:axis});if(sweepIssue?.key==='port'&&sweepIssue.axis===axis)sweepIssue=null;return next;});
  }
  function setPsweepEnabled(enabled){
   commitTransaction(()=>{
    let next=state(),page=next.pages.find(row=>row.id===next.activeId);
    if(enabled&&!page.terminals.some(term=>term.role==='P'&&isSmu(term))){
     const candidate=page.terminals.find(term=>term.logical==='G'&&
      isSmu(term)&&term.role!=='X')||
      page.terminals.find(term=>isSmu(term)&&term.role!=='X');
     if(!candidate)throw Error('Psweep 已启用，请先为其分配独立 SMU');
     next=model.edit(next,candidate.logical,{role:'P'});
    }
    return model.editSweep(next,{pEnabled:Boolean(enabled)});
   });
  }
  function renderSweepAxis(host,p,axis){
   const sw=p.sweep,isP=axis==='P',enabled=!isP||sw.pEnabled;
   const current=p.terminals.find(term=>term.role===axis&&isSmu(term));
   const fallback=p.terminals.find(term=>term.logical===(isP?'G':'D')&&isSmu(term));
   const selected=current||(!enabled?fallback:null);
   const available=scanPortOptions(p,axis);
   const panel=units.panel.create(host,{variant:'headed',title:isP?'Psweep':'Xsweep',
    meta:t(isP?'Outer Sweep':'Inner Sweep'),sizing:'content',className:'dkts-sweep-axis',actionHost:true});
   panel.element?.setAttribute?.('data-dkts-sweep-panel',axis);
   const missingPort=sweepIssue?.pageId===p.id&&sweepIssue.axis===axis&&sweepIssue.key==='port';
   panel.header?.element?.setAttribute?.('data-dkts-axis',axis);
   panel.header?.title?.setAttribute?.('data-dkts-axis',axis);
   const controls=units.layout.create(panel.header?.actionHost||panel.header?.actions,
    {variant:'identity',className:'dkts-sweep-header-controls'});
   if(isP)units.check.create(controls,{kind:'checkbox',label:t('启用'),checked:sw.pEnabled,
    className:'dkts-psweep-enable',onChange:event=>setPsweepEnabled(event.target.checked)});
   const portGroup=units.layout.create(controls,{variant:'identity',className:'dkts-sweep-header-field'});
   const portField=terminalChoice(portGroup,{kind:'select',label:false,controlOnly:true,
    value:selected?.logical||'',options:selected?available:[{value:'',label:tr('选择端子','Select terminal')},...available],
    className:'dkts-sweep-head-port',controlClassName:'dkts-sweep-head-control',
    controlDataset:{dktsFsproHeadControl:'port'},
    attributes:{'aria-label':(isP?'Psweep':'Xsweep')+' '+tr('扫描端子','Sweep terminal'),'data-dkts-sweep-key':'port',...(missingPort?{'aria-invalid':'true'}:{})},
    disabled:!available.length,onChange:event=>assignSweepPort(axis,event.target.value)});
   // Core's header select minimum applies to general-purpose fields. Sweep
   // selectors only show a terminal badge and arrow.
   if(portField.control?.style)Object.assign(portField.control.style,{
    width:'var(--dkts-sweep-terminal-width,62px)',minWidth:'0'
   });
   const repeatGroup=units.layout.create(controls,{variant:'identity',className:'dkts-sweep-header-field'});
   const repeatLabel=units.note.create(repeatGroup,{variant:'meta',text:t('重复')});
   repeatLabel?.setAttribute?.('data-dkts-sweep-control-label','true');
   const repeatKey=isP?'pRepeats':'xRepeats',repeatName=(isP?'Psweep':'Xsweep')+' '+tr('重复次数','Repeat count');
   fsproField(repeatGroup,{kind:'number',inputType:'number',label:false,controlOnly:true,
    value:fieldIssues.get(p.id)?.get(repeatKey)?.value??sw[repeatKey],min:1,max:10000,step:1,
    className:'dkts-sweep-repeat',controlClassName:'dkts-sweep-repeat-control',
    controlDataset:{dktsFsproHeadControl:'repeat'},
    attributes:{'aria-label':repeatName,'data-dkts-parameter-path':repeatKey},
    disabled:!enabled,onInput:event=>saveField(p.id,repeatKey,repeatName,event.target.value,
     value=>model.editSweep(state(),{[repeatKey]:value}))});
   units.action.create(controls,{id:'add-segment-'+axis,label:'＋',title:tr('新增扫描段','Add sweep segment')+' · '+(isP?'Psweep':'Xsweep'),
    variant:'quiet',enabled:enabled,onInvoke:()=>commitTransaction(()=>model.addSegment(state(),axis))});
   if(isP&&!enabled){
    panel.element?.setAttribute?.('data-dkts-psweep-off','true');
    panel.header?.title?.setAttribute?.('data-dkds-tooltip',t('固定偏置 · Psweep 未启用'));
    return;
   }
   if(missingPort)units.note.create(panel.body,{variant:'warning',text:sweepIssue.message});
   const segments=isP?sw.pSegments:sw.xSegments;
   const list=units.layout.create(panel.body,{variant:'stack-compact',className:'dkts-sweep-segments'});
   const head=units.layout.create(list,{variant:'identity',className:'dkts-sweep-segment-head'});
   for(const label of ['#','Start (V)','Stop (V)','Step (V)','Range (A)','Speed',''])
    units.note.create(head,{variant:'meta',text:t(label)});
   for(const [index,saved] of segments.entries()){
    const draft=segmentDrafts.get(p.id)?.get(axis+'-'+index);
    const segment={...saved,...draft?.values};
    const fieldAttributes=(key,name)=>({
     'aria-label':name,'data-dkts-sweep-key':key,
     'data-dkts-parameter-path':axis+'.'+index+'.'+key
    });
    const row=units.layout.create(list,{variant:'identity',className:'dkts-sweep-segment'});
    row?.setAttribute?.('data-dkts-segment',String(index+1));
    row?.setAttribute?.('data-dkts-sweep-row',axis+'-'+index);
    const number=units.note.create(row,{variant:'meta',text:String(index+1),className:'dkts-sweep-index'});
    number?.setAttribute?.('data-dkts-segment-index',String(index+1));
    for(const [key,label] of [['start','Start (V)'],['stop','Stop (V)'],['step','Step (V)']]){
     const linked=key==='start'&&index>0;
     const attributes=fieldAttributes(key,axis+' '+label+' segment '+(index+1));
     if(linked)attributes['data-dkds-tooltip']=tr('起始值随上一段的终止值更新。','The start follows the previous segment’s stop.');
     scalarField(row,t(label),segment[key],value=>changeSegment(axis,index,key,value,true),false,
      attributes,linked,true);
    }
    const range=rangeChoices(currentRanges(current,[peakVoltage(segment)]),segment.range);
    fsproField(row,{kind:'select',label:t('Range (A)'),value:segment.range,
     options:range.choices,className:'dkts-sweep-field',
     attributes:{...fieldAttributes('range',t('Range (A)')+' '+axis+' '+(index+1)),
      'data-dkds-tooltip':range.help+' '+tr('Auto 沿用端子量程。','Auto follows the terminal range.'),
      ...(range.invalid?{'aria-invalid':'true'}:{})},
     onChange:event=>changeSegment(axis,index,'range',event.target.value)});
    fsproField(row,{kind:'select',label:t('Speed'),value:segment.speed||'Normal',
     options:speedOptions(),className:'dkts-sweep-field',
     attributes:fieldAttributes('speed',axis+' Speed segment '+(index+1)),
     onChange:event=>changeSegment(axis,index,'speed',event.target.value)});
    const removeHost=units.layout.create(row,{variant:'identity',className:'dkts-sweep-remove'});
    units.action.create(removeHost,{id:'remove-'+axis+'-'+index,label:'×',title:t('删除此扫描段'),
     variant:'quiet',enabled:segments.length>1,
     onInvoke:()=>removeSweepSegment(axis,index)});
   }
  }
  function renderTerminalBadge(host,logical){
   const badge=units.note.create(host,{variant:'meta',className:'dkts-terminal-badge',text:t(logicalNames[logical])});
   badge?.setAttribute?.('data-dkts-terminal-badge',logical);
   badge?.setAttribute?.('data-dkts-terminal-tone',logical);
   return badge;
  }
  function renderTerminalCaption(host,terminal,unit=''){
   const caption=units.layout.create(host,{variant:'identity',className:'dkts-terminal-caption'});
   renderTerminalBadge(caption,terminal.logical);
   if(terminal.resource!=='None')units.note.create(caption,{variant:'meta',text:terminal.resource+unit});
  }
  function pulsePort(page,values){
   const mapped=page.terminals.find(term=>term.logical===values.terminal)?.resource||'None';
   const resource=page.kind==='pulse'||values.testMode==='bias-steps'?measurementRuntime.resolvePulsePort(mapped,values.channel):mapped;
   const inventory=measurementRuntime.status().connection.inventory;
   const match=/^(SMU|PMU)([1-9])(?:-([12]))?$/.exec(resource);
   const slot=inventory?.slots?.find(row=>row.family===match?.[1]&&row.channel===Number(match?.[2]));
   const pmuVerified=slot?.family==='PMU'&&slot.physicalIdentityVerified===true&&slot.ratingsVerified===true;
   const withRpm=slot?.rpmChannels?.includes(Number(match?.[3]||values.channel))===true;
   return {resource,match,slot,pmuVerified,withRpm};
  }
  const captureBudget=(result,rate)=>hardware.getPmuCaptureBudget((result.captureWindowS??result.windowS)*(result.totalSweepPoints||result.points)*result.pulseCount,
   result.captureWindowS??result.windowS,rate,{pulseCount:result.pulseCount,sweepPoints:result.points,stepPoints:result.secondary?.points||1});
  const pulseParts=result=>result.segments?.map(item=>item.summary)||[result];
  function pulseCaptureChecks(result){
   const x=pulseParts(result),psweep=result.secondary?.segments;
   if(!psweep)return {x,p:x.filter(part=>part.secondary).map(part=>({...part.secondary,totalSweepPoints:part.totalSweepPoints}))};
   const totalSweepPoints=Math.max(...x.map(part=>part.points));
   return {x,p:psweep.map(({summary})=>({...summary,points:1,totalSweepPoints}))};
  }
  function pulseCompatibility(values,result,budget=captureBudget(result,result.rateHz)){
   const measured=hardware.getPulseTimingRecommendation(result.rangeV,null,true,'pmu',false,result.peakV);
   const timing=measured.kxciInterfaceTiming;
   const toSeconds=key=>Number(values[key])*1e-6;
   const period=toSeconds('periodUs'),flat=toSeconds('widthUs');
   const rise=toSeconds('riseUs'),fall=toSeconds('fallUs'),delay=toSeconds('delayUs');
   const width=flat+(rise+fall)/2;
   const offTime=period-delay-flat-rise-fall;
   const edgeMin=Math.max(timing.transitionMinS,measured.transitionMinS);
   if(period<Math.max(timing.periodMinS,measured.periodMinS)||period>Math.min(timing.periodMaxS,measured.periodMaxS)||
      width<Math.max(timing.pulseWidthMinS,measured.pulseWidthMinS)||rise<edgeMin||fall<edgeMin||
      rise>timing.transitionMaxS||fall>timing.transitionMaxS||rise>width||
      (delay>0&&delay<timing.delayStepS)||offTime<=timing.minOffTimeS+1e-15)
    return tr('周期、平顶或边沿不满足所选 PMU 电压档的 KXCI 时序限制。',
     'Period, flat top or transitions exceed the KXCI limits for this PMU range.');
   if(budget.kxciBoundaryStatus!=='within-published-range')
    return tr('采样率和测量窗口达到或超出 KXCI 每通道点数边界。','Rate and measure windows reach or exceed the KXCI per-channel point limit.');
   return '';
  }
  function plannedTimingDraft(p){
   if(!timingDrafts.has(p.id))timingDrafts.set(p.id,{settings:JSON.parse(JSON.stringify(p.timing))});
   return timingDrafts.get(p.id);
  }
  function terminalInputRow(host,logical,resource){
   const band=dcLayout(host,'dkts-dc-terminal');
   const identity=dcLayout(band,'dkts-dc-terminal-id');
   const labelRow=dcLayout(identity,'dkts-dc-terminal-label');
   units.note.create(labelRow,{variant:'meta',className:'dkts-terminal-badge dkts-dc-terminal-symbol',text:logical})
    ?.setAttribute?.('data-dkts-terminal-tone',logical);
   const caption=dcLayout(labelRow,'dkts-dc-terminal-caption');
   units.note.create(caption,{variant:'meta',className:'dkts-dc-terminal-name',text:t(logicalNames[logical])});
   units.note.create(caption,{variant:'meta',className:'dkts-dc-terminal-resource',
    text:resource==='None'?t('None'):resource.replace(/^SMU(\d)$/,'SMU $1')});
   const settings=dcLayout(band,'dkts-dc-terminal-modes');
   const modeFields=dcLayout(settings,'dkts-dc-mode-fields');
   const segments=dcLayout(band,'dkts-dc-segments');
   return {band,identity,settings,modeFields,segments};
  }
  function pulseSourceMode(host,logical,ground,family,key){
   const value=ground?'common':'voltage',label=tr('模式','Mode');
   const field=dcSelect(host,label,value,[{value,label:ground?'Common':'Voltage'}],null,
    {key,terminal:logical,disabled:true});
   const help=ground?tr('GNDU 是公共地。','GNDU is the common ground.'):family==='PMU'?
    tr('4225-PMU 输出电压，可同时测量电压和电流。','The 4225-PMU sources voltage and can measure voltage and current.'):
    tr('当前 SMU 脉冲由 mpulse 输出电压并读取 V/I。','The current SMU pulse uses mpulse to source voltage and measure V/I.');
   timeHelp(field.label,label,help);
  }
  function sweepSegmentActions(line,{removeId,addId,index,rows,allowAdd=true,editable=true,blockedTitle,remove,add}){
   const actions=dcLayout(line,'dkts-dc-segment-actions');
   const button=(id,icon,label,title,enabled,onInvoke)=>{
    const control=units.action.create(actions,{id,label:'',title,variant:'secondary',direct:true,enabled,onInvoke}).element;
    control?.setAttribute?.('data-dkts-segment-icon',icon);
    control?.setAttribute?.('aria-label',label);
   };
   const removeLabel=tr('删除扫描段','Remove sweep segment');
   const addLabel=tr('新增扫描段','Add sweep segment');
   button(removeId,'minus',removeLabel,removeLabel,editable&&rows>1,remove);
   if(index===rows-1)button(addId,'plus',addLabel,allowAdd?addLabel:blockedTitle,editable&&allowAdd&&rows<16,add);
  }
  function renderPulseSweepInputs(host,hardwareFields,page,values,put,refresh){
   const roles=[
    {value:'off',label:tr('未启用','Off')},{value:'x',label:'Xsweep'},
    {value:'psweep',label:'Psweep'},{value:'condition',label:'Condition'}
   ];
   const groundRef=page.terminals.find(term=>term.resource==='GNDU')?.logical||'GND';
   for(const logical of ['D','G','S','B']){
    const mapping=page.terminals.find(term=>term.logical===logical)?.resource||'None';
    const outer=values.secondary?.terminal===logical,primary=values.terminal===logical;
    const config=primary?values:outer?values.secondary:null,prefix=outer?'secondary.':'';
    if(!config&&mapping==='None')continue;
    // P1-03: a terminal on a directly wired SMU holds a fixed DC bias while the
    // PMU pulses (KXCI user mode, read back before EXECUTE).
    if(!config&&/^SMU[1-8]$/.test(mapping)){
     const term=page.terminals.find(row=>row.logical===logical);
     const {band,identity,settings,modeFields,segments}=terminalInputRow(host,logical,mapping);
     band?.setAttribute?.('data-dkts-pulse-terminal',logical);band?.setAttribute?.('data-dkts-pulse-role','smu-bias');
     dcSelect(identity,tr('参考','Ref'),groundRef,[{value:groundRef,label:groundRef}],null,{key:'pulse-ref-'+logical,terminal:logical,disabled:true});
     dcSelect(modeFields,tr('模式','Mode'),'voltage',[{value:'voltage',label:'Voltage'}],null,{key:'pulse-mode-'+logical,terminal:logical,disabled:true});
     dcSelect(settings,tr('方法','Method'),'bias',[{value:'bias',label:tr('SMU 偏置','SMU bias')}],null,{key:'pulse-method-'+logical,terminal:logical,disabled:true});
     const fields=dcLayout(dcLayout(segments,'dkts-dc-primary'),'dkts-dc-segment-fields');
     const bias=validatedField(fields,tr('设定值 (V)','Value (V)'),term.bias,logical+'.bias',value=>model.edit(state(),logical,{bias:value}),{ariaLabel:logical+' '+tr('SMU 固定偏置 (V)','SMU fixed bias (V)')});
     validatedField(fields,tr('限流 (A)','Limit (A)'),term.compliance,logical+'.compliance',value=>model.edit(state(),logical,{compliance:value,complianceMode:'custom'}),{ariaLabel:logical+' '+tr('SMU 偏置限流 (A)','SMU bias limit (A)')});
     if(bias?.label)timeHelp(bias.label,tr('SMU 固定偏置','SMU fixed bias'),tr(
      '脉冲期间由该 SMU 保持此电压；0 V 时不输出。经 RPM 连接的 SMU（SMU1/SMU2）不能与 PMU 同时使用。',
      'This SMU holds the voltage during the pulse; 0 V leaves it idle. RPM-attached SMUs (SMU1/SMU2) cannot be used with the PMU at the same time.'));
     continue;
    }
    if(logical==='B')continue;
    const ground=!config&&mapping==='GNDU',role=primary?'x':outer?config.role||'psweep':'off';
    const constant=ground||role==='condition';
    const port=pulsePort(page,{...values,...config,terminal:logical});
    const {band,identity,settings,modeFields,segments}=terminalInputRow(host,logical,port.resource);
    band?.setAttribute?.('data-dkts-pulse-terminal',logical);
    band?.setAttribute?.('data-dkts-pulse-role',ground?'ground':role);
    const reference=ground?'GND':groundRef;
    const staticSelect=(target,label,value,display,key)=>dcSelect(target,label,value,[{value,label:display}],null,
     {key,terminal:logical,disabled:true,ariaLabel:label?undefined:logical+' '+tr('扫描角色','Scan role')});
    staticSelect(identity,tr('参考','Ref'),reference,reference,'pulse-ref-'+logical);
    pulseSourceMode(modeFields,logical,ground,'PMU','pulse-mode-'+logical);
    const modeKey='pulse-role-'+logical;
    if(ground)staticSelect(modeFields,false,'condition','Condition',modeKey);
    else{
     const available=roles.filter(option=>primary?option.value==='x':
      outer?option.value!=='x':!values.secondary||['off','x'].includes(option.value));
     dcSelect(modeFields,false,role,available,next=>{
      if(next===role)return;
      if(next==='x')put('terminal',logical);
      else if(next==='off')put('secondary',null);
      else if(outer)put('secondary',{...values.secondary,role:next,conditionV:values.secondary.conditionV??'0'});
      else put('secondary',model.pulseCompanion(values,logical,next));
      redrawDc();
     },{key:modeKey,ariaLabel:logical+' '+tr('扫描角色','Scan role'),disabled:primary,
      help:tr('Condition 为固定偏置，Psweep 为第二扫描。','Condition applies fixed bias. Psweep adds a second sweep.')});
    }
    const set=(key,value)=>{
     if(outer)put('secondary',{...values.secondary,[key]:String(value)});
     else put(key,value);
     refresh();
    };
    const select=(target,key,zh,en,options,redraw=false)=>dcSelect(target,tr(zh,en),config[key]??options[0].value,options,
     value=>{set(key,value);if(redraw)redrawDc();},{key:'pulse-'+logical+'-'+key,path:prefix+key,terminal:logical});
    const number=(target,key,label)=>scalarField(target,label,config[key]??'',value=>set(key,value),false,
     {'data-dkts-timing-field':outer?undefined:key,'data-dkts-parameter-path':prefix+key,'aria-label':logical+' '+label},false,true);
    if(constant)staticSelect(settings,tr('方法','Method'),'constant','Constant','pulse-method-'+logical);
    else if(config)select(settings,'sweep','方法','Method',[{value:'amplitude',label:tr('幅值步进','Amplitude')},
     {value:'base',label:tr('基线步进','Base sweep')}],true);
    else staticSelect(settings,tr('方法','Method'),'off','—','pulse-method-'+logical);
    if(!config&&!ground)continue;
    const segmentLine=()=>{
     const line=dcLayout(segments,'dkts-dc-primary');
     return {line,fields:dcLayout(line,'dkts-dc-segment-fields')};
    };
    const fixedValue=tr('设定值 (V)','Value (V)');
    if(ground){
     dcInput(segmentLine().fields,fixedValue,'0',null,{readOnly:true,terminal:logical});
     continue;
    }
    const channelFields=hardwareFields(logical,port.resource);
    select(channelFields,'rangeV','电压档','Voltage range',[{value:'10',label:'10 V'},{value:'40',label:'40 V'}],true);
    if(/^PMU[1-9]$/.test(mapping))select(channelFields,'channel','卡内通道','Card channel',[{value:'1',label:'CH1'},{value:'2',label:'CH2'}],true);
    const loadLabel=tr('估计负载','Estimated load');
    pmuLoadChooser(channelFields,loadLabel,config.loadOhms,value=>set('loadOhms',value),redrawDc,
     (host,label)=>number(host,'loadOhms',label),'pulse-'+logical+'-'+prefix);
    if(constant){
     const voltage=number(segmentLine().fields,'conditionV',fixedValue);
     timeHelp(voltage.label,tr('固定偏置','Fixed bias'),tr(
      '另一路 PMU 在测试中将基线、峰值设为此电平。','The companion PMU uses this value as the base and peak level during the test.'));
     continue;
    }
    const baseSweep=config.sweep==='base';
    const extras=primary?values.xSegments:config.segments??[];
    const path=primary?'xSegments':'secondary.segments';
    const segmentList=model.pulseSweepSegments(config,extras);
    const writeSegments=rows=>{
     const [first,...remaining]=rows;
     if(primary){Object.assign(values,first);put('xSegments',remaining);}
     else put('secondary',{...values.secondary,...first,segments:remaining});
     redrawDc();
    };
    for(const [index,segment] of segmentList.entries()){
     const {line,fields}=segmentLine();
     line?.setAttribute?.(primary?'data-dkts-pulse-segment':'data-dkts-pulse-p-segment',String(index+1));
     const level=(key,label)=>index?scalarField(fields,label,segment[key],value=>{
      extras[index-1]={...extras[index-1],[key]:String(value)};
      if(primary)put('xSegments',extras);
      else put('secondary',{...values.secondary,segments:extras});
      refresh();
     },false,{'data-dkts-parameter-path':path+'.'+(index-1)+'.'+key,'aria-label':logical+' '+(index+1)+' '+label},false,true):
      number(fields,key,label);
     for(const [key,label] of [['start','Start (V)'],['stop','Stop (V)'],['step','Step (V)'],
      baseSweep?['basePeakV',tr('固定峰值 (V)','Fixed peak (V)')]:['fixedV',tr('基线 (V)','Base (V)')]])level(key,label);
     if(baseSweep&&segment.basePeakV===''){
      const legacy=level('fixedV',tr('旧单点幅值 (V)','Legacy single-point amplitude (V)'));
      timeHelp(legacy.label,tr('旧单点幅值','Legacy single-point amplitude'),
       tr('仅供缺少固定峰值的旧单点基线方案使用。','Used by older single-point base plans without an explicit peak.'));
     }
     const actionId=primary?'pulse-segment':'pulse-p-segment';
     sweepSegmentActions(line,{removeId:actionId+'-remove-'+index,addId:actionId+'-add',index,rows:segmentList.length,
      allowAdd:values.mode==='spot'||!values.secondary||values.secondary.role==='condition',
      blockedTitle:tr('双轴分段需使用点测平均','Segmented dual-axis sweeps require Spot Mean'),
      remove:()=>writeSegments(model.pulseSweepSegments(primary?values:values.secondary,extras).filter((_,i)=>i!==index)),
      add:()=>{const rows=model.pulseSweepSegments(primary?values:values.secondary,extras);writeSegments([...rows,{...rows.at(-1)}]);}});
    }
    if(outer){
     const ranges=port.pmuVerified?hardware.getPmuCurrentRanges(Number(config.rangeV),port.withRpm):[];
     select(channelFields,'currentRangeA','电流档','Current range',[{value:'',label:tr('自动','Auto')},
      ...ranges.map(range=>({value:String(range),label:formatSi(range,'A')}))],true);
     if(config.currentRangeA)select(channelFields,'rangePolicy','量程模式','Range mode',[{value:'fixed',label:tr('固定','Fixed')},
      {value:'limited-auto',label:tr('最低自动量程','Limited auto')}]);
     for(const [key,zh,en] of [['widthUs','平顶 (µs)','Flat top (µs)'],['riseUs','上升 (µs)','Rise (µs)'],
      ['fallUs','下降 (µs)','Fall (µs)'],['delayUs','首脉冲延迟 (µs)','First-pulse delay (µs)'],
      ['windowStartUs','测量延迟 (µs)','Measure delay (µs)'],['windowTimeUs','测量时间 (µs)','Measure time (µs)']])
      number(channelFields,key,tr(zh,en));
    }
   }
  }
  function renderSmuPulseTiming(host,page,pulse,put){
   const values=pulse.settings;
   const settings=()=>values.smu;
   const change=(key,value)=>put('smu',{...settings(),[key]:value},'smu.'+key);
   const field=(target,key,zh,en,logical)=>scalarField(target,tr(zh,en),settings()[key],value=>change(key,value),false,
    {'data-dkts-parameter-path':'smu.'+key,'aria-label':(logical?logical+' ':'')+tr(zh,en)},false,true);
   if(editorSection!=='sweep'){
    const panel=dcPanel(host,editorSection==='target'?tr('采集信号','Measured signals'):tr('仪器执行','Instrument execution'),'dkts-timing-panel');
    mountParameterIssue(panel);
    units.note.create(panel,{variant:'meta',text:editorSection==='target'?
     tr('每个脉冲结束前采集漏极 V/I。','Drain V/I are measured before each pulse ends.'):
     tr('4200A 用户模块采样后记录仪器计时器。','The 4200A user module records the instrument timer after each reading.')});
    return;
   }
   const input=dcPanel(host,tr('输入设置','Input settings'),'dkts-dc-input-panel');
   mountParameterIssue(input);
   const terminals=[];
   for(const logical of ['D','G','S']){
    const mapped=page.terminals.find(term=>term.logical===logical)?.resource||'None';
    const drain=logical==='D',ground=logical==='S',role=drain?'x':ground?'condition':settings().gateRole;
    if(logical==='G'&&mapped==='None'&&role==='off')continue;
    terminals.push({logical,limitKey:drain?'drainLimitA':logical==='G'&&role==='condition'?'gateLimitA':null});
    const {band,identity,settings:mode,modeFields,segments}=terminalInputRow(input,logical,mapped);
    band?.setAttribute?.('data-dkts-smu-pulse-terminal',logical);
    const fixed=(target,label,value)=>dcSelect(target,label,value,[value],null,{terminal:logical,disabled:true});
    fixed(identity,tr('参考','Ref'),ground?'GND':'S');
    pulseSourceMode(modeFields,logical,ground,'SMU','smu-pulse-mode-'+logical);
    if(drain||ground)fixed(modeFields,false,drain?'Xsweep':'Condition');
    else dcSelect(modeFields,false,role,[{value:'off',label:tr('未启用','Off')},{value:'condition',label:'Condition'}],value=>{
     change('gateRole',value);redrawDc();
    },{terminal:logical,ariaLabel:logical+' '+tr('扫描角色','Scan role'),path:'smu.gateRole'});
    fixed(mode,tr('方法','Method'),drain?'Linear Step':role==='condition'?'Constant':'—');
    const segmentLine=()=>{const line=dcLayout(segments,'dkts-dc-primary');return {line,fields:dcLayout(line,'dkts-dc-segment-fields')};};
    if(ground)dcInput(segmentLine().fields,tr('设定值 (V)','Value (V)'),'0',null,{terminal:logical,readOnly:true});
    else if(drain){
     const keys=['start','stop','step'],rows=()=>model.pulseSweepSegments(settings(),settings().segments,keys);
     const writeSegments=([first,...extras])=>{put('smu',{...settings(),...first,segments:extras});redrawDc();};
     const list=rows();
     for(const [index,segment] of list.entries()){
      const {line,fields}=segmentLine();
      line?.setAttribute?.('data-dkts-smu-pulse-segment',String(index+1));
      for(const [key,label] of [['start','Start (V)'],['stop','Stop (V)'],['step','Step (V)']]){
       if(!index)field(fields,key,label,label,logical);
       else scalarField(fields,label,segment[key],value=>{
        const extras=settings().segments.slice();
        extras[index-1]={...extras[index-1],[key]:String(value)};
        change('segments',extras);
       },false,{'data-dkts-parameter-path':'smu.segments.'+(index-1)+'.'+key,'aria-label':logical+' '+(index+1)+' '+label},false,true);
      }
      sweepSegmentActions(line,{removeId:'smu-pulse-segment-remove-'+index,addId:'smu-pulse-segment-add',index,rows:list.length,
       remove:()=>writeSegments(rows().filter((_,i)=>i!==index)),add:()=>{const current=rows();writeSegments([...current,{...current.at(-1)}]);}});
     }
    }else if(role==='condition'){
     const {fields}=segmentLine();
     field(fields,'gateV','设定值 (V)','Value (V)',logical);
    }
   }
   const bottom=dcLayout(host,'dkts-dc-bottom dkts-smu-pulse-options');
   renderDcLimitTable(bottom,terminals,[['I (A)','limitI']],(line,{logical,limitKey})=>{
    scalarField(line,false,limitKey?settings()[limitKey]:'',limitKey?value=>change(limitKey,value):null,false,
     {'data-dkts-dc-field':'limitI','data-dkts-parameter-path':limitKey?'smu.'+limitKey:undefined,
      'aria-label':logical+' I (A)',placeholder:limitKey?undefined:'—'},!limitKey,true);
   });
   const timing=dcLayout(dcPanel(bottom,tr('SMU 脉冲设置','SMU Pulse Settings'),'dkts-timing-panel',{sizing:'fill'}),'dkts-timing-fields');
   const on=field(timing,'onMs','导通时间 (ms)','On time (ms)');
   timeHelp(on.label,tr('导通时间','On time'),tr(
    '本模式设为 5–20,000 整毫秒。由 4200A 的 SMU 执行，脉冲结束前读取 V/I。',
    'This mode accepts 5–20,000 whole milliseconds. The 4200A SMU measures V/I before the pulse ends.'));
   const off=field(timing,'offMs','关断等待 (ms)','Off wait (ms)');
   timeHelp(off.label,tr('关断等待','Off wait'),tr(
    '每个脉冲结束后漏极回到 0 V，然后等待。实际点间隔还包含仪器操作时间。',
    'The drain returns to 0 V before this wait. Spacing also includes instrument overhead.'));
  }
  function renderTiming(host,p){
   const pulse=p.kind==='pulse',draft=editorPlan.draft;
   const selected=pulse?measurementRuntime.pulseSweepPlan(p,draft.settings):null;
   const values=selected?.settings||draft.settings;
   const put=(key,value,issuePath=key)=>{
    values[key]=value;
    draft.settings=values;
    const valid=updateEditorPlan(issuePath);
    if(valid&&selected?.requiresPmu&&measurementRuntime.pulseSweepPlan(p,values).settings.testMode!==values.testMode)render();
   };
   const panel=(zh,en,target=host)=>{
    const group=units.panel.create(target,{variant:'headed',title:tr(zh,en),sizing:'content',className:'dkts-timing-panel'});
    return units.layout.create(group.body,{variant:'identity',className:'dkts-timing-fields'});
   };
   const fields=(target,specs)=>{
    for(const [key,zh,en] of specs)scalarField(target,tr(zh,en),values[key],value=>{put(key,value);refreshTimingSummary();},false,
     {'data-dkts-timing-field':key,'data-dkts-parameter-path':key},false,true);
   };
   const select=(target,key,label,options)=>fsproField(target,{kind:'select',label,value:values[key],
    options:options.map(([value,label])=>({value,label})),attributes:{'data-dkts-timing-field':key,'data-dkts-parameter-path':key},
    onChange:event=>{put(key,event.target.value);render();}});
   const {resource,match,slot,pmuVerified,withRpm}=pulsePort(p,values);
   const pulseRanges=()=>{
    const ranges=pmuVerified?hardware.getPmuCurrentRanges(values.rangeV,withRpm):[];
    const options=[['',tr('自动','Auto')],...ranges.map(range=>[String(range),String(range)+' A'])];
    if(values.currentRangeA&&!ranges.includes(Number(values.currentRangeA)))
     options.push([values.currentRangeA,formatSi(values.currentRangeA,'A')+' · '+tr('待核验','Unverified')]);
    return options;
   };
   if(pulse&&values.testMode==='smu-sweep'){renderSmuPulseTiming(host,p,selected,put);return;}
   if(pulse&&values.testMode!=='sweep'){
    renderArbTiming(host,p,values,put,panel);return;
   }
   if(editorSection==='sweep'){
    if(pulse){
     const input=dcPanel(host,tr('输入设置','Input settings'),'dkts-dc-input-panel');
     mountParameterIssue(input);
     const channels=dcPanel(host,tr('PMU 通道设置','PMU channel settings'),'dkts-pulse-channel-panel');
     renderPulseSweepInputs(input,(logical,resource)=>{
      const channel=dcLayout(channels,'dkts-pulse-channel');
      units.note.create(channel,{variant:'meta',className:'dkts-pulse-channel-label',
       text:t(logicalNames[logical])+' · '+resource.replace(/^SMU(\d)$/,'SMU $1')});
      return dcLayout(channel,'dkts-pulse-channel-fields');
     },p,values,put,refreshTimingSummary);
     const basic=panel('脉冲设置 · 基本','Pulse Settings · Basic');
     fields(basic,[['periodUs','脉冲周期 (µs)','Pulse Period (µs)'],['widthUs','计划平顶时长 (µs)','Planned flat top (µs)']]);
     const advanced=panel('脉冲设置 · 高级','Pulse Settings · Advanced');
     if(['holdUs','baseDelayUs'].some(key=>Number(values[key])!==0)){
      const label=tr('清除旧版延迟','Clear legacy delays');
      const legacy=dcLayout(advanced,'dkts-pulse-legacy-delay');
      units.action.create(legacy,{id:'dkts-pulse-legacy-delay-reset',label,variant:'quiet',direct:true,onInvoke:()=>{
       put('holdUs','0');put('baseDelayUs','0');redrawDc();
      }});
      timeHelp(legacy,label,tr('保持和基线延迟的旧值为 '+values.holdUs+' / '+values.baseDelayUs+' µs。当前仪器指令使用首脉冲延迟。',
       'Saved hold / baseline delays are '+values.holdUs+' / '+values.baseDelayUs+' µs. The instrument uses first-pulse delay.'));
     }
     for(const [key,zh,en] of [['windowStartUs','测量延迟 (µs)','Measure Delay (µs)'],
      ['windowTimeUs','测量时间 (µs)','Measure Time (µs)']]){
      const field=scalarField(advanced,tr(zh,en),values[key],value=>{put(key,String(value).trim());refreshTimingSummary();},false,
       {'data-dkts-timing-field':key,'data-dkts-parameter-path':key,'placeholder':'Auto'},false,true);
      if(key==='windowTimeUs')timeHelp(field.label,tr(zh,en),tr('留空时按可用平顶窗口估算。','If blank, sampling is estimated from the available flat-top window.'));
     }
     select(advanced,'currentRangeA',tr('量程选择','Range Selection'),pulseRanges());
     if(values.currentRangeA)select(advanced,'rangePolicy',tr('量程模式','Range mode'),[['fixed',tr('固定','Fixed')],['limited-auto',tr('最低自动量程','Limited auto')]]);
     units.action.create(advanced,{id:'dkts-pulse-auto',label:tr('自动测量设置','Auto measurement settings'),
      variant:'quiet',direct:true,onInvoke:()=>{
       for(const key of ['windowStartUs','windowTimeUs','currentRangeA'])values[key]='';
       redrawDc();
      }});
     fields(advanced,[['riseUs','上升时间 (µs)','Rise (µs)'],['fallUs','下降时间 (µs)','Fall (µs)'],
      ['delayUs','首脉冲延迟 (µs)','First-pulse delay (µs)'],['pulseCount','每点脉冲数','Pulses per point']]);
    }else{
     const input=panel('输入设置','Input settings');
     const terminal=tr('读出端子','Read terminal');
     fsproField(input,{kind:'input',label:terminal,value:t(logicalNames.D)+' · '+(p.terminals.find(term=>term.logical==='D')?.resource||'None'),readOnly:true});
     const legacy=['conditionV','conditionS','holdV'];
     if(values.terminal!=='D'||legacy.some(key=>Number(values[key])!==0)){
      const label=tr('清除旧版保持偏置','Clear legacy retention bias');
      units.action.create(input,{id:'dkts-retention-clear-legacy',label,variant:'quiet',direct:true,onInvoke:()=>{
       Object.assign(values,{terminal:'D',conditionV:'0',conditionS:'0',holdV:'0'});
       put('terminal','D');render();
      }});
     }
     const schedule=panel('Time Xsweep · 保持时序','Time Xsweep · Retention schedule');
     select(schedule,'spacing',tr('取点方式','Spacing'),[['log',tr('对数','Logarithmic')],['linear',tr('线性','Linear')]]);
     fields(schedule,[['firstS','首次读出 (s)','First read (s)'],['lastS','末次读出 (s)','Last read (s)'],['points','读出点数','Read count']]);
    }
   }else if(editorSection==='target'){
    const event=panel('测量事件','Measure event');
    if(pulse){
     select(event,'mode',tr('采样方式','Acquisition'),[['spot',tr('窗内均值（Pulse I–V）','Spot mean (Pulse I–V)')],['waveform',tr('窗内波形','Window waveform')]]);
     if(values.mode==='waveform')fields(event,[['prePercent','脉冲前采样比例 (0–1)','Pre-data fraction (0–1)'],['postPercent','脉冲后采样比例 (0–1)','Post-data fraction (0–1)']]);
     const presets=['1000','10000','100000','1000000','10000000','50000000','100000000','200000000'];
     let rates=[],rateHelp='';
     try{
      const {x,p}=pulseCaptureChecks(model.timedSummary('pulse',values));
      const budgets=[...x,...p].map(part=>captureBudget(part,null));
      rates=presets.filter(rate=>budgets.every(budget=>Number(rate)>=budget.minSampleRateHz&&Number(rate)<=budget.kxciMaxSampleRateHz&&
       Math.ceil(Number(rate)*budget.totalMeasureDurationS-1e-9)<budget.interfaceMaxGeneratedPointsPerChannel));
      rateHelp=tr('KXCI 采样范围 ','KXCI sample rate ') +
       Math.ceil(Math.max(...budgets.map(budget=>budget.minSampleRateHz)))+' – '+Math.floor(Math.min(...budgets.map(budget=>budget.kxciMaxSampleRateHz)))+
       tr(' Sa/s（上限待核验）',' Sa/s (boundary pending verification)');
     }catch{}
     const selected=rates.find(rate=>Number(rate)===Number(values.rateHz));
     const customLabel=tr('自定义整数采样率','Custom integer rate');
     const rateLabel=tr('采样率 (Sa/s)','Sample rate (Sa/s)');
     const sampleRate=dcSelect(event,rateLabel,draft.customRate?'custom':selected||'custom',
      [...rates.map(value=>({value,label:Number(value).toLocaleString(language)})),{value:'custom',label:customLabel}],
      value=>{
       draft.customRate=value==='custom';
       if(value!=='custom')put('rateHz',value);
       render();
      },{key:'pulse-rate-preset',path:'rateHz'});
     if(rateHelp)timeHelp(sampleRate.label,rateLabel,rateHelp);
     if(draft.customRate||!selected)fields(event,[['rateHz','自定义采样率 (Sa/s)','Custom rate (Sa/s)']]);
    }else fields(event,[['readV','读出偏置 (V)','Read bias (V)'],['readSettleS','读出稳定等待 (s)','Read settling time (s)'],['complianceA','SMU 电流保护 (A)','SMU compliance (A)']]);
   }else{
    const strategy=panel('仪器与调度','Instrument and scheduling');
    if(pulse){
     const timing=dcLayout(strategy,'dkts-bias-column-caption');
     units.note.create(timing,{variant:'meta',text:'4225-PMU'});
     timeHelp(timing,'4225-PMU',tr('脉冲与测量窗口由仪器定时。','The instrument times the pulse and measurement window.'));
    }else{
     const note=units.note.create(strategy,{variant:'meta',text:tr('SMU 单点读出','SMU spot read')});
     timeHelp(note,tr('保持计时','Retention timing'),tr(
      '从开始测试计时。各次读出之间关闭输出。R–t 使用收到仪器读数的实际时间，原始表同时保留计划时间与仪器时间。',
      'Timing starts with the test. Outputs are off between spot reads. R–t uses actual receipt time. The raw table preserves scheduled and instrument times.'));
    }
   }
   const checks=panel('方案校验','Plan checks');
   if(pulse&&editorSection!=='sweep')mountParameterIssue(checks);
   const summary=pulse?dcLayout(checks,'dkts-plan-summary'):checks;
   function refreshTimingSummary(){
    summary.replaceChildren();
   try{
    const result=model.timedSummary(p.kind,values);
    units.note.create(summary,{variant:'meta',text:pulse?`${result.points}${result.secondary&&values.secondary?.role!=='condition'?' × '+result.secondary.points:''} ${tr('扫描点','sweep points')} × ${result.pulseCount} ${tr('脉冲','pulses')}`:
     `${result.points} ${tr('次读出','reads')} · ${result.firstS}–${result.lastS} s · ${tr('稳定等待','Settle')} ${result.readSettleS} s`});
    units.note.create(summary,{variant:'meta',text:resource+(slot?.physicalIdentityVerified===true?
     ' · '+String(slot.physicalModel||slot.family)+(withRpm?' + RPM':''):' · '+tr('模块待核验','Module unverified'))});
    let reason='';
    if(pulse){
     const parts=pulseParts(result);
     const budgets=parts.map(part=>captureBudget(part,part.rateHz));
     const nested=result.secondary?.segments;
     const occurrences=nested?result.secondary.points:1;
     units.note.create(summary,{variant:'meta',text:tr('Xsweep 通道预计采样点','Estimated samples on Xsweep channel')+' '+
      occurrences*budgets.reduce((n,budget)=>n+budget.sampleCountAtSelectedRate,0)});
     if(nested)units.note.create(summary,{variant:'meta',text:tr('仪器采集 ','Instrument runs ')+occurrences*parts.length});
     reason=parts.map((part,index)=>pulseCompatibility(values,part,budgets[index])).find(Boolean)||'';
     if(!reason&&(Number(values.holdUs)!==0||Number(values.baseDelayUs)!==0))
      reason=tr('保留的旧保持或基线延迟暂无 KXCI 映射。','Legacy hold or base delay awaits KXCI mapping.');
     if(!reason&&result.loadOhms!==null&&result.peakV>hardware.getPulseOutputLimits('pmu',result.rangeV,result.loadOhms).maxVoltageV)
      reason=tr('所设峰值超过当前负载下的电压估算上限。','The peak exceeds the estimated voltage limit at this load.');
     else if(!reason&&!pmuVerified)reason=tr('请为该端子选择脉冲通道，或在仪器连接菜单确认 RPM 接线。','Select a pulse channel for this terminal or confirm its RPM wiring in the instrument menu.');
     else if(!reason&&values.currentRangeA&&!hardware.getPmuCurrentRanges(result.rangeV,withRpm).includes(Number(values.currentRangeA)))
      reason=tr('请选择与该 PMU 通道及 RPM 配置匹配的电流档。','Select a current range for this PMU channel and RPM configuration.');
    }else if(slot?.family!=='SMU')reason=tr('该逻辑端子需映射到实装 SMU。','Map this terminal to an installed SMU.');
    else{
     // Retention summaries carry readV (plus legacy condition/hold levels), not peakV.
     const peakV=result.peakV??Math.max(...['readV','conditionV','holdV'].map(key=>Math.abs(Number(result[key]??values[key]))||0));
     const limits=hardware.getSmuLimits(slot,peakV,result.complianceA);
     if(!limits.known||limits.requiresInterlock)reason=tr('SMU 额定值或现场互锁待核验。','Verify the SMU rating or physical interlock.');
    }
    if(reason)units.note.create(summary,{variant:'warning',text:reason});
   }catch(error){if(!pulse)units.note.create(summary,{variant:'warning',text:planMessage(error)});}
   }
   refreshTimingSummary();
  }

  function createPlanPlot(host,page,title,xTitle,yTitle,getData,displayItems,renderControls){
   const card=units.panel.create(host,{variant:'plot-card',header:false,sizing:'content',className:'dkts-plan-plot-card'});
   // The Core plot card keeps a 340px minimum: let the plot fill it rather than
   // leave a blank band under the axes.
   if(card.body)units.layout.apply(card.body,{variant:'identity',geometry:{display:'flex',flexDirection:'column',flex:'1 1 auto',minHeight:'0'}});
   const header=units.header.create(card.body,{kind:'plot',variant:'plot',title,actionHost:true});
   const actions=dcLayout(header.actions,'dkts-frame-actions');
   const viewAction=units.action.create(actions,{id:'dkts-plan-display',label:()=>ICON_SPACER,title:tr('显示','View'),menu:true,variant:'quiet',items:displayItems});
   viewAction?.element?.setAttribute?.('data-dkts-icon-action','view');
   const dataAction=units.action.create(actions,{id:'dkts-plan-data',label:()=>ICON_SPACER,title:t('数据'),menu:true,variant:'quiet',items:()=>{
    const rows=getData().rows;
    return [
     {id:'dkts-plan-csv',label:tr('导出计划 CSV','Export plan CSV'),enabled:rows.length>0,
      onInvoke:()=>{
       const columns=Object.keys(rows[0]).map(key=>({name:key,values:rows.map(row=>row[key])}));
       return ctx.io.saveCsv(ctx.io.csv.table({columns,rowCount:rows.length}),'DKTS_plan_'+page.id+'.csv');
      }},
     {id:'dkts-plan-measured',label:tr('打开实测图窗','Open measured plots'),onInvoke:()=>showPageGraphs(page.id)}
    ];
   }});
   dataAction?.element?.setAttribute?.('data-dkts-icon-action','data');
   renderControls?.(card.body);
   const plotHost=dcLayout(card.body,'dkts-plan-plot');
   const view=units.plotView.adopt('dkts-plan-'+page.id,card.element,{
    variant:'complete',title,plot:plotHost,header:header.element,actionsHost:header.actions,
    placements:['home','left','right','bottom','float','global'],stateVersion:'dkts-plan-v1',
    fileStem:'DKTS_plan_'+page.id,images:true,copy:true,csv:false
   });
   const plot=units.scientificPlot.create(plotHost,{variant:'curve',source:'dkts-plan-'+page.id,xTitle,yTitle,xTickFormat:axisSiFormat,yTickFormat:yAxisSiFormat,
    getCurves:()=>getData().curves,getMarkers:()=>getData().markers,
    ...(renderControls?{legend:{interaction:'none'}}:{}),
    emptyText:()=>tr('无有效方案','No valid plan')});
   disposeTimePreview=()=>{plot.dispose?.();view.dispose?.();};
   return plot;
  }
  const emptyPlanPlot=()=>({curves:[],markers:[],rows:[]});
  const arbSegmentColors=['#2563c9','#c04a16','#14816d','#9245bd','#a52e62','#557829','#80601b','#007e9e','#b63c36','#5965be'];
  function arbSegmentColor(ordinal){
   return arbSegmentColors[ordinal]||`hsl(${(ordinal*137.508)%360}, 68%, ${ordinal%2?43:53}%)`;
  }
  function timeIcon(host,glyph,label,kind){
   if(!host)return null;
   const icon=units.layout.create(host,{variant:'identity',tagName:'span',className:'dkts-time-icon '+kind});
   if(!icon)return null;
   host.classList?.add('dkts-time-icon-anchor');
   icon.textContent=glyph;
   icon.setAttribute('tabindex','0');
   icon.setAttribute('role',kind==='dkts-time-switch'?'button':'img');
   icon.setAttribute('aria-label',label);
   return icon;
  }
  function closeTimeTimingTip(){
   const tip=timeTimingTip;
   timeTimingTip=null;
   tip?.popover.close();
  }
  function bindTimeTip(icon,label,text,draw){
   if(!icon)return;
   icon.setAttribute('aria-description',text);
   const show=()=>{
    if(timeTimingTip?.anchor===icon)return;
    closeTimeTimingTip();
    const popover=units.popover.create(null,{variant:'picker',anchor:icon,placement:'bottom-start',offset:4,
     className:'dkts-smu-timing-popover'+(draw?'':' dkts-short-time-tip'),title:label,header:Boolean(draw),
     role:'tooltip',ariaLabel:label,close:false,dismissOnOutside:true,
     onClose:()=>{if(timeTimingTip?.popover===popover)timeTimingTip=null;}});
    timeTimingTip={anchor:icon,popover};
    draw?.(popover.body);
    units.note.create(popover.body,{variant:'meta',text});
    popover.reposition?.();
   };
   for(const start of ['mouseenter','focus'])icon.addEventListener?.(start,show);
   for(const end of ['mouseleave','blur'])icon.addEventListener?.(end,()=>{if(timeTimingTip?.anchor===icon)closeTimeTimingTip();});
   icon.addEventListener?.('keydown',event=>{if(event.key==='Escape')closeTimeTimingTip();});
  }
  function timeHelp(host,label,text){
   const icon=timeIcon(host,'?',tr('说明 · ','Help · ')+label,'dkts-time-help');
   bindTimeTip(icon,label,text);
   return icon;
  }
  // Axis ticks: one SI prefix per axis, chosen from the largest tick, so a
  // current axis reads 0, 200n, 400n … instead of 0.0000002, 0.0000004 ….
  function axisSiFormat(value,index,nodes){
   const v=Number(value);if(!Number.isFinite(v))return String(value);
   const ticks=Array.isArray(nodes)&&nodes.length?nodes.map(n=>Number(n?.__data__)).filter(Number.isFinite):[v];
   let max=Math.max(...ticks.map(Math.abs),Math.abs(v));
   if(max===0||v===0)return '0';
   // Log axes span decades: give each tick its own prefix (1p, 1n, 1µ).
   const nonzero=ticks.map(Math.abs).filter(x=>x>0),min=nonzero.length?Math.min(...nonzero):max;
   if(max/min>=1e3)max=Math.abs(v);
   if(max>=0.01&&max<1e4)return String(Number(v.toPrecision(4)));
   const prefixes=[[1e9,'G'],[1e6,'M'],[1e3,'k'],[1e-3,'m'],[1e-6,'µ'],[1e-9,'n'],[1e-12,'p'],[1e-15,'f']];
   const [scale,prefix]=prefixes.find(([k])=>max>=k*0.9995)||prefixes.at(-1);
   return String(Number((v/scale).toPrecision(4)))+prefix;
  }
  // Core plots use d3's ~10 default ticks; on a tablet frame the Y labels
  // overlap. Beyond 7 ticks label every second one, keeping 0 labelled.
  function yAxisSiFormat(value,index,nodes){
   const count=Array.isArray(nodes)?nodes.length:0;
   if(count>7&&Number.isInteger(index)){
    const zero=nodes.findIndex(node=>Number(node?.__data__)===0),anchor=zero>=0?zero:0;
    if(Math.abs(index-anchor)%2===1)return '';
   }
   return axisSiFormat(value,index,nodes);
  }
  // Engineering notation for option labels: 1e-5 → "10 µA", 1000000 → "1 MΩ".
  function formatSi(value,unit=''){
   const n=Number(value);
   if(!Number.isFinite(n))return String(value)+(unit?' '+unit:'');
   if(n===0)return '0'+(unit?' '+unit:'');
   const prefixes=[[1e9,'G'],[1e6,'M'],[1e3,'k'],[1,''],[1e-3,'m'],[1e-6,'µ'],[1e-9,'n'],[1e-12,'p'],[1e-15,'f']];
   const [scale,prefix]=prefixes.find(([s])=>Math.abs(n)>=s*0.9995)||prefixes.at(-1);
   return String(Number((n/scale).toPrecision(4)))+' '+prefix+unit;
  }
  const PMU_LOAD_PRESETS=Object.freeze(['1000000','100000','10000','1000','50']);
  const pmuCustomLoad=new Set();
  // The PMU needs a load reference, but users should pick one rather than type it.
  // Presets cover the usual cases; "Custom" reveals the numeric field.
  function pmuLoadChooser(host,label,value,commit,rerender,makeField,key){
   const current=String(value??'').trim();
   const isPreset=PMU_LOAD_PRESETS.some(v=>current!==''&&Number(v)===Number(current));
   const custom=pmuCustomLoad.has(key)||(current!==''&&!isPreset);
   const options=[
    ...(current===''&&!custom?[{value:'',label:tr('请选择','Select')}]:[]),
    {value:'1000000',label:'1 MΩ'},
    ...PMU_LOAD_PRESETS.slice(1).map(v=>({value:v,label:formatSi(v,'Ω')})),
    {value:'custom',label:tr('自定义…','Custom…')}];
   dcSelect(host,label,custom?'custom':(isPreset?String(Number(current)):''),options,v=>{
    if(v==='custom'){pmuCustomLoad.add(key);rerender();return;}
    pmuCustomLoad.delete(key);commit(v);rerender();
   },{key:'pmu-load-'+key});
   if(custom)makeField(host,tr('自定义负载 (Ω)','Custom load (Ω)'));
  }
  function timeWaitHelp(field,label,text,phases,highlight){
   const icon=timeIcon(field.label,'?',tr('时序示意 · ','Timing diagram · ')+label,'dkts-time-help');
   bindTimeTip(icon,label,text,body=>{
    const diagram=dcLayout(body,'dkts-smu-timing-diagram');
    for(const [index,phase] of phases.entries()){
     const item=dcLayout(diagram,'dkts-smu-timing-phase');
     item.setAttribute('data-dkts-timing-phase',phase.read?'read':'wait');
     if(index===highlight)item.setAttribute('data-dkts-timing-focus','true');
     if(phase.level)item.setAttribute('data-dkts-timing-level','raised');
     dcLayout(item,'dkts-smu-timing-trace').setAttribute('aria-hidden','true');
     units.note.create(item,{variant:'meta',text:phase.label});
     units.note.create(item,{variant:'meta',text:phase.detail()});
    }
   });
  }
  function samplingNumber(value){
   const text=String(value??'').trim();
   const number=/^\+?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(text)?Number(text):NaN;
   return Number.isFinite(number)&&number>0?number:NaN;
  }
  function reciprocal(value,scale){
   const result=scale/samplingNumber(value);
   return Number.isFinite(result)&&result>0?String(result):'';
  }
  function renderSamplingField(host,draft,fields,read,write,{scientificRate=false}={}){
   const showRate=draft.sampleAsRate===true;
   const [label,path]=fields[showRate?1:0];
   const formatRate=value=>{
    const rate=samplingNumber(value);
    return Number.isFinite(rate)?Number(rate.toPrecision(12)).toExponential():value;
   };
   const value=read(showRate),format=showRate&&scientificRate;
   const field=scalarField(host,label,format?formatRate(value):value,next=>write(showRate,next),false,
    {'data-dkts-parameter-path':path},false,true);
   if(format)field.control?.addEventListener?.('blur',()=>field.setValue(formatRate(field.control.value)));
   const title=fields[showRate?0:1][0];
   const trigger=timeIcon(field.label,'⇄',tr('切换到','Switch to ')+title,'dkts-time-switch');
   if(!trigger)return;
   const toggle=()=>{
    draft.sampleAsRate=!showRate;
    const scroll=parameters.scrollTop;
    render();
    parameters.scrollTop=scroll;
    editorRegion.querySelector('.dkts-time-switch')?.focus({preventScroll:true});
   };
   trigger.addEventListener('click',event=>{event.preventDefault();toggle();});
   trigger.addEventListener('keydown',event=>{
    if(event.key==='Enter'||event.key===' '){event.preventDefault();toggle();}
   });
  }
  function renderArbTiming(host,p,values,put,panel,timeSettings){
   const draft=editorPlan.draft,byBias=values.testMode==='bias-steps',path=byBias?'biasSteps':'arb';
   const partner=byBias?null:values.arbPartner,partnerActive=Boolean(partner&&draft.arbChannel===1);
   const current=()=>partnerActive?values.arbPartner:values,settings=current();
   const putChannel=(key,value)=>{if(partnerActive)put('arbPartner',{...values.arbPartner,[key]:value});else put(key,value);};
   const blockList=()=>byBias?[current().biasSteps]:current().arb.blocks||[current().arb];
   const blocks=blockList(),selected=Math.max(0,Math.min(blocks.length-1,draft.arbBlock||0)),arb=blocks[selected];
   const previewBlock=draft.arbPreviewBlock??'';
   const clearPreview=()=>{draft.arbPreviewBlock='';draft.arbPreviewSegment='';};
   const change=(key,value)=>{
    if(byBias)put('biasSteps',{...values.biasSteps,[key]:value});
    else putChannel('arb',{blocks:blockList().map((block,i)=>i===selected?{...block,[key]:value}:block)});
    refresh();
   };
   const field=(target,label,value,onChange,path,disabled=false)=>scalarField(target,label,String(value),v=>{onChange(String(v));},disabled,
    {'data-dkts-parameter-path':(byBias?'pmu.':'')+path},false,true);
   const timingContext=()=>{const port=pulsePort(p,settings);return {withRpm:port.pmuVerified&&port.withRpm};};
   let sequenceLayout,edgeDisplay,rangeDisplay,currentRangeControl;
   if(editorSection==='sweep'){
    const setup=byBias?dcLayout(host,'dkts-time-setup dkts-pmu-setup'):host;
    const input=byBias?panel('时间扫描 · 单周期','Time sweep · One cycle',setup):panel('输入设置','Input settings');
    if(!byBias){
     const candidates=['S','D','G'].filter(key=>key!==values.terminal).map(key=>({
      value:key,label:t(logicalNames[key])+' · '+pulsePort(p,{...values,terminal:key}).resource
     }));
     dcSelect(input,tr('第二端子','Second terminal'),values.arbPartner?.terminal||'None',[
      {value:'None',label:tr('未启用','Off')},...candidates
     ],terminal=>{
      if(terminal==='None'){draft.arbChannel=0;put('arbPartner',null);}
      else{
       const old=values.arbPartner;
       put('arbPartner',old?{...old,terminal}:{terminal,channel:values.channel,rangeV:values.rangeV,
        loadOhms:values.loadOhms,currentRangeA:values.currentRangeA,mode:values.mode,arb:JSON.parse(JSON.stringify(values.arb))});
      }
      draft.arbBlock=0;draft.arbPage=0;clearPreview();redrawDc();
     },{key:'arb-second-terminal'});
     if(partner)dcSelect(input,tr('编辑端子','Edit terminal'),partnerActive?'1':'0',[
      {value:'0',label:t(logicalNames[values.terminal])},{value:'1',label:t(logicalNames[partner.terminal])}
     ],v=>{draft.arbChannel=Number(v);draft.arbBlock=0;draft.arbPage=0;clearPreview();redrawDc();},{key:'arb-edit-terminal'});
    }
    if(byBias){
     input?.classList?.add('dkts-pmu-time-settings');
     renderTimeMode(input,timeSettings);
    }
    const choices=['S','D','G'].filter(k=>k!==(partnerActive?values.terminal:partner?.terminal));
    const channelSelect=(target,key,label,options)=>dcSelect(target,label,String(settings[key]),options.map(([value,label])=>({value,label})),value=>{putChannel(key,value);render();},{key:'arb-'+key});
    channelSelect(input,'terminal',tr('端子','Terminal'),choices.map(key=>[key,t(logicalNames[key])+' · '+pulsePort(p,{...values,...settings,terminal:key}).resource]));
    const port=pulsePort(p,{...values,...settings});
    if(!port.match?.[3])channelSelect(input,'channel',tr('卡内通道','Card channel'),[['1','CH1'],['2','CH2']]);
    if(!byBias)channelSelect(input,'rangeV',tr('电压档','Voltage range'),[['10','10 V'],['40','40 V']]);
    const loadLabel=tr('估计负载','Estimated load');
    pmuLoadChooser(input,loadLabel,settings.loadOhms,v=>putChannel('loadOhms',v),render,
     (host,label)=>field(host,label,settings.loadOhms,v=>{putChannel('loadOhms',v);refresh();},'loadOhms'),'time-'+(partnerActive?'partner':'main'));
    const currentLabel=tr('固定电流档','Fixed current range');
    if(byBias)currentRangeControl=dcSelect(input,currentLabel,settings.currentRangeA,
     [{value:'',label:tr('请选择','Select')}],value=>{putChannel('currentRangeA',value);refresh();},{key:'arb-currentRangeA'});
    else{
     const ranges=port.pmuVerified?hardware.getPmuCurrentRanges(Number(settings.rangeV),port.withRpm):[];
     channelSelect(input,'currentRangeA',currentLabel,[['',tr('选择档位','Select range')],...ranges.map(r=>[String(r),formatSi(r,'A')])]);
    }
    if(byBias){
     renderSamplingField(input,draft,[
      [tr('采样步长 (µs)','Sampling step (µs)'),'pmu.sampleStepUs'],
      [tr('采样频率 (Sa/s)','Sample rate (Sa/s)'),'pmu.rateHz']
     ],showRate=>{
      if(!showRate)return String(values.sampleStepUs??'').trim()||reciprocal(values.rateHz,1e6);
      try{return String(hardware.segmentArbSampleRate(values));}catch{return '';}
     },(showRate,value)=>{
      if(showRate){values.sampleStepUs='';put('rateHz',value.trim());}
      else put('sampleStepUs',value.trim()||' ');
      refresh();
     });
     const edgeMode=arb.edgeUs===''?'auto':'manual';
     dcSelect(input,tr('过渡方式','Transition mode'),edgeMode,[{value:'auto',label:tr('自动','Automatic')},
      {value:'manual',label:tr('手动','Manual')}],v=>{
      if(v==='auto')draft.manualEdgeUs=values.biasSteps.edgeUs;
      const automatic=edgeDisplay?.value?.split(' / ').at(-1);
      change('edgeUs',v==='auto'?'':(draft.manualEdgeUs||(Number(automatic)>0?automatic:'1')));
      render();
     },{key:'pmu-edge-mode'});
     const edgeLabel=tr('过渡时间 (µs)','Transition (µs)');
     const edge=edgeMode==='manual'?field(input,edgeLabel,arb.edgeUs,v=>change('edgeUs',v),'biasSteps.edgeUs'):
      dcInput(input,edgeLabel,'—',null,{key:'pmu-edge-effective',readOnly:true});
     if(edgeMode==='auto')edgeDisplay=edge.control;
     timeHelp(edge.label,edgeLabel,tr('电压变化时才计入过渡。序列从 0 V 开始并回到 0 V。','Transitions apply when voltage changes. The sequence starts and ends at 0 V.'));
     const repeat=dcPanel(setup,tr('重复','Repeat'),'dkts-time-panel dkts-time-repeat');
     field(dcLayout(repeat,'dkts-time-grid-fields'),tr('循环次数','Cycles'),arb.loops,v=>change('loops',v),'biasSteps.loops');
    }
    if(!byBias){
     const sequencePanel=panel('序列组合','Sequence list');
     sequencePanel.classList?.add('dkts-arb-sequence-controls');
     const sequenceLabel=tr('编辑序列','Edit sequence');
     const sequenceOptions=()=>blockList().map((b,i)=>({
      value:String(i),label:(i+1)+' · '+b.loops+' × '+b.segments.length+' '+tr('段','segments')
     }));
     const sequence=dcSelect(sequencePanel,sequenceLabel,String(selected),sequenceOptions(),v=>{
      draft.arbBlock=Number(v);draft.arbPage=0;render();
     },{key:'arb-block'});
     timeHelp(sequence.label,sequenceLabel,tr(
      '选择要编辑的序列。下方段表随之切换，时序预览可以单独筛选。实机按编号执行全部序列。',
      'Choose the sequence to show in the segment table. The preview has its own filters. The instrument runs every sequence in order.'));
     const repeatLabel=tr('序列重复次数','Sequence repeats');
     const repeats=field(sequencePanel,repeatLabel,arb.loops,v=>{
      change('loops',v);
      sequence.setOptions?.(sequenceOptions(),{value:String(selected)});
     },'arb.loops');
     timeHelp(repeats.label,repeatLabel,tr(
      '当前序列的整张段表重复几遍，包括已启用的测量窗口，然后才执行下一个序列。',
      'Repeat the full segment table, including enabled measurement windows, this many times before moving to the next sequence.'));
     const actions=dcLayout(sequencePanel,'dkts-arb-sequence-actions');
     if(blocks.length<512&&blocks.reduce((n,b)=>n+b.segments.length,0)<=2045)
      units.action.create(actions,{id:'dkts-arb-block-add',label:'＋ '+tr('新增序列','Add sequence'),variant:'secondary',direct:true,onInvoke:()=>{
       const currentBlocks=blockList();
       const end=currentBlocks.at(-1).segments.at(-1).stopV;
       const segment={startV:end,stopV:end,durationUs:'10',measure:false,measureStartUs:'0',measureStopUs:'0'};
       putChannel('arb',{blocks:[...currentBlocks,{loops:'1',segments:Array.from({length:3},()=>({...segment}))}]});
       draft.arbBlock=currentBlocks.length;draft.arbPage=0;render();
      }});
     if(blocks.length>1)units.action.create(actions,{id:'dkts-arb-block-remove',label:tr('删除当前序列','Remove sequence'),
      variant:'quiet',direct:true,onInvoke:()=>{
       putChannel('arb',{blocks:blockList().filter((_,i)=>i!==selected)});draft.arbBlock=Math.max(0,selected-1);draft.arbPage=0;clearPreview();render();
      }});
    }
    sequenceLayout=dcLayout(host,byBias?'dkts-bias-step-layout':'dkts-bias-step-layout dkts-arb-workspace');
    const seq=panel(byBias?'分段偏置表':'时序段表',byBias?'Bias segments':'Sequence segments',sequenceLayout);
    const count=arb.segments.length;
    const pageCount=Math.ceil(count/32),pageIndex=Math.max(0,Math.min(pageCount-1,draft.arbPage||0));
    if(pageCount>1)dcSelect(seq,tr('段范围','Segments'),String(pageIndex),Array.from({length:pageCount},(_,i)=>({value:String(i),label:(i*32+1)+'–'+Math.min(count,(i+1)*32)})),v=>{draft.arbPage=Number(v);render();},{key:'arb-page'});
    const edit=(i,key,val)=>change('segments',blockList()[selected].segments.map((s,j)=>j===i?{...s,[key]:val}:s));
    const table=dcLayout(seq,byBias?'dkts-bias-step-table':'dkts-bias-step-table dkts-arb-step-table');
    const shapeFields=byBias?[['biasV','偏置 (V)','Bias (V)'],['durationUs','保持 (µs)','Hold (µs)']]:
     [['startV','起始 (V)','Start (V)'],['stopV','终止 (V)','Stop (V)'],['durationUs','时长 (µs)','Duration (µs)']];
    const header=dcLayout(table,'dkts-bias-step-header dkts-bias-step-row dkts-time-column-head');
    const columns=[['段','No.'],...shapeFields.map(([,zh,en])=>[zh,en]),['测量','Measure'],
     ['起点 (µs)','Start (µs)'],['终点 (µs)','Stop (µs)']];
    columns.forEach(([zh,en],index)=>{
     const label=tr(zh,en);
     if(index===shapeFields.length+1){
      const caption=dcLayout(header,'dkts-bias-column-caption');
      units.note.create(caption,{variant:'meta',text:label});
      timeHelp(caption,label,byBias?tr(
       '启用后可设置测量窗口。终点留空表示段末。','Enable to set the measurement window. Leave the stop blank for the segment end.'):
       tr('启用后填写段内测量窗口。','Enable to set the measurement window within this segment.'));
     }else units.note.create(header,{variant:'meta',text:label});
    });
    for(let i=pageIndex*32;i<Math.min(count,(pageIndex+1)*32);i++){
     const s=arb.segments[i],row=dcLayout(table,'dkts-bias-step-row');
     row?.setAttribute?.(byBias?'data-dkts-bias-row':'data-dkts-arb-row',String(i+1));
     units.note.create(row,{variant:'meta',text:String(i+1)});
     const rowPath=path+'.segments.'+i+'.';
     const labelFor=label=>tr('段 ','Segment ')+(i+1)+' · '+label;
     for(const [key,zh,en] of shapeFields){
      const label=tr(zh,en),input=field(row,label,s[key],v=>edit(i,key,v),rowPath+key);
      input.control?.setAttribute('aria-label',labelFor(label));
     }
     dcSelect(row,tr('测量','Measure'),s.measure?'on':'off',[
      {value:'off',label:byBias?tr('不测量','Off'):tr('关','Off')},{value:'on',label:byBias?tr('测量','On'):tr('开','On')}
     ],v=>{edit(i,'measure',v==='on');redrawDc();},{key:'arb-measure-'+i,ariaLabel:labelFor(tr('测量','Measure'))});
     for(const [key,zh,en] of [['measureStartUs','测量起点 (µs)','Measure start (µs)'],
      ['measureStopUs','测量终点 (µs)','Measure stop (µs)']]){
      const label=tr(zh,en),input=field(row,label,s.measure?s[key]:'',v=>edit(i,key,v),rowPath+key,!s.measure);
      input.control?.setAttribute('placeholder',byBias&&s.measure&&key==='measureStopUs'?tr('段末','Segment end'):'—');
      input.control?.setAttribute('aria-label',labelFor(label));
     }
     const remove=units.action.create(row,{id:'dkts-arb-remove-'+i,label:'−',variant:'secondary',direct:true,
      enabled:count>(byBias?1:3),onInvoke:()=>{
       draft.arbPreviewSegment='';change('segments',blockList()[selected].segments.filter((_,j)=>i!==j));redrawDc();
      }}).element;
     remove?.setAttribute?.('aria-label',tr('删除段 ','Remove segment ')+(i+1));
    }
    if(blocks.reduce((n,b)=>n+b.segments.length,0)<2048)
     units.action.create(seq,{id:'dkts-arb-add',label:'＋ '+(byBias?tr('新增时间段','Add time segment'):tr('新增时序段','Add segment')),
      variant:'secondary',className:'dkts-bias-step-add',direct:true,onInvoke:()=>{
       const segments=blockList()[selected].segments,last=segments.at(-1);
       const voltage=byBias?{biasV:last.biasV}:{startV:last.stopV,stopV:last.stopV};
       change('segments',[...segments,{...voltage,durationUs:'10',measure:false,measureStartUs:'0',measureStopUs:byBias?'':'0'}]);
       draft.arbPage=Math.floor(count/32);redrawDc();
      }});
   }else if(editorSection==='target'){
    const event=panel('测量事件','Measure event');
    for(const [label,config,isPartner] of [[t(logicalNames[values.terminal]),values,false],...(partner?[[t(logicalNames[partner.terminal]),partner,true]]:[])]){
     const acquisition=dcSelect(event,label+' · '+tr('采样方式','Acquisition'),config.mode,[
      {value:'spot',label:tr('窗口均值','Spot mean')},{value:'waveform',label:tr('窗口波形','Waveform')}
     ],v=>{if(isPartner)put('arbPartner',{...values.arbPartner,mode:v});else put('mode',v);refresh();},{key:'arb-mode-'+label});
     if(byBias)timeHelp(acquisition.label,tr('采样方式','Acquisition'),tr(
      '窗口均值每窗返回一条，波形返回逐点数据。','Spot mean returns one result per window. Waveform returns each sample.'));
    }
    if(!byBias)field(event,tr('采样率 (Sa/s)','Sample rate (Sa/s)'),values.rateHz,v=>{put('rateHz',v);refresh();},'rateHz');
   }else{
    const strategy=panel('测量策略','Strategy');
    if(byBias)rangeDisplay=dcInput(strategy,tr('自动电压档','Auto voltage range'),'—',null,{key:'pmu-auto-range',readOnly:true}).control;
    if(!byBias){
     const timing=dcLayout(strategy,'dkts-bias-column-caption');
     units.note.create(timing,{variant:'meta',text:'4225-PMU'});
     timeHelp(timing,'4225-PMU',tr('序列与重复次数由仪器执行。','The instrument executes the sequences and repeats.'));
    }
   }
   let plot=null,data=emptyPlanPlot();
   function renderPreviewFilters(body){
    const filters=dcLayout(body,'dkts-arb-preview-filters');
    const label=tr('显示序列','Show sequences');
    const sequence=dcSelect(filters,label,previewBlock,[
     {value:'',label:tr('全部序列','All sequences')},
     ...blocks.map((_,i)=>({value:String(i),label:tr('序列 ','Sequence ')+(i+1)}))
    ],value=>{draft.arbPreviewBlock=value;draft.arbPreviewSegment='';redrawDc();},{key:'arb-preview-block'});
    timeHelp(sequence.label,label,tr(
     '全部序列按执行顺序各显示一遍。单看一个序列时，预览时间从 0 开始。',
     'All sequences are shown once in execution order. A single sequence starts at zero in the preview.'));
    const segmentOptions=blocks.flatMap((block,i)=>previewBlock!==''&&Number(previewBlock)!==i?[]:
     block.segments.map((_,j)=>({value:(i+1)+'.'+(j+1),label:tr('序列 ','Sequence ')+(i+1)+tr(' · 段 ',' · Segment ')+(j+1)})));
    dcSelect(filters,tr('显示时序段','Show segments'),draft.arbPreviewSegment??'',[{value:'',label:tr('全部时序段','All segments')},
     ...segmentOptions],value=>{draft.arbPreviewSegment=value;draw();},{key:'arb-preview-segment'});
   }
   if(editorSection==='sweep'){
    plot=createPlanPlot(sequenceLayout||host,p,tr('时序预览','Sequence preview'),byBias?tr('时间 (µs)','Time (µs)'):tr('预览时间 (µs)','Preview time (µs)'),tr('计划偏置 (V)','Planned bias (V)'),()=>data,
     ()=>[{id:'dkts-plan-windows',label:(draft.hideWindows?'':'✓ ')+tr('测量窗口','Acquisition windows'),onInvoke:()=>{
      draft.hideWindows=!draft.hideWindows;draw();
     }}],byBias?undefined:renderPreviewFilters);
   }
   function draw(){
    if(!plot)return;
    data=emptyPlanPlot();
    try{
     const config={...values,...current(),testMode:values.testMode};
     const segments=byBias?hardware.segmentArbPreview(config,selected,timingContext()).segments:
      hardware.segmentArbTimeline(config,previewBlock===''?null:Number(previewBlock)).filter(segment=>
       !draft.arbPreviewSegment||draft.arbPreviewSegment===segment.sequence+'.'+segment.index);
     const terminal=current().terminal,resource=pulsePort(p,current()).resource;
     const label=terminal+' · '+resource,points=[];
     const windows=[];
     for(const segment of segments){
      const {startTicks,endTicks,startV,stopV,window}=segment;
      const id=byBias?String(segment.index):segment.sequence+'.'+segment.index;
      const color=byBias?terminalColor(terminal):arbSegmentColor(segment.ordinal);
      const ends=[{x:startTicks/100,y:startV},{x:endTicks/100,y:stopV}];
      if(byBias)points.push(...ends);
      else data.curves.push({id:'arb-segment-'+id,label:id,color,opacity:1,strokeWidth:2.5,points:ends,legend:segments.length<=10});
      const at=ticks=>startV+(stopV-startV)*(ticks-startTicks)/(endTicks-startTicks);
      if(window&&!draft.hideWindows)windows.push({
       id:'window-'+id,label:tr('测量窗口','Acquisition window')+(byBias?'':' · '+id),color,opacity:.30,strokeWidth:6,legend:byBias,
       points:[{x:window.startTicks/100,y:at(window.startTicks)},{x:window.endTicks/100,y:at(window.endTicks)}]
      });
      data.rows.push({source:'planned',terminal,...(byBias?{}:{sequence:segment.sequence,sequence_repeats:segment.repeats}),
       segment:segment.index,start_us:startTicks/100,end_us:endTicks/100,
       start_V:startV,end_V:stopV,window_start_us:window?window.startTicks/100:'',window_end_us:window?window.endTicks/100:''});
     }
     if(byBias)data.curves.push({id:terminal,label,color:terminalColor(terminal),points});
     if(byBias)data.curves.push(...windows);
     else data.curves.unshift(...windows);
    }catch{}
    plot.requestRender?.('timing-plan');
   }
   const planPanel=panel('方案校验','Plan checks');
   mountParameterIssue(planPanel);
   const summary=dcLayout(planPanel,'dkts-plan-summary');
   function refresh(){
    draw();summary.replaceChildren();
    if(edgeDisplay)edgeDisplay.value='—';
    if(rangeDisplay||currentRangeControl){
     let range;
     try{range=hardware.segmentArbVoltageRange(values);}catch{}
     if(rangeDisplay)rangeDisplay.value=range?range+' V':'—';
     const context=timingContext(),port=pulsePort(p,settings);
     const ranges=range&&port.pmuVerified?hardware.getPmuCurrentRanges(range,context.withRpm).map(String):[];
     const options=[{value:'',label:tr('请选择','Select')},...ranges.map(value=>({value,label:formatSi(value,'A')}))];
     if(values.currentRangeA&&!ranges.includes(values.currentRangeA))
      options.push({value:values.currentRangeA,label:values.currentRangeA+' A · '+tr('待核对','Review')});
     currentRangeControl?.setOptions?.(options,{value:values.currentRangeA});
    }
    try{
     const s=model.timedSummary('pulse',values,timingContext());
     if(edgeDisplay)edgeDisplay.value=s.transitionUs.join(' / ')||'—';
     const count=byBias?values.biasSteps.segments.length+' '+tr('个保持段，含过渡共 ','holds, with transitions '):'';
     const blocks=s.blocks?s.blocks.length+' '+tr('序列','sequences')+' · ':'';
     units.note.create(summary,{variant:'meta',text:blocks+count+s.segments.length+' '+tr('段','segments')+
      (s.blocks?'':' × '+s.loops)+' · '+s.durationS+' s · '+tr('预计记录 ','Estimated records ')+(s.totalEstimatedRecords??s.estimatedRecords)});
     if(s.loadOhms===null||values.currentRangeA===''||s.partner&&(s.partner.loadOhms===null||partner.currentRangeA===''))
      units.note.create(summary,{variant:'warning',text:tr('请填写负载并选择固定电流档。','Enter the load and select a fixed current range.')});
     const policy=hardware.DATABASE.safetyPolicies.kxci;
     if(byBias&&(!policy.allowPulseModeOutput||!policy.allowSegmentArbOutput))
      units.note.create(summary,{variant:'meta',text:tr('当前策略未开放实机输出','Instrument output is disabled by policy')});
    }catch{}
   }
   refresh();
  }
  const dcLayout=(host,className)=>units.layout.create(host,{variant:'identity',className});
  const dcPanel=(host,title,className,{actions,sizing='content'}={})=>units.panel.create(host,{
   variant:'headed',title,sizing,className,actions
  }).body;
  function planMessage(error){
   const message=String(error.message||error);
   if(language==='en')return message;
   if(message.startsWith('Invalid numeric input'))return '请输入有效数值。';
   if(message.startsWith('Enter an expression'))return '请输入有效的数值或表达式。';
   if(message.includes('must be a positive integer'))return '请输入正整数。';
   if(message.includes('exceeds planning bound'))return '超过方案允许的上限。';
   if(message.includes('requires a step toward Stop'))return '步进须朝向终止值，且每段最多 4096 点。';
   if(message.includes('requires distinct endpoints'))return '起止值须不同且至少两点。对数扫描的起止值须非零且同号。';
   if(message.includes('SMU planning envelope'))return '超出 SMU 的规划范围，请核对设定值与保护限值。';
   if(message.includes('Ref must lead'))return '参考链须经已映射的电压端子接地，且不能形成循环。';
   if(message.includes('requires a positive'))return '请填写正数的保护限值。';
   if(message.includes('requires a single method'))return '此端子的所有扫描段须使用同一方法。';
   // Pulse, time and retention plan checks (model.js) that users can reach from the editor.
   for(const [prefix,zh] of [
    ['Enter the fixed absolute peak voltage','多点基线扫描须填写固定的绝对峰值电压。'],
    ['Pulse base or top exceeds','脉冲基线或峰值超出所选电压量程。'],
    ['Load must be between','估计负载须在 1 Ω 至 1 MΩ 之间。'],
    ['Hold Time and Base Delay','保持时间和基线延迟不能为负。'],
    ['Fit the rise, flat top and fall','上升、平顶和下降须在周期内，测量窗口须在平顶内。'],
    ['Sample rate is below','采样率不能低于 1 kSa/s。'],
    ['Current range must be positive','电流档须为正数。'],
    ['Waveform pre/post fraction','波形前后采集比例须在 0 至 1 之间。'],
    ['Waveform pre/post capture exceeds','波形前后采集超出可用的基线时间。'],
    ['Dual waveform requires','双通道波形须为等长同步扫描，或伴随通道为固定脉冲。'],
    ['Psweep requires a multi-point Xsweep','Psweep 需要多点 Xsweep。'],
    ['SWEEP_STEP','起止值相同时步进须为 0。'],
    ['SWEEP_DIRECTION','步进方向须指向终止值。'],
    ['SWEEP_ENDPOINT','步进须能整数步到达终止值。'],
    ['SWEEP_POINTS','每段最多 4096 点。'],
    ['Select a distinct second pulse terminal','请为第二路脉冲选择另一个端子。'],
    ['Missing custom sequence','请先编辑自定义序列。'],
    ['Use 1–64 bias segments','偏置段须为 1–64 段。'],
    ['Use 1–64 time segments','时间段须为 1–64 段。'],
    ['Use 1–16 measurement events','测量事件须为 1–16 个。'],
    ['Native fixed bias requires one bias segment','仪器固定偏置只能有一个偏置段。'],
    ['Events share one instrument averaging window','各测量事件须使用同一平均窗口（一次仪器任务只有一个积分设置）。'],
    ['Combined event grid exceeds 4096','各事件合并后的仪器采样点超过 4096，请让各事件的起点和间隔互为整数倍。'],
    ['Independent events need a positive interval','独立测量事件的间隔须大于 0。'],
    ['The common event interval must not be shorter','各事件间隔的公约数不能短于平均窗口。'],
    ['Use whole microseconds','时间请精确到微秒。'],
    ['Native fixed bias requires 1–6','仪器固定偏置须选择 1–6 个测量信号。'],
    ['Select a ground reference','请选择接地参考。'],
    ['Logarithmic retention requires','对数读出计划的首次时间须为正数。'],
    ['Enter a valid retention schedule','请填写有效的读出计划；单点时首末时间相同。'],
    ['Retention read voltage','读出电压须非零且在 ±21 V 以内。'],
    ['Retention bias or compliance','保持偏置或限流超出 SMU 规划范围。'],
    ['Retention times must be distinct','读出时间须互不相同。']
   ])if(message.startsWith(prefix))return zh;
   return ({
    'Outputs must be distinct measured signals on mapped SMUs':'请选择已映射 SMU 的测量信号，各信号只能出现一次。',
    'Ref Node must be GND or a mapped voltage Condition with Ref set to GND':'请选择地，或参考设为 GND 的已映射电压恒定端子。',
    'Select exactly one Xsweep and at most one Psweep on mapped SMUs':'请在已映射 SMU 上选择一个 Xsweep，最多一个 Psweep。',
    'Switching Step must be positive':'切换步长须大于零。',
    'Sampling Step must be positive':'采样步长和频率须大于零。',
    'Pulse I–V supports up to 16 sweep segments':'Pulse I–V 最多支持 16 个扫描段。',
    'Segmented dual-axis pulse requires Spot Mean':'双轴分段请在「目标」选用窗内均值（Pulse I–V）。',
    'Segmented dual-axis pulse exceeds 4096 instrument runs':'双轴分段最多 4096 次仪器采集，请减少 Psweep 点数或 Xsweep 段数。',
    'Segmented dual-axis pulse exceeds the total readout limit':'双轴分段的总读数过多，请减少扫描点或每点脉冲数。',
    'Pulse base or top exceeds the selected voltage range':'脉冲电压超出所选 PMU 电压档，请调整量程或扫描电压。',
    'Fixed bias exceeds the selected PMU voltage range':'固定偏置超过所选 PMU 电压档。',
    'SMU pulse timing requires 5–20000 whole milliseconds':'请输入 5–20,000 整毫秒。',
    'SMU pulse supports up to 256 points per run':'SMU 脉冲单次最多 256 点。',
    'SMU pulse programmed waits exceed 120 s per run':'SMU 脉冲单次设定等待总和最多 120 s。',
    'SMU pulse commissioning requires levels within ±21 V':'SMU 脉冲验收范围为 ±21 V。',
    'SMU pulse compliance must be greater than zero and at most 1 A':'限流须大于 0，且不得超过 1 A。',
    'The planned sampling grid exceeds 65,536 points per cycle':'每周期最多规划 65,536 个采样点。请降低采样频率或增大步长。',
    'The planned sampling grid needs at least one point per cycle':'每周期至少规划 1 个采样点。请提高采样频率或缩短步长。',
    'WT must be between 0 and 100 s':'首点前等待须为 0–100 s。',
    'IN must be between 0 and 10 s':'读数后等待须为 0–10 s。',
    'DT must be between 0 and 6.553 s':'每点稳定等待须为 0–6.553 s。',
    'Segment duration must be a positive multiple of Switching Step':'持续时间须为切换步长的正整数倍。',
    'The SMU integration time must fit within a sampling step':'SMU 积分时间须能放进一个采样步长。',
    'Event start cannot be negative':'测量事件的起始时间不能为负。',
    'Event interval cannot be shorter than Sampling Step':'事件间隔不得短于计划采样步长。',
    'The averaging window must fit the measurement interval and integration time':'平均窗口须满足积分时间，且不得超过事件间隔。',
    'A measurement event exceeds the cycle duration':'测量事件超出单周期终止时间，请调整事件起点、间隔、平均窗口或点数。',
    'Time plan exceeds the offline planning limit':'方案超出离线规划的时长或总读数上限。'
   })[message]||message;
  }
  function planFieldLabel(path){
   const pulseSegment=/^(xSegments|secondary\.segments|smu\.segments)\.(\d+)\.(.+)$/.exec(path);
   if(pulseSegment)return (pulseSegment[1]==='secondary.segments'?'Psweep':'Xsweep')+
    tr(' · 扫描段 ',' · Segment ')+(Number(pulseSegment[2])+2)+' · '+
    ({start:'Start',stop:'Stop',step:'Step',fixedV:tr('基线','Base'),basePeakV:tr('固定峰值','Fixed peak')}[pulseSegment[3]]||pulseSegment[3]);
   const [head,index,key,terminal]=path.split('.');
   if(head==='X'||head==='P')return head+'sweep'+tr(' · 扫描段 ',' · Segment ')+(Number(index)+1)+' · '+
    ({start:'Start',stop:'Stop',step:'Step',range:tr('量程','Range'),speed:tr('速度','Speed')}[key]||key);
   if(head==='segments')return tr('扫描 · 时段 ','Sweep · Time row ')+(Number(index)+1)+' · '+
    (terminal||tr('持续时间','Duration'));
   if(head==='events')return tr('目标 · 事件 ','Target · Event ')+(Number(index)+1)+' · '+({
    startS:tr('起始时间','Start Time'),intervalS:tr('事件间隔','Interval Time'),
    averageS:tr('平均窗口','Average Time'),points:tr('点数','Points'),
    terminal:tr('端子','Terminal')
   }[key]||key);
   if(index==='segments')return head+tr(' · 扫描段 ',' · Segment ')+(Number(key)+1)+' · '+
    ({start:'Start',stop:'Stop',step:'Step',points:'Points',value:tr('设定值','Value'),
     formula:tr('表达式','Expression'),range:tr('量程','Range')}[terminal]||terminal);
   return ({reference:'Ref Node',referenceV:'Ref (V)',outputs:'Outputs',
    sampleStepS:tr('计划采样','Planned sampling'),listDelayS:tr('每点稳定等待','Settling delay per point'),switchStepS:tr('切换步长','Switching Step'),
    integrationPreset:tr('策略 · SMU 积分档','Strategy · SMU integration preset'),
    cycles:tr('循环次数','Cycles'),roles:tr('扫描角色','Scan role')}[path]||'');
  }
  function checkedPlan(page,settings){
   if(page.kind==='dc'){
    if(page.dc.bodyResource!=='None'&&page.dc.bodyResource!==page.terminals.find(term=>term.logical==='B')?.resource)
     throw Error(tr('工程体端映射与旧 DC 方案不同，请在工程端口栏确认体端。','The project body mapping differs from this legacy DC test. Confirm it in the project toolbar.'));
    return model.dcSummary(page,{...settings,bodyResource:page.dc.bodyResource,specIds:page.dc.specIds});
   }
   const pmuTime=page.kind==='time'&&settings.mode===model.TIME_PMU_MODE;
   if(pmuTime){
    const pmu={...settings.pmu,rangeV:'auto'},port=pulsePort(page,pmu);
    try{
     const result=model.timedSummary('pulse',pmu,{withRpm:port.pmuVerified&&port.withRpm});
     if(port.pmuVerified&&pmu.currentRangeA&&!hardware.getPmuCurrentRanges(result.rangeV,port.withRpm).includes(Number(pmu.currentRangeA)))
      throw Object.assign(Error(tr('该电流档与实装 PMU/RPM 不匹配。','This range is incompatible with installed PMU/RPM.')),{field:'currentRangeA'});
     return result;
    }catch(error){
     if(error.field)error.field='pmu.'+error.field;
     throw error;
    }
   }
   const result=model.timedSummary(page.kind,settings);
   if(page.kind==='time'){
    if(!model.timeGroundNodes(page).includes(model.timeReference(page,settings)))
     throw Object.assign(Error(tr('请选择 GND 或已接到 GNDU 的端子。','Select GND or a terminal mapped to GNDU.')),{field:'reference'});
    const connection=measurementRuntime.status().connection;
    if(connection.phase==='connected'&&!connection.inventoryError)
     for(const term of page.terminals.filter(isSmu)){
      const slot=connection.inventory?.slots?.find(item=>item.family==='SMU'&&item.channel===Number(term.resource.slice(3)));
      if(!slot?.physicalIdentityVerified||!slot.ratingsVerified)continue;
      const limits=hardware.getModuleCapability(slot.physicalType)?.electrical;
      if(!limits)continue;
      const current=settings.sourceModes[term.logical]==='current';
      const key=current?'currentBias':'bias',max=current?limits.overrangeMaxCurrentA:limits.maxSourceVoltageV;
      const index=settings.segments.findIndex(segment=>Math.abs(Number(segment[key][term.logical]))>max);
      if(index>=0)throw Object.assign(Error(tr(
       '已核验的 '+term.resource+' 输出上限为 ±'+max+(current?' A。':' V。'),
       'The verified '+term.resource+' source limit is ±'+max+(current?' A.':' V.'))),
       {field:'segments.'+index+'.'+key+'.'+term.logical});
     }
   }
   if(page.kind==='pulse'){
    if(settings.testMode==='smu-sweep')return result;
    if(settings.testMode!=='sweep'){const port=pulsePort(page,settings);if(port.pmuVerified&&settings.currentRangeA&&!hardware.getPmuCurrentRanges(settings.rangeV,port.withRpm).includes(Number(settings.currentRangeA)))throw Object.assign(Error(tr('该电流档与实装 PMU/RPM 不匹配。','This range is incompatible with installed PMU/RPM.')),{field:'currentRangeA'});return result;}
    const {x,p}=pulseCaptureChecks(result);
    const axes=[['Xsweep',settings,x]];
    if(settings.secondary)axes.push([settings.secondary.role==='condition'?tr('固定偏置','Fixed bias'):'Psweep',model.pulseSecondarySettings(settings),p]);
    for(const [axis,config,candidates] of axes){
     for(const [index,summary] of candidates.entries()){
      const issue=pulseCompatibility(config,summary);
      const prefix=candidates.length>1?tr('第 ','Segment ')+(index+1)+tr(' 段 · ',' · '):'';
      if(issue)throw Error(axis+' · '+prefix+issue);
     }
    }
    const port=pulsePort(page,settings);
    if(port.pmuVerified&&settings.currentRangeA&&
       !hardware.getPmuCurrentRanges(settings.rangeV,port.withRpm).includes(Number(settings.currentRangeA)))
     throw Object.assign(Error(tr('该电流档与实装 PMU/RPM 不匹配。','This current range is incompatible with the installed PMU/RPM.')),
      {field:'currentRangeA'});
   }
   return result;
  }
  function pageParameterIssue(page){
   const field=[...(fieldIssues.get(page.id)?.values()||[])].find(row=>row.path!=='pRepeats'||page.sweep.pEnabled);
   if(field)return field;
   if(planOnlyKinds.has(page.kind))return {path:'',message:tr(
    '此测试可编辑和保存方案，尚未接入仪器指令。','This plan can be edited and saved. Instrument execution is unavailable.')};
   if(page.kind==='dc'||page.timing){
    const draft=page.kind==='dc'?dcDrafts.get(page.id):page.kind==='time'?timeDrafts.get(page.id):timingDrafts.get(page.id);
    const stored=draft?.settings||page.dc||page.timing;
    const pulse=page.kind==='pulse'?measurementRuntime.pulseSweepPlan(page,stored):null;
    const settings=pulse?.settings||stored;
    try{checkedPlan(page,settings);}
    catch(error){
     let label;
     if(page.kind==='time'&&settings.mode==='native-fixed'){
      if(error.field==='events.0.startS')label=tr('首点前等待','Wait before first reading');
      if(error.field==='events.0.intervalS')label=tr('读数后等待','Wait after each reading');
     }
     return {path:error.field||draft?.issuePath||'',message:planMessage(error),label};
    }
    if(pulse?.needsPort)return {path:'',message:tr('请为漏极分配 SMU 或 PMU 端口。','Assign the drain to an SMU or PMU port.')};
    if(pulse?.requiresPmu){
     const reason={
      terminal:tr('当前 Xsweep 端子','the current Xsweep terminal'),
      companion:tr('当前伴随扫描或偏置端子','the current companion sweep or bias terminal'),
      shape:tr('当前脉冲波形、基线或重复设置','the current waveform, baseline or pulse repetition'),
      timing:tr('已设定的 PMU 脉宽或采样时序','the configured PMU pulse or sampling timing')
     }[pulse.requiresPmu];
     return {path:'',message:tr(
      reason+'需要 4225‑PMU。请选 PMU 端口或修改相应参数。',
      'A 4225-PMU is required by '+reason+'. Change the port or the relevant parameter.')};
    }
    if(pulse&&settings.testMode==='smu-sweep'){
     const {invalid}=measurementRuntime.smuPulseRouting(page,{gate:settings.smu.gateRole==='condition'});
     if(invalid.length)return {path:'',message:tr(
      'SMU 脉冲端口待修正：','Check SMU pulse terminals: ')+invalid.join(', ')+tr(
      '。活动漏极和栅极使用独立 SMU，源极使用 GNDU。','. Active drain/gate require separate SMUs and source requires GNDU.')};
    }else if(page.kind==='pulse'||page.kind==='time'&&settings.mode===model.TIME_PMU_MODE){
     const {issues}=measurementRuntime.pulseRouting(page,page.kind==='pulse'?settings:settings.pmu);
     if(issues.length)return {path:'',message:measurementRuntimeModule.pulseRouteMessage(issues,language)};
     if(pulse&&settings.testMode==='sweep'){
      if(settings.loadOhms==='')return {path:'loadOhms',message:tr('请填写 PMU 脉冲端子的负载。','Enter the PMU sweep terminal load.')};
      if(settings.secondary?.loadOhms==='')return {path:'secondary.loadOhms',message:tr('请填写伴随 PMU 通道的负载。','Enter the companion PMU channel load.')};
     }
    }
    if(page.kind==='time'&&settings.mode!==model.TIME_PMU_MODE){
     const unmapped=settings.events.findIndex(event=>!page.terminals.some(term=>term.logical===event.terminal&&isSmu(term)));
     if(unmapped>=0)return {path:'events.'+unmapped+'.terminal',message:tr(
      '测量端子未映射到 SMU，请在工程顶栏分配。','Assign an SMU to the measurement terminal in the project toolbar.')};
     if(settings.mode==='linear-step')return {path:'',message:tr(
      '线性步进仅用于规划。实机请选择「时间偏置 · SMU」或「分段脉冲 · PMU」。',
      'Linear Step is a plan only. For the instrument, select Time bias · SMU or Segmented pulse · PMU.')};
    }
    return null;
   }
   if(!['iv','transfer','output'].includes(page.kind))return null;
   const segment=[...(segmentDrafts.get(page.id)?.values()||[])].find(row=>row.axis==='X'||page.sweep.pEnabled);
   if(segment)return {path:segment.axis+'.'+segment.index+'.'+segment.key,message:segment.message};
   const summary=model.summary(page);
   if(!summary.ready)return {path:'',message:summary.reason};
   try{measurementRuntimeModule.pageToSweepProgram(page);}
   catch(error){return {path:'',message:planMessage(error)};}
   const connection=measurementRuntime.status().connection;
   if(connection.phase==='connected'&&connection.inventory&&!connection.inventoryPending&&!connection.inventoryError){
    const prepared=measurementRuntime.prepare(page);
    if(!prepared.ready)return {path:'',message:prepared.reason};
   }
   return null;
  }
  function syncRunButton(page,issue=pageParameterIssue(page)){
   const button=runButtons.get(page.id);
   const {run:{running},activeProjectRun}=measurementRuntime.status();
   const stopping=running&&activeProjectRun&&runPageId===page.id;
   if(!button)return;
   const label=stopping?tr('停止测试','Stop test'):tr('执行测试','Run test');
   button.disabled=!stopping&&(running||Boolean(issue));
   const field=issue&&planFieldLabel(issue.path);
   button.title=!stopping&&issue?[field,issue.message].filter(Boolean).join(' · '):label;
  }
  function refreshParameterIssue(page){
   const issue=pageParameterIssue(page);
   syncRunButton(page,issue);
   const path=issue?.path||'';
   let fieldLabel=issue?.label||planFieldLabel(path);
   for(const field of editorRegion?.querySelectorAll?.('[data-dkts-parameter-path]')||[]){
    if(path&&field.getAttribute('data-dkts-parameter-path')===path){
     field.setAttribute('aria-invalid','true');
     field.setAttribute('aria-describedby','dkts-parameter-issue');
     fieldLabel=fieldLabel||field.getAttribute('aria-label')||field.labels?.[0]?.textContent;
    }else if(field.getAttribute('aria-describedby')==='dkts-parameter-issue'){
     field.removeAttribute('aria-invalid');
     field.removeAttribute('aria-describedby');
    }
   }
   if(parameterStatus){
    const message=issue?[fieldLabel,issue.message].filter(Boolean).join(' · '):'';
    if(parameterStatus.textContent!==message)parameterStatus.textContent=message;
    parameterStatus.hidden=!issue;
   }
   if(parameterOutputs?.control){
    if(page.kind==='time'){
     const timing=timeDrafts.get(page.id)?.settings||page.timing;
     parameterOutputs.control.value=timePageOutputs(timing);
    }else if(!page.timing)parameterOutputs.control.value=page.targets.map(target=>target.name).join(', ');
   }
  }
  function updateEditorPlan(path=''){
   if(!editorPlan)return;
   const s=state(),page=s.pages.find(row=>row.id===s.activeId);
   if(page.id!==editorPlan.id)return;
   const {draft}=editorPlan;
   if(path)draft.issuePath=path;
   try{
    checkedPlan(page,draft.settings);
    const previous=page.dc||page.timing;
    const nextSettings=page.dc?{...draft.settings,bodyResource:previous.bodyResource,specIds:previous.specIds}:draft.settings;
    if(JSON.stringify(previous)!==JSON.stringify(nextSettings)){
     const apply=page.dc?model.editDc:model.editTiming;
     saveProject(apply(s,nextSettings));
    }
   }catch{
    refreshParameterIssue(page);
    return false;
   }
   refreshParameterIssue(page);
   return true;
  }
  function dcInput(host,label,value,change,{key,terminal,path,disabled=false,kind='input',readOnly=false,help,placeholder}={}){
   const attributes={...(key?{'data-dkts-dc-field':key}:{}),...(placeholder?{placeholder}:{}),...(terminal?{'aria-label':terminal+(label?' '+label:'')}:{}),
    ...(path?{'data-dkts-parameter-path':path}:{}),...(help?{'data-dkds-tooltip':help}:{})};
   const commit=change?(next,input)=>{
    change(next);
    if(path==='referenceV')for(const linked of editorRegion?.querySelectorAll?.('[data-dkts-parameter-path="referenceV"]')||[])
     if(linked!==input)linked.value=next;
    if(path)updateEditorPlan(path);
   }:undefined;
   const numeric=['start','stop','step','points','value','referenceV','hold','delay'].includes(key)||/^(limits|strategy)\./.test(path||'');
   return fsproField(host,{kind,label,value,disabled,readOnly,attributes,
    ...(numeric&&commit&&!readOnly&&!disabled?{inputMode:touchNumeric?'none':'decimal',
     onFocus:event=>{const input=event.target;openNumericPad(input,label||attributes['aria-label'],next=>{input.value=next;commit(next,input);});}}:{}),
    onInput:commit?event=>commit(event.target.value,event.target):undefined});
  }
  function dcSelect(host,label,value,options,change,{key,terminal,ariaLabel,path,disabled=false,help}={}){
   const values=options.map(option=>typeof option==='string'?{value:option,label:option}:option);
   if(!values.some(option=>option.value===value))
    values.push({value,label:value+' · '+tr('待调整','Review')});
   return fsproField(host,{kind:'select',label,value,options:values,disabled,
    attributes:{...(key?{'data-dkts-dc-field':key}:{}),...(path?{'data-dkts-parameter-path':path}:{}),
     ...(ariaLabel||terminal?{'aria-label':ariaLabel||terminal+' '+label}:{}),
     ...(help?{'data-dkds-tooltip':help}:{})},
    onChange:change?event=>{
     const form=editorPlan;
     if(path&&form)form.draft.issuePath=path;
     change(event.target.value);
     if(path&&form===editorPlan)updateEditorPlan(path);
    }:undefined});
  }
  function dcDraft(p){
   if(!dcDrafts.has(p.id))dcDrafts.set(p.id,{settings:JSON.parse(JSON.stringify(p.dc))});
   return dcDrafts.get(p.id);
  }
  function redrawDc(){
   updateEditorPlan();
   const offset=parameters.scrollTop;
   render();
   parameters.scrollTop=offset;
  }
  function renderIvType(host,p){
   const dc=p.kind==='dc',settings=editorPlan.draft.settings;
   const value=dc?settings.preset:settings.testMode==='sequence'?'pulse-sequence':'pulse';
   const options=[
    {value:'optimized',label:tr('DC（优化加速）','DC Optimized Timing')},
    {value:'point-by-point',label:tr('DC（逐点）','DC Point By Point')},
    {value:'pulse',label:'Pulse I–V'},
    {value:'pulse-sequence',label:tr('任意波形 · PMU','Arbitrary waveform · PMU')}
   ];
   dcSelect(host,tr('类型','Type'),value,options,next=>{
    if(next===value)return;
    commitTransaction(()=>{
     const updated=model.setIvType(state(),next);
     dcDrafts.delete(p.id);
     timingDrafts.delete(p.id);
     editorSection='sweep';
     return updated;
    });
   },{key:'preset'});
  }
  function renderIvControls(host,p){
   const row=dcLayout(host,'dkts-dc-reference');
   row?.setAttribute?.('data-dkts-iv-controls','true');
   renderIvType(dcLayout(row,'dkts-dc-preset'),p);
   const refs=dcLayout(row,'dkts-dc-reference-fields'),settings=editorPlan.draft.settings;
   if(p.kind==='pulse'){
    const ground=p.terminals.find(term=>term.resource==='GNDU')?.logical||'GND';
    const active=measurementRuntime.pulseSweepPlan(p,settings).settings;
    const signal=active.testMode==='smu-sweep'?'d':active.terminal.toLowerCase();
    dcSelect(refs,'Ref Node',ground,[ground],null,{key:'reference',help:tr('脉冲参考为仪器地。','Pulse measurements use instrument ground.')});
    dcInput(refs,'Ref (V)','0',null,{readOnly:true,key:'referenceV'});
    parameterOutputs=dcInput(refs,'Outputs','I'+signal+', V'+signal,null,{readOnly:true,key:'outputs',
     help:tr('显示当前仪器采集信号。','Shows the signals acquired by the instrument.')});
    return;
   }
   const dc=settings,terminals=model.dcTerminals(p);
   const isGround=key=>key==='GND'||terminals.find(term=>term.logical===key)?.resource==='GNDU';
   const references=terminals.filter(term=>term.resource==='GNDU'||
    (dc.terminals[term.logical].mode==='voltage'&&dc.terminals[term.logical].role==='CONDITION'));
   dcSelect(refs,'Ref Node',dc.reference,['GND',...references.map(term=>term.logical)],value=>{
    dc.reference=value;
    if(value!=='GND')dc.terminals[value].ref='GND';
    if(isGround(value))dc.referenceV='0';
    redrawDc();
   },{key:'reference',path:'reference'});
   dcInput(refs,'Ref (V)',isGround(dc.reference)?'0':dc.referenceV,
    value=>{dc.referenceV=value;},{key:'referenceV',path:'referenceV',readOnly:isGround(dc.reference)});
   dcInput(refs,'Outputs',dc.outputs,value=>{dc.outputs=value;},{key:'outputs',path:'outputs',
    help:tr('以逗号或空格分隔：','Separate signals with commas or spaces: ')+model.dcOutputs(p).join(', ')});
  }
  function renderParameterControls(host,p){
   if(p.kind==='dc'||p.kind==='pulse'){renderIvControls(host,p);return;}
   const row=dcLayout(host,'dkts-dc-reference dkts-page-reference');
   row?.setAttribute?.('data-dkts-parameter-controls','true');
   const type=dcLayout(row,'dkts-dc-preset');
   dcInput(type,tr('类型','Type'),p.kind==='time'?tr('IVT · 时间扫描','IVT · Time sweep'):testTypeLabel(p.testType),
    null,{readOnly:true,key:'test-type'});
   const refs=dcLayout(row,'dkts-dc-reference-fields');
   const ground=p.terminals.find(term=>term.resource==='GNDU');
   const timing=editorPlan?.draft.settings;
   if(p.kind==='time'&&timing.mode!==model.TIME_PMU_MODE){
    const options=model.timeGroundNodes(p).map(node=>({value:node,label:node==='GND'?'GND':node+' · GNDU'}));
    dcSelect(refs,'Ref Node',model.timeReference(p,timing),options,value=>{timing.reference=value;},
     {key:'reference',path:'reference',help:tr('时间扫描以 0 V 为参考，可选 GND 或接到 GNDU 的端子。','Time sweeps use a 0 V reference. Select GND or a terminal mapped to GNDU.')});
   }else{
    dcInput(refs,'Ref Node',ground?ground.logical+' · GNDU':'GND',null,{readOnly:true,key:'reference'});
   }
   dcInput(refs,'Ref (V)','0',null,{readOnly:true,key:'referenceV'});
   const outputs=p.kind==='time'?timePageOutputs(timing):
    p.kind==='retention'?'Vd, Id, R':p.targets.map(target=>target.name).join(', ');
   parameterOutputs=dcInput(refs,'Outputs',outputs,null,{readOnly:true,key:'outputs',
    help:tr('在「目标」中设置测量输出。','Configure measurement outputs on the Target tab.')});
  }
  function dcMeasurementRanges(term,row,segments,terminals,variables,dc){
   if(row.mode==='voltage'){
    if(row.ref!=='GND'&&!terminals.some(t=>t.logical===row.ref&&t.resource==='GNDU'))return null;
    if(segments.some(segment=>segment.method==='generator'))return null;
    const values=segments.flatMap(segment=>segment.method==='constant'?[segment.value]:
     segment.method==='list'?segment.list.split(/[,\n]/):[segment.start,segment.stop]);
    try{
     const vars=Object.fromEntries(variables.map(variable=>[variable.name,Number(variable.value)]));
     return currentRanges(term,values.map(value=>model.dcExpression(value,vars,dc.polarity)));
    }catch{return [];}
   }
   const connection=measurementRuntime.status().connection;
   if(connection.phase!=='connected'||connection.inventoryError)return null;
   const slot=connection.inventory?.slots?.find(item=>item.family==='SMU'&&item.channel===Number(term.resource.slice(3)));
   if(!slot?.physicalIdentityVerified||!slot.ratingsVerified)return null;
   return hardware.getModuleCapability(slot.physicalType)?.electrical?.voltageRanges.map(range=>range.nominalV)??null;
  }
  function renderDcSweep(host,p,s,dc,redraw){
   const terminals=model.dcTerminals(p),smus=terminals.filter(term=>term.resource!=='GNDU');
   const panel=dcPanel(host,tr('输入设置','Input settings'),'dkts-dc-input-panel');
   const rangeUpdates=[];
   const updateRanges=()=>rangeUpdates.forEach(update=>update());
   const affected=p.terminals.filter(term=>term.logical!=='B'&&term.resource!=='None'&&!terminals.includes(term));
   if(affected.length)units.note.create(panel,{variant:'warning',text:
    affected.map(term=>term.logical+' · '+term.resource).join(' / ')+
    tr('：DC 偏置需使用 SMU 或 GNDU。',': DC bias requires SMU or GNDU.')});
   if(!terminals.length)units.emptyState.create(panel,{message:tr('请先分配 DC 端子。','Assign DC terminals first.')});
   for(const term of terminals){
    const key=term.logical,row=dc.terminals[key],ground=term.resource==='GNDU',root=dc.reference===key;
    const mode=ground?'common':root?'voltage':row.mode;
    const role=root||ground?'CONDITION':row.role;
    const {band,identity,settings,modeFields,segments}=terminalInputRow(panel,key,term.resource);
    band?.setAttribute?.('data-dkts-dc-terminal',key);
    const segmentList=root||ground?[{method:'constant',value:ground?'0':dc.referenceV}]:row.segments;
    const unit=mode==='current'?'A':'V';
    const methods=model.dcMethods(role).map(value=>({value,label:model.DC_METHODS[value]}));
    const availableRefs=mode==='current'||root||ground?[]:terminals.filter(other=>
     other.logical!==key&&(other.resource==='GNDU'||dc.terminals[other.logical].mode==='voltage'));
    dcSelect(identity,tr('参考','Ref'),ground||root?'GND':row.ref,['GND',...availableRefs.map(term=>term.logical)],
     value=>{row.ref=value;},{key:'ref',path:key+'.ref',terminal:key,disabled:ground||root||mode==='current'});
    dcSelect(modeFields,tr('模式','Mode'),mode,ground?[{value:'common',label:'Common'}]:
     [{value:'voltage',label:'Voltage'},{value:'current',label:'Current'}],value=>{
      if(row.mode!==value)for(const segment of row.segments)segment.range='auto';
      row.mode=value;
      if(value==='current')row.ref='GND';
      redraw();
     },{key:'mode',path:key+'.mode',terminal:key,disabled:ground||root});
    const roles=[{value:'CONDITION',label:'Condition'},{value:'X',label:'Xsweep'},{value:'P',label:'Psweep'}];
    dcSelect(modeFields,false,role,roles.filter(option=>option.value===role||
     (option.value==='CONDITION'?row.segments.length===1:
      !smus.some(other=>other.logical!==key&&dc.terminals[other.logical].role===option.value))),
     value=>{
      row.role=value;
      for(const segment of row.segments)
       if(!model.dcMethods(value).includes(segment.method))segment.method=value==='CONDITION'?'constant':'step';
      redraw();
     },{key:'role',path:key+'.role',ariaLabel:key+' '+tr('扫描角色','Scan role'),disabled:ground||root});
    const firstMethod=segmentList[0].method;
    const mixed=segmentList.some(segment=>segment.method!==firstMethod);
    const sharedMethod=mixed?'mixed':firstMethod;
    if(mixed)methods.unshift({value:'mixed',label:tr('请选择统一方法','Choose a shared method')});
    dcSelect(settings,tr('方法','Method'),sharedMethod,methods,value=>{
     if(value==='mixed')return;
     for(const segment of row.segments)segment.method=value;
     redraw();
    },{key:'method',path:key+'.method',terminal:key,disabled:ground||root});
    for(const [index,segment] of segmentList.entries()){
     const line=dcLayout(segments,'dkts-dc-primary');
     line?.setAttribute?.('data-dkts-dc-primary',String(index+1));
     if(mixed)units.note.create(line,{variant:'warning',className:'dkts-dc-legacy-method',
      text:tr('第 ','Segment ')+(index+1)+' · '+model.DC_METHODS[segment.method]});
     const fields=dcLayout(line,'dkts-dc-segment-fields');
     const field=(name,label)=>dcInput(fields,label,segment[name],value=>{
      if(root&&name==='value')dc.referenceV=value;
      else segment[name]=value;
      updateRanges();
     },{key:name,path:root&&!ground?'referenceV':key+'.segments.'+index+'.'+name,terminal:key,readOnly:ground,help:name==='formula'?
      tr('支持页面变量、scale()、getx() 及有 Psweep 时的 getp()。',
       'Supports Page Var, scale(), getx(), and getp() when a Psweep exists.'):undefined});
     if(segment.method==='constant')field('value',tr('设定值','Value')+' ('+unit+')');
     else if(segment.method==='list')field('list','List ('+unit+')');
     else if(segment.method==='generator')field('formula',tr('表达式','Expression'));
     else{
      field('start','Start ('+unit+')');
      field('stop','Stop ('+unit+')');
      if(segment.method==='step')field('step','Step ('+unit+')');
      else field('points','Points');
     }
     if(dc.preset==='point-by-point'&&role!=='CONDITION'){
      const options=()=>rangeChoices(dcMeasurementRanges({...term,sourceMode:mode},row,[segment],terminals,p.variables,dc),segment.range);
      const measurementUnit=mode==='voltage'?'A':'V';
      const field=dcSelect(fields,tr('量程','Range')+' ('+measurementUnit+')',segment.range,options().choices,
       value=>{segment.range=value;},{key:'range',path:key+'.segments.'+index+'.range',terminal:key,help:options().help});
      rangeUpdates.push(()=>field.setOptions(options().choices,{value:segment.range}));
     }
     if(role!=='CONDITION')sweepSegmentActions(line,{removeId:'dc-remove-'+key+'-'+index,addId:'dc-add-'+key,index,rows:row.segments.length,editable:!mixed,
      remove:()=>{row.segments.splice(index,1);redraw();},
      add:()=>{row.segments.push({...segment});redraw();}});
    }
   }
   const bottom=dcLayout(host,'dkts-dc-bottom');
   const limitColumns=[['I (A)','limitI'],['V (V)','limitV']];
   if(dc.preset==='optimized')limitColumns.push([tr('最低电流档 (A)','Min. current range (A)'),'minimumRangeA']);
   renderDcLimitTable(bottom,terminals,limitColumns,(line,term,[label,key])=>{
    const {logical,resource}=term,row=dc.terminals[logical],ground=resource==='GNDU';
    if(key==='minimumRangeA'){
     if(ground||row.mode!=='voltage'){
      units.note.create(line,{variant:'meta',text:'—'});
      return;
     }
     const settings=()=>rangeChoices(dcMeasurementRanges({...term,sourceMode:'voltage'},row,
      row.segments,terminals,p.variables,dc),row.minimumRangeA||'auto');
     const view=settings(),help=tr('仪器在该档及以上自动选择电流量程。','The instrument autoranges at or above this current range.');
     const control=dcSelect(line,false,row.minimumRangeA||'auto',view.choices,value=>{row.minimumRangeA=value;},
      {key,path:logical+'.'+key,ariaLabel:logical+' '+label,help:help+' '+view.help});
     rangeUpdates.push(()=>control.setOptions(settings().choices,{value:row.minimumRangeA||'auto'}));
     return;
    }
    dcInput(line,false,ground?'':row[key],value=>{row[key]=value;},
     {key,path:logical+'.'+key,terminal:logical+' '+label,readOnly:ground,placeholder:ground?'—':undefined});
   });
   renderVariablesPanel(bottom,p,'fill');
   renderDcSpecs(bottom,p,s.specs.filter(spec=>spec.deviceId===s.activeDeviceId));
  }
  function renderDcLimitTable(host,terminals,columns,renderCell){
   const limits=dcPanel(host,t('Limits'),'dkts-dc-limits',{sizing:'fill'});
   limits.classList?.toggle('dkts-dc-limit-single',columns.length===1);
   limits.classList?.toggle('dkts-dc-limit-with-range',columns.length===3);
   const head=dcLayout(limits,'dkts-dc-limit-row');
   for(const name of ['Node',...columns.map(([label])=>label)])units.note.create(head,{variant:'meta',text:name});
   for(const terminal of terminals){
    const line=dcLayout(limits,'dkts-dc-limit-row');
    units.note.create(line,{variant:'meta',text:terminal.logical});
    for(const column of columns)renderCell(line,terminal,column);
   }
  }
  function renderDcSpecs(host,p,available){
   const panel=dcPanel(host,t('Associate Spec'),'dkts-dc-specs',{sizing:'fill',actions:[{
    id:'dc-add-spec',label:'＋',title:t('新建并关联规格'),variant:'quiet',
    onInvoke:()=>commitTransaction(()=>model.addSpec(state()))
   }]});
   const associated=p.dc.specIds;
   const unselected=available.filter(spec=>!associated.includes(spec.id));
   if(unselected.length)dcSelect(panel,tr('添加已有规格','Add existing spec'),'',[
    {value:'',label:tr('选择规格','Select spec')},...unselected.map(spec=>({value:spec.id,label:spec.name}))
   ],value=>{if(value)commitTransaction(()=>model.associateSpec(state(),value));},{key:'associateSpec'});
   if(!associated.length)units.emptyState.create(panel,{message:tr('尚未关联规格。','No associated specs.')});
   for(const id of associated){
    const row=dcLayout(panel,'dkts-dc-spec-row');
    units.note.create(row,{variant:'meta',text:available.find(spec=>spec.id===id)?.name||id});
    units.action.create(row,{id:'dc-remove-'+id,label:'−',title:tr('解除关联','Remove association'),
     variant:'quiet',onInvoke:()=>commitTransaction(()=>model.removeDcSpec(state(),id))});
   }
  }
  function renderDcTarget(host,p,dc){
   const formula=dcPanel(host,tr('公式','Formula'),'dkts-dc-target');
   dcInput(formula,tr('目标公式','Target formula'),dc.target.formula,value=>{dc.target.formula=value;},
    {key:'formula',path:'target.formula',kind:'textarea'});
   const bottom=dcLayout(host,'dkts-dc-bottom');
   const plot=dcPanel(bottom,tr('绘图','Plot'),'dkts-dc-plot');
   for(const key of ['x','y'])dcInput(plot,key.toUpperCase(),dc.target[key],value=>{dc.target[key]=value;},{key:'plot-'+key,path:'target.'+key});
   for(const key of ['h','p'])dcInput(plot,key.toUpperCase(),dc.target[key],value=>{dc.target[key]=value;},{key:'plot-'+key,path:'target.'+key,help:key==='p'?tr('Psweep 设定值，以逗号分隔','Comma-separated Psweep source levels'):tr('第二输出表达式，在独立 Target H 图窗显示','Secondary expression shown in a Target H plot frame')});
   renderVariablesPanel(bottom,p);
   const quoted=dcPanel(bottom,'Quote Var','dkts-dc-quote');
   for(const signal of dc.outputs.trim().split(/[\s,]+/).filter(Boolean))
    units.note.create(quoted,{variant:'meta',text:signal+' · '+tr('输出','Output')});
   for(const {logical} of model.dcTerminals(p)){
    const {role}=dc.terminals[logical];
    units.note.create(quoted,{variant:'meta',text:logical+' · '+({X:'Xsweep',P:'Psweep',CONDITION:'Condition'}[role])});
   }
  }
  function renderDcStrategy(host,dc,redraw){
   const panel=dcPanel(host,tr('测试策略','Measurement strategy'),'dkts-dc-strategy');
   const row=dcLayout(panel,'dkts-dc-strategy-fields'),settings=dc.strategy;
   dcSelect(row,tr('设置','Setting'),settings.mode,[{value:'global',label:'Global Setting'},
    {value:'local',label:'Local Setting'}],value=>{settings.mode=value;redraw();},{key:'strategy'});
   if(settings.mode==='local'){
    const speeds=[{value:'fast',label:tr('快速','Fast')},{value:'normal',label:tr('标准','Normal')},{value:'quiet',label:tr('低噪声','Quiet')}];
    if(settings.integrationPreset==='legacy')speeds.push({value:'legacy',label:tr('旧积分设置 · ','Legacy integration · ')+settings.integration+' s'});
    dcSelect(row,tr('测量速度','Measurement speed'),settings.integrationPreset||'normal',speeds,
     value=>{settings.integrationPreset=value;if(value!=='legacy')settings.integration='';redraw();},{key:'integration',path:'integration'});
    dcInput(row,tr('延迟时间 (s)','Delay time (s)'),settings.delay,
     value=>{settings.delay=value;},{key:'delay',path:'delay',help:'Default: blank'});
   }else{
    units.note.create(panel,{variant:'meta',text:tr('全局 SMU 积分档在顶栏「端口」右侧设置。','Set the global SMU integration in the top toolbar, next to Ports.')});
   }
   if(dc.preset==='optimized'||dc.preset==='point-by-point'){
    dcInput(row,tr('首点保持 (s)','Hold time (s)'),settings.hold,value=>{settings.hold=value;},
     {key:'hold',path:'hold',help:'Default: blank'});
   }
   if(dc.preset==='point-by-point'){
    dcSelect(row,tr('超限处理','On limit'),settings.onLimit,[
     {value:'stop',label:tr('停止本测试','Stop this test')},
     {value:'skip',label:tr('跳过该点','Skip this point')}
    ],value=>{settings.onLimit=value;},{key:'onLimit',path:'onLimit'});
   }
   {
    dcSelect(row,tr('扫描方向','Sweep direction'),settings.direction,[
     {value:'forward',label:tr('正向','Forward')},
     {value:'forward-reverse',label:tr('正向 / 反向','Forward / Reverse')}
    ],value=>{settings.direction=value;},{key:'direction',path:'direction'});
   }
  }
  function renderDc(host,p,s){
   const dc=editorPlan.draft.settings;
   const surface=dcLayout(host,'dkts-dc-editor');
   surface?.setAttribute?.('data-dkts-dc-editor',editorSection);
   if(editorSection==='sweep')renderDcSweep(surface,p,s,dc,redrawDc);
   else if(editorSection==='target')renderDcTarget(surface,p,dc);
   else renderDcStrategy(surface,dc,redrawDc);
  }

  function timeDraft(p){
   if(!timeDrafts.has(p.id))timeDrafts.set(p.id,{settings:JSON.parse(JSON.stringify(p.timing))});
   return timeDrafts.get(p.id);
  }
  function smuIntegrationPresets(){
   return [{value:'short',label:tr('短 · 0.1 PLC','Short · 0.1 PLC')},
    {value:'medium',label:tr('中 · 1 PLC','Medium · 1 PLC')},
    {value:'long',label:tr('长 · 10 PLC','Long · 10 PLC')}];
  }
  function terminalColor(terminal){
   const tag=workspace?.querySelector?.('[data-dkts-terminal-tone="'+terminal+'"]');
   return tag?window.getComputedStyle(tag).getPropertyValue('--dkts-terminal-accent').trim():undefined;
  }
  function smuTimePlotData(settings,terminals,grid){
   const data=emptyPlanPlot();
   if(!grid)return data;
   for(const term of terminals){
    const {logical,resource}=term;
    const current=settings.sourceModes[logical]==='current',unit=current?'A':'V';
    const bank=current?'currentBias':'bias';
    const values=settings.segments.map(segment=>String(segment[bank][logical]).trim());
    if(values.some(value=>!value||!Number.isFinite(Number(value))))continue;
    const levels=values.map(Number),color=terminalColor(logical);
    const points=levels.flatMap((y,i)=>[{x:grid.starts[i],y},{x:grid.starts[i+1]??grid.durationS,y}]);
    data.curves.push({id:logical,label:logical+' · '+t(logicalNames[logical])+' / '+resource,color,points});
    for(const [i,y] of levels.entries())data.rows.push({source:'planned',terminal:logical,unit,segment:i+1,
     axis:grid.pointsAxis?'point':grid.readings.length?'estimated_wait_s':'planned_s',start:grid.starts[i],
     end:grid.pointsAxis&&grid.starts[i+1]!==undefined?grid.starts[i+1]-1:grid.starts[i+1]??grid.durationS,bias:y});
    const events=settings.events.filter(event=>event.terminal===logical);
    if(!events.length)continue;
    const samples=grid.readings.length?grid.readings:events.flatMap(event=>{
     const start=Number(event.startS),step=Number(event.intervalS),count=Number(event.points);
     const stride=Math.max(1,Math.ceil(count/128));
     return Array.from({length:Math.ceil(count/stride)},(_,index)=>{
      const at=start+index*stride*step;
      return {at,segment:Math.max(0,grid.starts.findLastIndex(begin=>begin<=at))};
     });
    });
    const stride=Math.max(1,Math.ceil(samples.length/128));
    samples.forEach(({at,segment},index)=>{
     if(index%stride&&index!==samples.length-1)return;
     data.markers.push({id:logical+'-'+index,curveId:logical,locked:true,x:at,y:levels[segment],color});
    });
   }
   return data;
  }
  const timeOutputs=events=>[...new Set(events.map(event=>(event.quantity==='Voltage'?'V':'I')+event.terminal.toLowerCase()))].join(', ');
  const timePageOutputs=timing=>{
   if(timing.mode!==model.TIME_PMU_MODE)return timeOutputs(timing.events);
   if(!timing.pmu.biasSteps.segments.some(row=>row.measure))return '';
   const terminal=timing.pmu.terminal.toLowerCase();
   return 'I'+terminal+', V'+terminal;
  };
  function renderTimeMode(host,settings){
   const smu=['native-fixed','native-list'].includes(settings.mode);
   dcSelect(host,tr('方式','Mode'),smu?'smu-bias':settings.mode,[
    {value:'smu-bias',label:tr('时间偏置 · SMU','Time bias · SMU')},
    {value:model.TIME_PMU_MODE,label:tr('分段脉冲 · PMU','Segmented pulse · PMU')},
    {value:'linear-step',label:tr('线性步进 · 计划','Linear Step Plan')}
   ],value=>{
    if(smu)settings.smuMode=settings.mode;
    settings.mode=value==='smu-bias'?(settings.segments.length>1||settings.smuMode==='native-list'?'native-list':'native-fixed'):value;
    if(value===model.TIME_PMU_MODE)settings.pmu??=model.defaultPmuTimeSettings();
    redrawDc();
   },{key:'time-mode',path:'mode'});
  }
  function renderTime(host,p){
   const draft=editorPlan.draft,settings=draft.settings,list=settings.mode==='native-list',native=settings.mode==='native-fixed';
   const surface=dcLayout(host,'dkts-dc-editor dkts-time-editor');
   surface?.setAttribute?.('data-dkts-time-editor',editorSection);
   if(settings.mode===model.TIME_PMU_MODE){
    const panel=(zh,en,target=surface)=>dcLayout(dcPanel(target,tr(zh,en),'dkts-timing-panel'),'dkts-timing-fields');
    settings.pmu.rangeV='auto';
    renderArbTiming(surface,p,settings.pmu,(key,value)=>{
     settings.pmu[key]=value;
     updateEditorPlan('pmu.'+key);
    },panel,settings);
    return;
   }
   const smus=p.terminals.filter(term=>isSmu(term)&&(!(native||list)||term.logical!=='B'));
   surface?.style?.setProperty?.('--dkts-time-segment-fields',String(2+smus.length));
   let plot=null,plotData=emptyPlanPlot(),displayTerminals=[],status=null,segmentCount=null,samplePoints=null;
   const timeValue=value=>Number.isFinite(value)?String(Number(value.toPrecision(12))):'—';
   function refreshPlan(){
    let plan=null,grid=null;
    try{grid=model.timeGrid(settings);}catch{}
    try{plan=model.timedSummary('time',settings);}catch{}
    const mapped=settings.events.every(event=>smus.some(term=>term.logical===event.terminal));
    if(segmentCount)segmentCount.value=String(grid?.segmentCount??'—');
    if(samplePoints)samplePoints.value=String(grid?.samplePoints??'—');
    if(status){
     status.textContent=plan&&mapped?(native||list?tr('仪器执行 · ','Instrument execution · '):tr('单循环 ','Per cycle ')+timeValue(plan.durationS)+' s · ')+plan.cycles+
      tr(' 循环 · ',' cycles · ')+plan.points+tr(' 次计划读数',' planned event readings'):'';
     status.setAttribute('data-dkts-time-valid',String(Boolean(plan&&mapped)));
     status.hidden=!(plan&&mapped);
    }
    let previewGrid=null;
    try{previewGrid=model.timePreviewGrid(settings,draft.previewAxis);}catch{}
    plotData=smuTimePlotData(settings,displayTerminals,plan?previewGrid:null);
    plot?.requestRender?.('timing-plan');
   }
   const plannedText=(parent,row,key,zh,en,path=key,changed)=>scalarField(parent,tr(zh,en),row[key],value=>{
    row[key]=value;
    changed?.();
    updateEditorPlan(path);
    refreshPlan();
   },false,{'data-dkts-timing-field':key,'data-dkts-parameter-path':path},false,true);
   const action=(parent,id,label,title,enabled,onInvoke)=>units.action.create(parent,{id,label,title,variant:'quiet',enabled,onInvoke});
   if(editorSection==='sweep'){
    const input=dcLayout(surface,'dkts-time-setup');
    const oneCycle=dcPanel(input,tr('时间扫描 · 单周期','Time sweep · One cycle'),'dkts-time-panel dkts-time-settings');
    const controls=dcLayout(oneCycle,'dkts-time-grid-fields');
    renderTimeMode(controls,settings);
    if(!native&&!list){
     const switchStep=plannedText(controls,settings,'switchStepS','切换步长 (s)','Switching step (s)');
     timeHelp(switchStep.label,tr('切换步长','Switching step'),tr('每段持续时间须为切换步长的整数倍。','Each segment duration must be a whole multiple of the switching step.'));
     segmentCount=dcInput(controls,tr('切换步数','Switch count'),'—',null,{readOnly:true,key:'time-segments'}).control;
     renderSamplingField(controls,draft,[
      [tr('计划采样步长 (s)','Planned step (s)'),'sampleStepS'],
      [tr('计划采样频率 (Hz)','Planned rate (Hz)'),'sampleStepS']
     ],showRate=>showRate?reciprocal(settings.sampleStepS,1):settings.sampleStepS,(showRate,value)=>{
      settings.sampleStepS=showRate?reciprocal(value,1):value;
      updateEditorPlan('sampleStepS');
      refreshPlan();
     },{scientificRate:true});
    }
    if(native){
     const event=settings.events[0];
     // P1-04: signals that still follow signal 1 move with it; signals given
     // their own schedule on the Target tab keep it.
     const shared=(key,zh,en)=>{const before=settings.events.map(signal=>signal[key]);
      return plannedText(controls,event,key,zh,en,'events.0.'+key,()=>{
       settings.events.forEach((signal,i)=>{if(i&&before[i]===before[0])signal[key]=event[key];});
      });};
     const start=shared('startS','首点前等待 (s)','Wait before first reading (s)');
     const interval=shared('intervalS','读数后等待 (s)','Wait after each reading (s)');
     const phaseRead=(zh,en)=>({label:tr(zh,en),read:true,detail:()=>tr('积分＋读出','Integration + readout')});
     const phases=[
      {label:tr('偏置后等待','Wait at bias'),detail:()=>event.startS+' s'},
      phaseRead('读数 1','Read 1'),
      {label:tr('读数后等待','Wait after reading'),detail:()=>event.intervalS+' s'},
      phaseRead('读数 2','Read 2')
     ];
     timeWaitHelp(start,tr('首次读数前等待','Wait before first reading'),tr('设定偏置后，到开始第一次读数的等待。填 0 可省略这段等待。','Wait after setting bias and before the first reading. Enter 0 to omit this wait.'),phases,0);
     timeWaitHelp(interval,tr('读数后等待','Wait after each reading'),tr('一次读数完成后，到开始下一次读数的等待。填 0 时仍需积分与读出。','Wait after one reading completes. At 0, integration and readout still take time.'),phases,2);
    }else if(list){
     const delay=plannedText(controls,settings,'listDelayS','每点稳定等待 (s)','Settling delay per point (s)');
     const wait={label:tr('偏置后等待','Settle at bias'),detail:()=>settings.listDelayS+' s'};
     const read={label:tr('读取本点','Read the point'),read:true,detail:()=>tr('积分＋读出','Integration + readout')};
     timeWaitHelp(delay,tr('每点稳定等待','Settling delay per point'),tr('每点设置偏置后，先等待，再积分读出。','Each point sets bias, waits, then integrates and reads.'),[wait,read,{...wait,level:true},{...read,level:true}],0);
    }
    if(!native)samplePoints=dcInput(controls,tr('单周期总采样点','Total Time Points'),'—',null,{readOnly:true,key:'time-points'}).control;
    const repeat=dcPanel(input,tr('重复','Repeat'),'dkts-time-panel dkts-time-repeat');
    plannedText(dcLayout(repeat,'dkts-time-grid-fields'),settings,'cycles','循环次数','Cycles');
    const panels=dcLayout(surface,'dkts-time-workspace');
    const inputs=dcPanel(panels,tr('时间偏置表','Time Bias Table'),'dkts-time-panel dkts-time-inputs');
    const rangeUpdates=[];
    const sourceSettings=dcLayout(inputs,'dkts-time-source-modes');
    if(native||list){
     const voltagePorts=smus.filter(term=>settings.sourceModes[term.logical]!=='current');
     if(voltagePorts.length){
      for(const term of voltagePorts){
       const saved=term.rangeMode==='auto'?'auto':term.rangeValue;
       const ranges=()=>{
        const levels=settings.segments.map(segment=>segment.bias[term.logical]);
        const values=levels.every(level=>String(level??'').trim()&&Number.isFinite(Number(level)))?levels.map(Number):[];
        return rangeChoices(currentRanges({...term,sourceMode:'voltage'},values),saved);
       };
       const view=ranges();
       const label=tr('最低电流档 (A)','Min. current range (A)');
       const select=dcSelect(sourceSettings,term.logical+' · '+label,saved,view.choices,value=>{
        commitTransaction(()=>model.edit(state(),term.logical,value==='auto'?{rangeMode:'auto'}:
         {rangeMode:'limited-auto',rangeValue:value}));
       },{key:'time-current-range',help:view.help});
       rangeUpdates.push(()=>select.setOptions(ranges().choices,{value:saved}));
      }
     }
    }
    const unitFor=key=>settings.sourceModes[key]==='current'?'A':'V';
    for(const term of smus){
     const key=term.logical;
     dcSelect(sourceSettings,key+' · '+t(logicalNames[key])+' '+tr('输出','Source'),settings.sourceModes[key],[
      {value:'voltage',label:tr('电压 (V)','Voltage (V)')},{value:'current',label:tr('电流 (A)','Current (A)')}
     ],value=>{settings.sourceModes[key]=value;redrawDc();},
     {key:'time-source-'+key,path:'sourceModes.'+key});
    }
    if((native||list)&&smus.some(term=>settings.sourceModes[term.logical]==='current')){
     for(const term of smus.filter(term=>settings.sourceModes[term.logical]==='current'))plannedText(sourceSettings,settings.voltageLimitsV,term.logical,term.logical+' · '+tr('电压保护 (V)','Voltage compliance (V)'),term.logical+' · Voltage compliance (V)','voltageLimitsV.'+term.logical);
    }
    const table=dcLayout(inputs,'dkts-time-table');
    if(!smus.length)units.note.create(table,{variant:'warning',text:tr('请在工程顶栏分配 SMU 端子。','Assign an SMU terminal in the project toolbar.')});
    const byPoint=native||list;
    const head=dcLayout(table,'dkts-time-segment dkts-time-column-head');
    for(const label of [tr('段','Index'),byPoint?tr('点号范围','Point range'):tr('起始 (s)','Start (s)'),byPoint?tr('点数','Readings'):tr('持续时间 (s)','Duration (s)'),...smus.map(term=>
     term.logical+' · '+t(logicalNames[term.logical])+' ('+unitFor(term.logical)+')')]){
     if(label===tr('点数','Readings')){
      const caption=dcLayout(head,'dkts-bias-column-caption');
      units.note.create(caption,{variant:'meta',text:label});
      timeHelp(caption,tr('每周期采样点数','Samples per cycle'),tr('从 1 编号。60 点为 1–60，下一段从 61 开始。','Numbering starts at 1. A 60-point segment spans 1–60. The next starts at 61.'));
     }else units.note.create(head,{variant:'meta',text:label});
    }
    const starts=[];
    function refreshStarts(){
     let start=0;
     for(const [index,segment] of settings.segments.entries()){
      const amount=native?settings.events[0].points:list?segment.listPoints:segment.durationS;
      const count=Number(amount),end=Number.isFinite(start)&&count>0?start+count:NaN;
      if(starts[index])starts[index].value=byPoint?
       (Number.isSafeInteger(end)?(start+1===end?String(end):(start+1)+'–'+end):'—'):
       (Number.isFinite(start)?String(Number(start.toPrecision(12))):'—');
      start=end;
     }
    }
    for(const [index,segment] of settings.segments.entries()){
     const line=dcLayout(table,'dkts-time-segment');
     line?.setAttribute?.('data-dkts-time-segment',String(index+1));
     units.note.create(line,{variant:'meta',text:String(index+1)});
     starts.push(dcInput(line,byPoint?tr('点号范围','Point range'):tr('起始 (s)','Start (s)'),'0',null,{readOnly:true,key:'time-start'}).control);
     if(native)plannedText(line,settings.events[0],'points','点数','Readings','events.0.points',()=>{
      for(const event of settings.events)event.points=settings.events[0].points;
      refreshStarts();
     });
     else if(list)plannedText(line,segment,'listPoints','点数','Readings','segments.'+index+'.listPoints',refreshStarts);
     else plannedText(line,segment,'durationS','持续时间 (s)','Duration (s)','segments.'+index+'.durationS',refreshStarts);
     for(const terminal of smus){
      const key=terminal.logical,unit=unitFor(key),bank=unit==='A'?'currentBias':'bias';
      const label=key+' · '+t(logicalNames[key])+' ('+unit+')';
      plannedText(line,segment[bank],key,label,label,'segments.'+index+'.'+bank+'.'+key,()=>rangeUpdates.forEach(update=>update()));
     }
     units.action.create(line,{id:'remove-time-segment-'+index,label:'−',title:tr('删除时间段','Remove time segment'),
      variant:'secondary',direct:true,enabled:settings.segments.length>1,onInvoke:()=>{
       settings.segments.splice(index,1);
       if(list&&settings.segments.length===1){
        settings.mode='native-fixed';
        settings.smuMode=settings.mode;
        const {startS,intervalS}=settings.events[0];
        for(const event of settings.events)Object.assign(event,{points:settings.segments[0].listPoints,startS,intervalS});
       }
       redrawDc();
      }});
    }
    refreshStarts();
    units.action.create(inputs,{id:'add-time-segment',label:'＋ '+tr('新增时间段','Add time segment'),
     variant:'secondary',direct:true,enabled:settings.segments.length<64,onInvoke:()=>{
      const last=settings.segments.at(-1);
      if(native){
       last.listPoints=settings.events[0].points;
       settings.mode='native-list';
       settings.smuMode=settings.mode;
      }
      settings.segments.push({...last,...(byPoint?{listPoints:'1'}:{}),bias:{...last.bias},currentBias:{...last.currentBias}});
      redrawDc();
     }});
    const unitsUsed=[...new Set(smus.map(term=>unitFor(term.logical)))];
    const displayUnit=unitsUsed.includes(draft.previewUnit)?draft.previewUnit:unitsUsed[0]||'V';
    displayTerminals=smus.filter(term=>unitFor(term.logical)===displayUnit);
    const estimates=byPoint&&draft.previewAxis==='time';
    const axisTitle=byPoint?(estimates?tr('估算时间 (s)','Estimated time (s)'):tr('点号','Point index')):tr('时间 (s)','Time (s)');
    plot=createPlanPlot(panels,p,native?tr('偏置预览','Bias preview'):tr('计划时序预览','Planned timing'),
     axisTitle,displayUnit==='A'?tr('计划偏置 (A)','Planned bias (A)'):tr('计划偏置 (V)','Planned bias (V)'),()=>plotData,()=>[
      ...(byPoint?[
       {id:'dkts-plan-axis-point',label:(!estimates?'✓ ':'')+tr('点号','Point index'),onInvoke:()=>{draft.previewAxis='point';redrawDc();}},
       {id:'dkts-plan-axis-time',label:(estimates?'✓ ':'')+tr('估算时间（仅等待）','Estimated time (waits only)'),onInvoke:()=>{draft.previewAxis='time';redrawDc();}}
      ]:[]),
      ...unitsUsed.map(unit=>({id:'dkts-plan-unit-'+unit,label:(displayUnit===unit?'✓ ':'')+(unit==='A'?tr('电流 (A)','Current (A)'):tr('电压 (V)','Voltage (V)')),
       onInvoke:()=>{draft.previewUnit=unit;redrawDc();}}))
     ]);
   }else if(editorSection==='target'){
    const bySignal=native||list;
    const target=dcPanel(surface,bySignal?tr('采集信号','Measured signals'):tr('测量事件','Measure Event'),'dkts-time-panel');
    for(const [index,event] of settings.events.entries()){
     const row=dcLayout(target,bySignal?'dkts-time-event dkts-time-signal':'dkts-time-event');
     row?.setAttribute?.('data-dkts-time-event',String(index+1));
     const path=key=>'events.'+index+'.'+key;
     dcSelect(row,tr('端子','Terminal'),event.terminal,smus.map(term=>({value:term.logical,label:term.logical+' · '+t(logicalNames[term.logical])})),
      value=>{event.terminal=value;refreshPlan();},{key:'time-terminal',path:path('terminal')});
     dcSelect(row,tr('测量量','Quantity'),event.quantity,[{value:'Current',label:tr('电流','Current')},
      {value:'Voltage',label:tr('电压','Voltage')}],value=>{event.quantity=value;refreshPlan();},
      {key:'time-quantity',path:path('quantity')});
     if(!bySignal){
      plannedText(row,event,'startS','起始时间 (s)','Start Time (s)',path('startS'));
      plannedText(row,event,'intervalS','事件间隔 (s)','Interval Time (s)',path('intervalS'));
      plannedText(row,event,'averageS','平均窗口 (s)','Average Time (s)',path('averageS'));
      plannedText(row,event,'points','点数','Points',path('points'));
     }else if(native&&!list){
      // P1-04: each signal is an independent event on the instrument clock.
      plannedText(row,event,'startS','起始时间 (s)','Start Time (s)',path('startS'));
      const nativeInterval=plannedText(row,event,'intervalS','事件间隔 (s)','Interval Time (s)',path('intervalS'));
      plannedText(row,event,'points','点数','Points',path('points'));
      if(index===0&&nativeInterval)timeWaitHelp(nativeInterval,tr('仪器读数节拍','Instrument reading cadence'),tr('各信号的起点与间隔按仪器读数节拍对齐：仪器每次读数后等待公共间隔，读数本身还需积分与自动量程时间（本机 4 路信号约 0.28 s），首点另有量程稳定时间。实际时刻以记录中的仪器时间戳为准。','The start and interval of each signal are aligned to the instrument reading cadence: the instrument waits the common interval after each reading, and each reading also takes integration and auto-range time. The recorded instrument timestamps are the actual times.'));
     }
     action(row,'remove-time-event-'+index,'−',bySignal?tr('删除采集信号','Remove measured signal'):tr('删除测量事件','Remove measure event'),settings.events.length>1,
      ()=>{settings.events.splice(index,1);redrawDc();});
    }
    const addLabel=bySignal?tr('新增采集信号','Add signal'):tr('新增测量事件','Add measure event');
    action(target,'add-time-event','＋ '+addLabel,addLabel,settings.events.length<(bySignal?Math.min(6,smus.length*2):16),
     ()=>{if(bySignal){const candidates=smus.flatMap(term=>['Current','Voltage'].map(quantity=>({terminal:term.logical,quantity})));const next=candidates.find(c=>!settings.events.some(e=>e.terminal===c.terminal&&e.quantity===c.quantity));if(!next)return;settings.events.push({...settings.events[0],...next});}else settings.events.push({...settings.events.at(-1)});redrawDc();});
   }else if(!native&&!list){
    const strategy=dcPanel(surface,tr('测试策略','Measurement strategy'),'dkts-time-panel');
    const controls=dcLayout(strategy,'dkts-dc-strategy-fields');
    const presets=[{value:'instrument',label:tr('计划默认','Planning default')},...smuIntegrationPresets()];
    if(settings.integrationS!=='')presets.push({value:'legacy',label:tr('旧方案 · ','Legacy plan · ')+settings.integrationS+' s'});
    const integration=dcSelect(controls,tr('SMU 积分档','SMU integration preset'),settings.integrationS!==''?'legacy':settings.integrationPreset,
     presets,value=>{
      if(value==='legacy')return;
      settings.integrationS='';
      settings.integrationPreset=value;
      redrawDc();
     },{key:'time-integration-preset',path:'integrationPreset'});
    timeHelp(integration.label,tr('SMU 积分档','SMU integration'),tr(
     '积分时间随 50/60 Hz 电源线频率变化。','Integration time depends on the 50/60 Hz line frequency.'));
   }else{
    const strategy=dcPanel(surface,tr('测试策略','Measurement strategy'),'dkts-time-panel');
    timeHelp(strategy,tr('SMU 积分档','SMU integration'),tr(
     '在顶栏「端口」右侧的「积分」设置。','Use Integration in the top toolbar next to Ports.'));
   }
   const summary=dcPanel(surface,tr('方案校验','Plan checks'),'dkts-time-panel');
   mountParameterIssue(summary);
   status=units.note.create(summary,{variant:'meta',className:'dkts-time-status',text:''});
   status?.setAttribute?.('aria-live','polite');
   refreshPlan();
  }

  function renderSweep(host,p,s){
   if(!['iv','transfer','output'].includes(p.kind)){
    units.note.create(host,{variant:'warning',
     text:tr('此测试类型的专用波形编辑器尚未接入。','The waveform editor is unavailable for this test type.')});
    return;
   }
   const input=units.panel.create(host,{variant:'headed',title:tr('输入设置','Input settings'),
    sizing:'content',className:'dkts-input-settings',actionHost:true});
   const reference=p.terminals.find(term=>term.resource==='GNDU');
   if(reference){
    const row=units.layout.create(input.header.actionHost||input.header.actions,
     {variant:'identity',className:'dkts-input-reference dkts-terminal-caption'});
    units.note.create(row,{variant:'meta',text:tr('参考端','Reference')});
    renderTerminalCaption(row,reference);
   }
   renderSweepAxis(input.body,p,'X');
   renderSweepAxis(input.body,p,'P');
   renderFixedBias(input.body,p);
   const options=units.layout.create(host,{variant:'identity',className:'dkts-sweep-options'});
   renderLimitsPanel(options,p);
   renderVariablesPanel(options,p);
   renderAssociateSpecPanel(options,p,s);
   renderTerminalSettings(host,p);
  }
  function renderTerminalSettings(host,p){
   const visible=model.visible(p).filter(isSmu);
   const panel=units.panel.create(host,{variant:'headed',title:t('Terminal Settings'),
    meta:'',sizing:'content',className:'dkts-terminal-settings'});
   if(!visible.length){units.emptyState.create(panel.body,{message:'尚未分配测量 SMU。'});return;}
   panel.header?.title?.setAttribute?.('data-dkds-tooltip',tr('扫描段选 Auto 时使用本区量程设置，电流保护独立校验。',
    'The Auto segment range uses these terminal settings. Compliance is checked separately.'));
   for(const term of visible){
    const row=units.layout.create(panel.body,{variant:'identity',className:'dkts-terminal-setting'});
    row?.setAttribute?.('data-dkts-terminal-setting',term.logical);
    units.note.create(row,{variant:'meta',text:term.resource.replace(/^SMU(\d)$/,'SMU $1'),className:'dkts-terminal-slot'});
    const heading=units.layout.create(row,{variant:'identity',className:'dkts-terminal-setting-heading'});
    renderTerminalBadge(heading,term.logical);
    const mode=term.rangeMode==='minimum'?'limited-auto':term.rangeMode;
    const available=currentRanges(term,terminalPeaks(p,term));
    const options=[{value:'auto',label:t('Auto')}];
    for(const [value,label] of [['fixed','Fixed'],['limited-auto','Limited Auto']])
     if(available?.length||mode===value)options.push({value,label:t(label)});
    fsproField(row,{kind:'select',label:t('Range Mode'),value:mode,options,
     onChange:event=>{
      const rangeMode=event.target.value;
      if(rangeMode==='auto'){change(term.logical,'rangeMode',rangeMode);return;}
      if(!available?.length)return;
      const rangeValue=available.includes(Number(term.rangeValue))?term.rangeValue:
       String(available.includes(1e-6)?1e-6:available[0]);
      commitTransaction(()=>model.edit(state(),term.logical,{rangeMode,rangeValue}));
     }});
    const range=rangeChoices(available,mode==='auto'?'auto':term.rangeValue,{auto:mode==='auto'});
    fsproField(row,{kind:'select',label:t('Current Range (A)'),
     value:mode==='auto'?'auto':term.rangeValue,options:range.choices,
     dataset:{dkdsTooltip:range.help},
     attributes:range.invalid?{'aria-invalid':'true'}:{},
     disabled:mode==='auto'||!available?.length,
     onChange:event=>change(term.logical,'rangeValue',event.target.value)});
    fsproField(row,{kind:'select',label:t('Compliance Mode'),value:term.complianceMode||'follow-range',
     options:[{value:'follow-range',label:t('Follow range')},{value:'custom',label:t('Custom')}],
     onChange:event=>change(term.logical,'complianceMode',event.target.value)});
    numericField(row,term.logical,'compliance',t('Compliance (A)'),term.compliance,
     (term.complianceMode||'follow-range')!=='custom');
   }
  }
  function renderFixedBias(host,p){
   const fixed=p.terminals.filter(term=>isSmu(term)&&
    (term.role==='CONDITION'||(!p.sweep.pEnabled&&term.role==='P')));
   const panel=units.panel.create(host,{variant:'headed',title:t('Fixed Bias'),
    meta:'',sizing:'content',className:'dkts-fixed-bias-panel'});
   if(!fixed.length){units.note.create(panel.body,{variant:'meta',text:t('没有需要设置固定偏置的已分配 SMU。')});return;}
   const grid=units.layout.create(panel.body,{variant:'identity',className:'dkts-fspro-fixed-bias'});
   for(const term of fixed){
    const unit=term.sourceMode==='current'?' (A)':' (V)';
    const label=t(logicalNames[term.logical])+' · '+term.resource+unit;
    const column=units.layout.create(grid,{variant:'identity',className:'dkts-fixed-bias-entry'});
    renderTerminalCaption(column,term,unit);
    validatedField(column,false,term.bias,term.logical+'.bias',
     value=>model.edit(state(),term.logical,{bias:value}),{ariaLabel:label});
   }
  }
  function renderPageInfo(host,p,s){
   const panel=units.panel.create(host,{variant:'headed',title:t('Page Information'),
    meta:'',sizing:'content',className:'dkts-page-info'});
   const grid=units.layout.create(panel.body,{variant:'identity',className:'dkts-fspro-info-grid'});
   fsproField(grid,{kind:'input',label:t('Page Name'),value:p.name,
    onBlur:event=>{if(event.target.value!==p.name)commitTransaction(
     ()=>model.editPage(state(),{name:event.target.value}));}});
   fsproField(grid,{kind:'select',label:t('Test Type'),value:p.kind,
    options:newTestKinds.filter(kind=>kind.id!=='dc').map(kind=>({value:kind.id,label:t(kind.label)})),
    onChange:event=>commitTransaction(()=>model.editPage(state(),{kind:event.target.value,name:p.name}))});
   scalarField(grid,t('循环次数'),p.sweep.loops,value=>changeSweep('loops',value));
   const device=s.devices.find(row=>row.id===s.activeDeviceId);
   fsproField(grid,{kind:'input',label:t('Device Name'),value:device?.name||'',
    onBlur:event=>{if(event.target.value!==(device?.name||''))commitTransaction(
     ()=>model.editDevice(state(),{name:event.target.value}));}});
   fsproField(grid,{kind:'textarea',label:t('Notes'),value:p.note||'',
    className:'dkts-page-note',onBlur:event=>{if(event.target.value!==(p.note||''))commitTransaction(
     ()=>model.editPage(state(),{note:event.target.value}));}});
  }
  function renderTargetPanel(host,p){
   const panel=units.panel.create(host,{variant:'headed',title:t('Measurement Target'),
    meta:'',sizing:'content',className:'dkts-target-panel',actions:[{id:'add-target',label:t('＋ Target'),
     variant:'quiet',onInvoke:()=>commitTransaction(()=>model.addTarget(state()))}]});
   const head=units.layout.create(panel.body,{variant:'identity',className:'dkts-fspro-target-head'});
   head?.setAttribute?.('aria-hidden','true');
   for(const label of ['Name','Channel','Parameter','Measurement Range',''])
    units.note.create(head,{variant:'meta',text:t(label)});
   const assigned=model.visible(p);
   for(const [index,target] of p.targets.entries()){
    const row=units.layout.create(panel.body,{variant:'identity',className:'dkts-fspro-target-row'});
    validatedField(row,t('Name'),target.name,target.id+'.name',
     value=>model.editTarget(state(),index,{name:value}),{text:true,ariaLabel:tr('目标 ','Target ')+(index+1)+' · '+t('Name')});
    const channelOptions=assigned.map(term=>({value:term.logical,label:t(logicalNames[term.logical])}));
    terminalChoice(row,{kind:'select',label:t('Channel'),value:target.logical,
     options:channelOptions,disabled:channelOptions.length===0,
     onChange:event=>commitTransaction(()=>model.editTarget(state(),index,{logical:event.target.value}))});
    fsproField(row,{kind:'select',label:t('Parameter'),value:target.quantity,
     options:[{value:'Current',label:t('Current')},{value:'Voltage',label:t('Voltage')}],
     onChange:event=>commitTransaction(()=>model.editTarget(state(),index,{quantity:event.target.value}))});
    const targetRange=rangeChoices([],target.range);
    const targetHelp=tr('当前 KXCI 执行器沿用端子和扫描段量程。','The current KXCI executor uses terminal and sweep segment ranges.');
    fsproField(row,{kind:'select',label:t('Measurement Range'),value:target.range,
     options:targetRange.choices,disabled:!targetRange.invalid,
     dataset:{dkdsTooltip:targetHelp},
     attributes:targetRange.invalid?{'aria-invalid':'true'}:{},
     onChange:event=>commitTransaction(()=>model.editTarget(state(),index,{range:event.target.value}))});
    units.action.create(row,{id:'remove-target-'+index,label:'×',title:t('删除测量目标'),
     variant:'quiet',enabled:p.targets.length>1,
     onInvoke:()=>commitTransaction(()=>{
      fieldIssues.get(p.id)?.delete(target.id+'.name');
      return model.removeTarget(state(),index);
     })});
   }
  }
  function renderStrategyPanel(host,p){
   const panel=units.panel.create(host,{variant:'headed',title:t('Measurement Strategy'),
    meta:'',sizing:'content',className:'dkts-strategy-panel'});
   const grid=units.layout.create(panel.body,{variant:'form-grid-4',className:'dkts-strategy-grid'});
   fsproField(grid,{kind:'select',label:t('扫描模式'),value:p.sweep.mode,
    options:[{value:'linear',label:t('Linear')},{value:'bidirectional',label:t('Forward / Reverse')},
     {value:'hysteresis',label:t('Hysteresis')}],
    onChange:event=>changeSweep('mode',event.target.value)});
   fsproField(grid,{kind:'select',label:t('测试速度'),value:p.sweep.speed,
    options:speedOptions(),onChange:event=>changeSweep('speed',event.target.value)});
   for(const [key,label] of [['pointDelay','点间延迟 (ms)'],['loops','扫描循环']])
    validatedField(grid,t(label),p.sweep[key],key,value=>model.editSweep(state(),{[key]:value}));
  }
  function renderLimitsPanel(host,p){
   const panel=units.panel.create(host,{variant:'headed',title:t('Limits'),
    meta:'',sizing:'content',className:'dkts-limits-panel'});
   const grid=units.layout.create(panel.body,{variant:'form-grid-2',className:'dkts-limits-grid'});
   const voltageHelp=tr('由 4200A 实装模块能力数据库和安全策略核验。',
    'Checked against the installed 4200A module capabilities and safety policy.');
   const outputHelp=tr('具体电压、电流、功率及时序限制由实际安装模块核验。网页预览只支持离线规划。',
    'Installed modules determine voltage, current, power and timing limits. The browser preview supports offline planning.');
   fsproField(grid,{kind:'input',label:t('电压软件输入预检上界 (V)'),value:'',readOnly:true,
    dataset:{dkdsTooltip:voltageHelp},attributes:{'aria-description':voltageHelp}});
   const connection=measurementRuntime.status().connection;
   const outputState=connection.phase==='connected'?tr('已连接','Connected'):tr('未连接','Disconnected');
   fsproField(grid,{kind:'input',label:t('仪器输出'),value:outputState,readOnly:true,
    dataset:{dkdsTooltip:outputHelp},attributes:{'aria-description':outputHelp}});
  }
  function renderVariablesPanel(host,p,sizing='content'){
   const panel=units.panel.create(host,{variant:'headed',title:t('Page Var'),meta:'',sizing,
    className:'dkts-variables-panel',actions:[{id:'add-var',label:'＋',title:t('新增页面变量'),variant:'quiet',
     onInvoke:()=>commitTransaction(()=>model.addVariable(state()))}]});
   if(!p.variables.length){units.emptyState.create(panel.body,{message:t('尚未定义页面变量。')});return;}
   for(const [index,variable] of p.variables.entries()){
    const row=units.layout.create(panel.body,{variant:'form-grid-4',className:'dkts-page-var-row'});
    for(const [key,label] of [['name','Name'],['value','Value'],['unit','Unit']])
     validatedField(row,t(label),variable[key],'variable.'+index+'.'+key,
      value=>model.editVariable(state(),index,{[key]:value}),
      {text:key!=='value',ariaLabel:tr('变量 ','Variable ')+(index+1)+' · '+t(label)});
    units.action.create(row,{id:'remove-var-'+index,label:'×',title:t('删除变量'),variant:'quiet',
     onInvoke:()=>commitTransaction(()=>{
      const next=model.removeVariable(state(),index),issues=fieldIssues.get(p.id);
      for(const [path,issue] of [...(issues||[])]){
       const [group,row,key]=path.split('.');
       if(group!=='variable'||Number(row)<index)continue;
       issues.delete(path);
       if(Number(row)>index){
        const moved='variable.'+(Number(row)-1)+'.'+key;
        issues.set(moved,{...issue,path:moved,label:tr('变量 ','Variable ')+Number(row)+' · '+t(
         {name:'Name',value:'Value',unit:'Unit'}[key])});
       }
      }
      return next;
     })});
   }
  }
  function renderAssociateSpecPanel(host,p,s){
   const available=s.specs.filter(spec=>spec.deviceId===s.activeDeviceId);
   const panel=units.panel.create(host,{variant:'headed',title:t('Associate Spec'),meta:'',sizing:'content',
    className:'dkts-spec-panel',actions:[{id:'add-spec-inline',label:t('＋ Spec'),title:t('新建并关联规格'),
     variant:'quiet',onInvoke:()=>commitTransaction(()=>model.addSpec(state()))}]});
   const label=tr('关联器件规格','Associate device specification');
   fsproField(panel.body,{kind:'select',label:false,value:p.associateSpecId||'',
    options:[{value:'',label:t('未关联')},...available.map(spec=>({value:spec.id,label:spec.name}))],
    attributes:{'aria-label':label},controlDataset:{dktsAssociateSpec:'true'},disabled:!available.length,
    dataset:available.length?{}:{dkdsTooltip:tr('可使用标题栏的＋规格新建。','Use ＋ Spec to add a device specification.')},

    onChange:event=>commitTransaction(()=>model.associateSpec(state(),event.target.value||null))});
  }
  function scopedSource(index){
   const rows=frameSources(index);
   return rows.length===1?rows[0]:null;
  }
  function targetPlotKey(page,kind){try{return JSON.stringify(model.targetForAxis(model.dcTargetColumns(page),kind));}catch{return 'null';}}
  // R-20261201-015: axis titles carry one SI prefix ("电流 (fA)") so ticks are
  // plain numbers; the view gets 5 % margin around the data; two-finger pinch
  // zooms (Core only offers box/wheel zoom). Display only — data untouched.
  const SI_PREFIXES=[[1e9,'G'],[1e6,'M'],[1e3,'k'],[1,''],[1e-3,'m'],[1e-6,'µ'],[1e-9,'n'],[1e-12,'p'],[1e-15,'f'],[1e-18,'a']];
  function siScale(values){
   const max=Math.max(0,...values.filter(Number.isFinite).map(Math.abs));
   if(!max)return [1,''];
   return SI_PREFIXES.find(([k])=>max>=k*0.9995)||SI_PREFIXES.at(-1);
  }
  function prefixedTitle(title,prefix){
   return String(title).replace(/\((A|V|s|Ω)\)$/,(all,unit)=>'('+prefix+unit+')');
  }
  function scaledTickFormat(state,axis){
   return (value,index,nodes)=>{const v=Number(value);if(!Number.isFinite(v))return String(value);
    // Dense axes label every other tick, anchored at zero.
    if(Array.isArray(nodes)&&nodes.length>7&&Number.isInteger(index)){const zero=nodes.findIndex(node=>Number(node?.__data__)===0),anchor=zero>=0?zero:0;if(Math.abs(index-anchor)%2===1)return '';}
    if(v===0)return '0';
    return String(Number((v/state[axis]).toPrecision(4)));};
  }
  function paddedDomain(values,share=0.05){
   const v=values.filter(Number.isFinite);if(!v.length)return null;
   let lo=Math.min(...v),hi=Math.max(...v);const span=hi-lo||Math.abs(hi)||1;
   return [lo-span*share,hi+span*share];
  }
  function attachPinchZoom(host,instance){
   if(!host?.addEventListener||!instance?.zoomBy)return;
   host.style.touchAction='pan-x pan-y';
   let last=0;
   const distance=touches=>Math.hypot(touches[0].clientX-touches[1].clientX,touches[0].clientY-touches[1].clientY);
   host.addEventListener('touchstart',event=>{if(event.touches.length===2){last=distance(event.touches);event.preventDefault();}},{passive:false});
   host.addEventListener('touchmove',event=>{
    if(event.touches.length!==2||!last)return;
    event.preventDefault();
    const now=distance(event.touches);if(!now)return;
    const factor=last/now;
    if(Math.abs(factor-1)>0.02){instance.zoomBy(factor,{reason:'dkts-pinch'});last=now;}
   },{passive:false});
   host.addEventListener('touchend',event=>{if(event.touches.length<2)last=0;});
  }
  function createFramePlot(index){
   const host=framePlotHosts[index];if(!host)return null;
   plots[index]?.dispose?.();
   const kind=frameKinds[index]||'iv';
   let target=null;if(isTargetPlot(kind)){try{target=model.targetForAxis(model.dcTargetColumns(active()),kind);}catch{}}
   const xy=model.parseXyKind(kind);
   const title=xy?xyTitle(xy.x):isTargetPlot(kind)?(target?target.x.signal+(target.x.unit?' ('+target.x.unit+')':''):'X'):['it','vt','rt'].includes(kind)?tr('时间 (s)','Time (s)'):kind==='transfer'?tr('栅极电压 (V)','Gate voltage (V)'):tr('漏极电压 (V)','Drain voltage (V)');
   // Core keeps no view state of its own: getView/setView make zoom, pinch
   // and the toolbar +/−/home work; the default view is the padded data range.
   const scale={x:1,y:1};let instance=null,padded={},userView=null;
   const baseTitles={};
   const curvesWithAxes=()=>{
    const list=frameCurves(index)||[];
    const xs=list.flatMap(curve=>(curve.points||[]).map(p=>p.x)),ys=list.flatMap(curve=>(curve.points||[]).map(p=>p.y));
    const [sx,px]=siScale(xs),[sy,py]=xyUnits.length>1?[1,'']:siScale(ys);scale.x=sx;scale.y=sy;
    if(instance?.spec){instance.spec.xTitle=prefixedTitle(baseTitles.x,px);instance.spec.yTitle=prefixedTitle(baseTitles.y,py);}
    // Same gap in pixels on both axes: a wide, low plot needs a larger Y share.
    const ratio=host.clientWidth&&host.clientHeight?(host.clientWidth-80)/Math.max(40,host.clientHeight-80):1;
    const xd=paddedDomain(xs),yd=paddedDomain(ys,0.05*Math.min(3,Math.max(1.4,ratio)));padded=xd&&yd?{xDomain:xd,yDomain:yd}:{};
    return list;
   };
   const xyUnits=xy?[...new Set(xy.y.map(key=>model.XY_SIGNALS[key][1]))]:[];
   const yTitleText=xy?xy.y.map(xyName).join(', ')+(xyUnits.length===1?' ('+xyUnits[0]+')':''):isTargetPlot(kind)?(target?target.y.signal+(target.y.unit?' ('+target.y.unit+')':''):'Y'):kind==='vt'?tr('电压 (V)','Voltage (V)'):kind==='rt'?tr('电阻 (Ω)','Resistance (Ω)'):tr('电流 (A)','Current (A)');
   baseTitles.x=title;baseTitles.y=yTitleText;
   instance=units.scientificPlot.create(host,{variant:'curve',minHeight:120,margin:{left:62,bottom:46},
    legend:{placement:'top',maxRows:1},
    source:'dkts-native-frame-'+(index+1),xTickFormat:scaledTickFormat(scale,'x'),yTickFormat:scaledTickFormat(scale,'y'),
    xTitle:title,yTitle:yTitleText,
    emptyText:()=>index===0&&measurementRuntime.status().activeProjectRun&&measurementRuntime.status().run.running?tr('等待本轮数据','Waiting for this run'):tr('暂无可显示的数据','No data to display'),
    getCurves:curvesWithAxes,getMarkers:()=>frameMarkers(index),
    getView:()=>({...padded,...Object.fromEntries(Object.entries(userView||{}).filter(([,value])=>Array.isArray(value)))}),
    setView:next=>{const merged={...(userView||{}),...(next||{})};userView=Object.values(merged).some(Array.isArray)?merged:null;
     (instance?.requestRender||instance?.render)?.call(instance,'dkts-view');}
    });
   attachPinchZoom(host,instance);
   plots[index]=instance;
   targetPlotKeys[index]=isTargetPlot(kind)?JSON.stringify(target):null;
   return instance;
  }
  // DKDS ScientificPlot colours the legend from the categorical series palette
  // but strokes uncoloured curves with its continuous colour scale, so every
  // series drew in one colour that matched no legend entry (bench 2026-12-01).
  // Give each curve an explicit palette colour; legend and line both use it.
  const SERIES_FALLBACK=['#3366cc','#dc3912','#109618','#ff9900','#0099c6','#990099','#66aa00','#dd4477','#22aa99','#994499','#316395','#b82e2e'];
  function curveLegend(curve){
   const condition=curve.seriesGroup?.split(' / ').flatMap(part=>{
    const [name,value]=part.split('=');
    if(name==='pPoint')return curve.seriesGroup.includes('pVoltageV=')?[]:['P'+value];
    if(name==='pVoltageV')return ['P = '+value+' V'];
    if(name==='cycle'&&value!=='1')return [tr('循环 ','Cycle ')+value];
    if(['pRepeat','xRepeat','xSegment'].includes(name)&&value!=='1')return [name+' '+value];
    return [];
   })||[];
   return [curve.seriesRun,curve.seriesSignal,curve.seriesResource,curve.seriesCycle?tr('循环 ','Cycle ')+curve.seriesCycle:null,...condition].filter(Boolean).join(' · ');
  }
  function withSeriesColors(list){
   const themed=globalThis.DKDSTheme?.scientific?.()?.seriesPalette;
   const palette=Array.isArray(themed)&&themed.length>=2?themed:SERIES_FALLBACK;
   return list.map((curve,i)=>({...curve,label:curveLegend(curve)||tr('曲线 ','Series ')+(i+1),color:curve?.color||palette[i%palette.length]}));
  }
  function frameCurves(index){return withSeriesColors(frameCurvesRaw(index));}
  // Point-and-line plots: Core curves draw lines only, so data points are
  // locked, series-coloured markers while a frame holds at most 600 points.
  // Frame 「复制数据」/「导出 CSV」 (Core plot view): the curves are DKTS data, so
  // supply them as long-format rows (series, X, Y) of the points in the frame,
  // and report the copy outcome in the status bar.
  function frameCsv(index){
   const cell=value=>{const text=String(value??'');return /[",\n]/.test(text)?'"'+text.replaceAll('"','""')+'"':text;};
   const rows=frameCurvesRaw(index).flatMap(curve=>(curve.points||[]).filter(point=>Number.isFinite(point?.x)&&Number.isFinite(point?.y))
    .map(point=>[curve.label,point.x,point.y].map(cell).join(',')));
   return rows.length?[[tr('曲线','Series'),'X','Y'].join(','),...rows].join('\n'):'';
  }
  async function copyFrameText(text){
   const write=ctx.io?.clipboard?.writeText||window.DKDSIO?.clipboard?.writeText;
   try{
    if(typeof write!=='function')throw Error(tr('当前环境不支持复制。','Copy is not supported here.'));
    await write(text);
    ctx.status.set(tr('已复制 ','Copied ')+Math.max(0,String(text).trim().split('\n').length-1)+tr(' 行数据到剪贴板。',' data rows to the clipboard.'));
   }catch(error){ctx.status.set(tr('复制失败：','Copy failed: ')+String(error?.message||error));throw error;}
  }
  function frameMarkers(index){
   const list=frameCurves(index),total=list.reduce((n,curve)=>n+(curve.points?.length||0),0);
   if(!total||total>600)return [];
   return list.flatMap(curve=>(curve.points||[]).filter(point=>Number.isFinite(point?.x)&&Number.isFinite(point?.y))
    .map((point,i)=>({id:curve.id+'#'+i,curveId:curve.id,x:point.x,y:point.y,color:curve.color,locked:true,shape:'circle'})));
  }
  function frameCurvesRaw(index){
   const kind=frameKinds[index]||'iv',xy=model.parseXyKind(kind);
   if(kind==='raw')return [];
   const refs=frameSources(index);
   const list=refs.length?curves(kind,refs).slice():[];
   if(!followsRun(index))return list;
   const {run,activeProjectRun}=measurementRuntime.status(),s=state();
   let target=null;if(isTargetPlot(kind)){try{target=model.targetForAxis(model.dcTargetColumns(active()),kind);}catch{return list;}}
   const scopeMatches=runInScope(s);
   if(activeProjectRun&&run.running&&scopeMatches&&foregroundRun?.id===measurementRuntime.status().runId&&run.liveRows?.length&&!target?.needsVector){
    const groups=new Map(),signals=xy?xy.y.map(key=>({signal:xyName(key),key})):model.timePlotSignals(run.timeSignals,kind)||[null];
    for(const r of run.liveRows){
     if(r.source==='4200A-KXCI-PMU'&&kind==='transfer')continue;
     const loop=r.routineCycle||run.currentStage?.routineCycle;
     const segment=[loop,r.cycle,r.pPoint||1,r.pRepeat||1,r.xRepeat||1,...(r.pulseResource?[r.xSegment||1]:[])].join(':');
     for(const signal of signals){
      const key=[signal?.signal,r.pulseResource,segment].filter(Boolean).join(' · ');
      const x=xy?r[xy.x]:['it','vt','rt'].includes(kind)?r.timeS:kind==='transfer'?r.gateVoltageV:r.pulseVoltageV??r.drainVoltageV;
      const y=kind==='rt'?r.retentionResistanceOhm:signal?r[signal.key]:kind==='vt'?(r.pulseVoltageV??r.drainVoltageV):(r.pulseCurrentA??r.drainCurrentA);
      const point=isTargetPlot(kind)?model.evaluateTargetPoint(target,r):{x,y};
      if(!point||!Number.isFinite(point.x)||!Number.isFinite(point.y))continue;
      if(!groups.has(key))groups.set(key,{points:[],seriesSignal:signal?.signal,seriesResource:r.pulseResource,seriesCycle:loop,seriesGroup:[r.pPoint?'pPoint='+r.pPoint:'',Number.isFinite(r.pVoltageV)?'pVoltageV='+r.pVoltageV:'',r.cycle?'cycle='+r.cycle:''].filter(Boolean).join(' / ')});
      groups.get(key).points.push(point);
     }
    }
    for(const [key,series] of groups)list.push({id:'dkts-live-'+run.runId+'-'+key,label:key,...series});
   }
   return list;
  }
  // R-20261202-008 (4200A style): any recorded column as X, any others as Y.
  let axisPicker=null;
  function openAxisPicker(index,anchor){
   axisPicker?.close?.();
   const current=model.parseXyKind(frameKinds[index]);
   const present=new Set();
   for(const ref of sources())for(const col of ctx.data.artifacts.columnMetadata(ref.artifactId)||[])
    if(model.XY_SIGNALS[col.key||col.id]&&Number(col.length))present.add(col.key||col.id);
   const keys=Object.keys(model.XY_SIGNALS).filter(key=>!present.size||present.has(key)||key===current?.x||current?.y.includes(key));
   if(keys.length<2){ctx.status.set(tr('当前范围没有可选的数据列。','No plottable columns in this view.'));return;}
   const legacy={transfer:['gateVoltageV','drainCurrentA'],it:['timeS','drainCurrentA'],vt:['timeS','drainVoltageV'],rt:['timeS','retentionResistanceOhm']}[frameKinds[index]]||['drainVoltageV','drainCurrentA'];
   let x=current?.x||(keys.includes(legacy[0])?legacy[0]:keys[0]);
   const ys=new Set(current?.y||(keys.includes(legacy[1])?[legacy[1]]:[]));
   const pop=units.popover.create(null,{variant:'picker',title:tr('图窗 ','Plot ')+(index+1)+' · X / Y',className:'dkts-axis-picker',
    role:'dialog',ariaLabel:tr('选择 X / Y 数据','Choose X / Y data'),anchor,placement:'bottom-end',offset:4,dismissOnOutside:true,
    onClose:()=>{if(axisPicker===pop)axisPicker=null;}});
   axisPicker=pop;
   const grid=units.layout.create(pop.body,{variant:'identity',className:'dkts-axis-grid'});
   const column=(title,multiple)=>{
    const box=units.layout.create(grid,{variant:'identity',className:'dkts-axis-column'});
    units.note.create(box,{variant:'meta',className:'dkts-axis-title',text:title});
    return keys.map(key=>{
     const button=units.action.create(box,{id:'axis-'+(multiple?'y-':'x-')+index+'-'+key,label:xyTitle(key),variant:'quiet',direct:true,onInvoke:()=>{
      if(!multiple){x=key;ys.delete(key);}
      else if(ys.has(key))ys.delete(key);
      else if(key!==x&&ys.size<8)ys.add(key);
      sync();
     }}).element;
     return [key,button];
    });
   };
   const xs=column('X',false),yList=column(tr('Y（可多选）','Y (multiple)'),true);
   const actions=units.layout.create(pop.body,{variant:'identity',className:'dkts-axis-actions'});
   const apply=units.action.create(actions,{id:'axis-apply-'+index,label:t('应用'),variant:'primary',direct:true,onInvoke:()=>{
    if(!ys.size)return;
    pop.close();saveGraphSetting(index,'kind','xy|'+x+'|'+[...ys].join(','));
   }}).element;
   function sync(){
    for(const [key,button] of xs)button?.setAttribute?.('aria-pressed',String(key===x));
    for(const [key,button] of yList){button?.setAttribute?.('aria-pressed',String(ys.has(key)));if(button)button.disabled=key===x;}
    if(apply)apply.disabled=!ys.size;
   }
   sync();pop.reposition?.();
  }
  // After a reload the check boxes follow what plot window 1 still shows.
  const historyChoice=scope=>historyChoices.get(scope)||new Set(selectedIds(0));
  function chooseHistory(ids){
   const scope=scopeId(state())||'project',list=[...new Set(ids)].slice(0,100);
   historyChoices.set(scope,new Set(list));
   saveGraphSetting(0,'source',list.join('\n'));
  }
  // R-20261202-010: each history column is a button with its filter and sort order.
  const HISTORY_DAY=86400000;
  const historyFilter=scope=>historyFilters.get(scope)||{name:'',days:0,state:'',minRows:0,sort:''};
  const historyStamp=entry=>Date.parse(entry.run?.timestamp||entry.meta?.createdAt||'')||0;
  const historyRows=run=>run.entries.reduce((sum,entry)=>sum+(Number(entry.meta?.rowCount)||0),0);
  function filterHistory(groups,filter,now=Date.now()){
   const today=new Date(now);today.setHours(0,0,0,0);
   const from=filter.days?today.getTime()-(filter.days-1)*HISTORY_DAY:0;
   const order={old:(a,b)=>historyStamp(a.entries[0])-historyStamp(b.entries[0]),more:(a,b)=>historyRows(b)-historyRows(a),
    less:(a,b)=>historyRows(a)-historyRows(b),name:(a,b)=>a.name.localeCompare(b.name,language,{numeric:true}),
    nameDown:(a,b)=>b.name.localeCompare(a.name,language,{numeric:true})}[filter.sort];
   return groups.filter(group=>!filter.name||group.name===filter.name).map(group=>{
    const runs=group.runs.filter(run=>(!from||run.entries.some(entry=>historyStamp(entry)>=from))&&
     (!filter.state||run.entries.at(-1).run?.runState===filter.state)&&historyRows(run)>=filter.minRows);
    if(order)runs.sort(order);
    return {...group,runs,count:runs.reduce((sum,run)=>sum+run.entries.length,0)};
   }).filter(group=>group.runs.length);
  }
  function renderHistoryColumns(host,scope,groups){
   const filter=historyFilter(scope);
   const set=patch=>{historyFilters.set(scope,{...filter,...patch});renderHistory(state());};
   const item=(id,label,on,patch)=>({id:'history-'+id,label:(on?'✓ ':'　')+label,onInvoke:()=>set(patch)});
   const sorts=list=>list.map(([key,zh,en])=>item('sort-'+(key||'new'),tr(zh,en),filter.sort===key,{sort:key}));
   const names=[...new Set(groups.map(group=>group.name))];
   const dayText={0:tr('全部时间','Any time'),1:tr('今天','Today'),7:tr('最近 7 天','Last 7 days'),30:tr('最近 30 天','Last 30 days')};
   const stateText={'':tr('全部状态','Any status'),completed:tr('完成','Completed'),stopped:tr('已停止','Stopped'),failed:tr('失败','Failed')};
   const rowText=value=>value?'≥ '+value+tr(' 行',' rows'):tr('全部行数','Any size');
   const column=(id,label,active,items)=>{
    const button=units.action.create(host,{id:'dkts-history-column-'+id,label,title:tr('筛选与排序','Filter and sort'),variant:'quiet',menu:true,items}).element;
    button?.classList?.add('dkts-history-column');
    if(active)button?.setAttribute?.('data-dkts-filtered','true');
   };
   column('name',filter.name||tr('测试／数据源','Test / data source'),filter.name||/^name/.test(filter.sort),()=>[
    item('name-all',tr('全部测试','All tests'),!filter.name,{name:''}),...names.map((name,i)=>item('name-'+i,name,filter.name===name,{name})),
    ...sorts([['name','名称 A → Z','Name A → Z'],['nameDown','名称 Z → A','Name Z → A']])]);
   column('time',filter.days?dayText[filter.days]:tr('采集时间','Acquired'),filter.days||filter.sort==='old',()=>[
    ...[0,1,7,30].map(days=>item('days-'+days,dayText[days],filter.days===days,{days})),
    ...sorts([['','由新到旧','Newest first'],['old','由旧到新','Oldest first']])]);
   column('state',filter.state?stateText[filter.state]:tr('状态','Status'),filter.state,()=>
    Object.keys(stateText).map(value=>item('state-'+(value||'all'),stateText[value],filter.state===value,{state:value})));
   column('rows',filter.minRows?rowText(filter.minRows):tr('行数','Rows'),filter.minRows||['more','less'].includes(filter.sort),()=>[
    ...[0,50,100,1000].map(minRows=>item('rows-'+minRows,rowText(minRows),filter.minRows===minRows,{minRows})),
    ...sorts([['more','由多到少','Most rows first'],['less','由少到多','Fewest rows first']])]);
  }
  // Core's image export expects a chart-runtime plot. These windows are SVG
  // scientific plots with an HTML legend, so draw both into one SVG copy.
  function frameImage(index){
   const host=framePlotHosts[index];
   // Draw now: a window that has just changed data may not have been redrawn yet.
   plots[index]?.render?.('dkts-export');
   const svg=[...(host?.querySelectorAll?.('svg')||[])].sort((a,b)=>b.clientWidth*b.clientHeight-a.clientWidth*a.clientHeight)[0];
   if(!svg||frameKinds[index]==='raw'||!svg.clientWidth||svg.childElementCount<2)throw Error(tr('图窗里没有数据图','This window has no plot'));
   const width=svg.clientWidth,height=svg.clientHeight,top=30,space='http://www.w3.org/2000/svg';
   const copy=svg.cloneNode(true),from=[svg,...svg.querySelectorAll('*')],to=[copy,...copy.querySelectorAll('*')];
   const keep=['fill','fill-opacity','stroke','stroke-width','stroke-opacity','stroke-dasharray','opacity','font-family','font-size','font-weight','text-anchor','dominant-baseline','display','visibility'];
   from.forEach((node,i)=>{const style=getComputedStyle(node);to[i].setAttribute('style',keep.map(key=>key+':'+style.getPropertyValue(key)).join(';'));});
   const root=document.createElementNS(space,'svg');
   const put=(name,values,text='')=>{const node=document.createElementNS(space,name);for(const [key,value] of Object.entries(values))node.setAttribute(key,value);node.textContent=text;root.appendChild(node);};
   for(const [key,value] of Object.entries({xmlns:space,width,height:height+top,viewBox:'0 0 '+width+' '+(height+top)}))root.setAttribute(key,value);
   const entries=[...host.querySelectorAll('.dkds-plot-legend-item')].map(item=>{
    const swatch=item.querySelector('.dkds-plot-legend-swatch');
    const label=item.textContent.trim();
    return {label,color:swatch?getComputedStyle(swatch).backgroundColor:'black',size:34+[...label].reduce((sum,char)=>sum+(char.charCodeAt(0)>255?12:7),0)};
   });
   let x=Math.max(8,(width-entries.reduce((sum,entry)=>sum+entry.size,0))/2);
   for(const entry of entries){
    put('line',{x1:x,x2:x+16,y1:15,y2:15,stroke:entry.color,'stroke-width':2.5});
    put('text',{x:x+21,y:19,'font-size':12,'font-family':'sans-serif',fill:getComputedStyle(host).color},entry.label);
    x+=entry.size;
   }
   for(const [key,value] of Object.entries({x:0,y:top,width,height}))copy.setAttribute(key,value);
   root.appendChild(copy);
   return root;
  }
  function exportFrameImage(index,format,stem){
   const node=frameImage(index);
   if(format==='svg')return ctx.io.svg.save(node,stem+'.svg');
   const paper=getComputedStyle(document.body).backgroundColor;
   return ctx.io.svg.savePng(node,stem+'.png',{scale:3,background:/^rgba(0, 0, 0, 0)$/.test(paper)?'white':paper});
  }
  // One CSV with every stored row of the chosen records; values are copied as stored.
  async function exportHistory(ids,withPlot){
   const names=new Map(),runNames=new Map();
   for(const group of historyRuns())for(const run of group.runs)for(const entry of run.entries){
    runNames.set(entry.ref.artifactId,run.name);
    names.set(entry.ref.artifactId,run.name+(run.cycles>1&&entry.run.routineCycle?' · '+tr('循环 ','Cycle ')+entry.run.routineCycle:''));
   }
   const picked=ids.filter(id=>names.has(id)).map(id=>{
    const revision=ctx.data.artifacts.artifactRevision(id),table=ctx.data.artifacts.get(id);
    if(!Number.isInteger(revision)||table?.kind!=='data.table'||!table.columns?.length||!Number.isSafeInteger(table.rowCount)||
     table.columns.some(column=>column.values?.length!==table.rowCount))throw Error(tr('记录不完整：','Incomplete record: ')+names.get(id));
    return {id,revision,table};
   });
   if(!picked.length)throw Error(tr('没有可导出的记录','No records to export'));
   const rowCount=picked.reduce((sum,row)=>sum+row.table.rowCount,0);
   if(rowCount>250000)throw Error(tr('数据超过 250000 行，请分批导出','More than 250000 rows; export in parts'));
   const keys=[...new Set(picked.flatMap(row=>row.table.columns.map(column=>column.key)))];
   const columns=[{key:tr('记录','Record'),values:picked.flatMap(row=>Array(row.table.rowCount).fill(names.get(row.id)))},
    ...keys.map(key=>({key,values:picked.flatMap(row=>[...(row.table.columns.find(column=>column.key===key)?.values||Array(row.table.rowCount).fill(''))])}))];
   const csv=ctx.io.csv.table({columns,rowCount});
   if(picked.some(row=>ctx.data.artifacts.artifactRevision(row.id)!==row.revision))throw Error(tr('导出时数据有变化，请重试','Data changed during export; try again'));
   const name=ctx.io.names.safe(picked.length===1?names.get(picked[0].id):runNames.get(picked[0].id)+' ('+picked.length+')','Measurement').slice(0,96);
   if(await ctx.io.saveCsv(csv,'DKTS_4200A_'+name+'.csv')===false)return;
   if(withPlot&&await exportFrameImage(0,'png','DKTS_4200A_'+name)===false)return;
   ctx.status.set(tr('已导出 ','Exported ')+rowCount+tr(' 行数据',' rows')+(withPlot?tr('和图窗 1 的数据图',' and plot 1'):''));
  }
  function attachHistoryMenu(body,rows){
   body?.addEventListener?.('contextmenu',event=>{
    const row=event.target?.closest?.('.dkds-list-item');
    if(event.defaultPrevented||!row||!rows.contains(row)||!ctx.ui.contextMenus?.open)return;
    event.preventDefault();event.stopPropagation();
    const own=String(row.getAttribute('data-dkts-history-ids')||'').split('\n').filter(Boolean);
    const chosen=[...historyChoice(scopeId(state())||'project')];
    // Like a file list: a row outside the selection becomes the selection.
    const ids=own.every(id=>chosen.includes(id))?chosen:own;
    if(ids===own)chooseHistory(own);
    const run=withPlot=>()=>exportHistory(ids,withPlot).catch(error=>ctx.status.set(tr('导出失败：','Export failed: ')+String(error.message||error)));
    treeMenu?.dispose?.();
    treeMenu=ctx.ui.contextMenus.open({anchor:historyHost,x:event.clientX,y:event.clientY,items:[
     {id:'history-export-data',label:tr('导出数据','Export data'),onInvoke:run(false)},
     {id:'history-export-both',label:tr('导出数据和数据图','Export data and plot'),onInvoke:run(true),enabled:frameKinds[0]!=='raw'}]});
   });
  }
  // Mouse: drag a box. Touch: long press, then drag a box (a plain swipe scrolls).
  function attachHistoryBand(body,rows){
   if(!body?.addEventListener||!rows?.querySelectorAll)return;
   let start=null,armed=false,banding=false,box=null,hits=new Set(),suppressUntil=0;
   const leaves=()=>[...rows.querySelectorAll('[data-dkts-history-id]')];
   const reset=()=>{box?.remove();box=null;start=null;armed=banding=false;hits=new Set();
    for(const item of leaves())item.removeAttribute('data-dkts-history-band');};
   // A finger held still for 380 ms selects; moving earlier scrolls as usual.
   const arm=()=>{
    armed=true;globalThis.navigator?.vibrate?.(15);
    const item=document.elementFromPoint(start.x,start.y)?.closest?.('[data-dkts-history-id]');
    if(item){hits=new Set([item.getAttribute('data-dkts-history-id')]);item.setAttribute('data-dkts-history-band','true');}
   };
   const held=event=>event.timeStamp-start.time>=380;
   body.addEventListener('pointerdown',event=>{
    if(event.button!==0||!rows.contains(event.target))return;
    reset();suppressUntil=0;
    start={x:event.clientX,y:event.clientY,top:body.scrollTop,touch:event.pointerType!=='mouse',id:event.pointerId,time:event.timeStamp};
    if(!start.touch)armed=true;
   });
   body.addEventListener('pointermove',event=>{
    if(!start||event.pointerId!==start.id)return;
    const far=Math.hypot(event.clientX-start.x,event.clientY-start.y)>6;
    if(!armed){if(held(event))arm();else{if(far)reset();return;}}
    if(!banding&&!far)return;
    if(!banding){banding=true;try{body.setPointerCapture(event.pointerId);}catch{}
     box=document.createElement('div');box.className='dkts-history-band';document.body.appendChild(box);}
    const area=body.getBoundingClientRect();
    if(event.clientY>area.bottom-14)body.scrollTop+=10;else if(event.clientY<area.top+14)body.scrollTop-=10;
    const originY=start.y+start.top-body.scrollTop;
    const left=Math.max(area.left,Math.min(start.x,event.clientX)),right=Math.min(area.right,Math.max(start.x,event.clientX));
    const top=Math.min(originY,event.clientY),bottom=Math.max(originY,event.clientY);
    Object.assign(box.style,{left:left+'px',top:Math.max(area.top,top)+'px',width:Math.max(0,right-left)+'px',height:Math.max(0,Math.min(area.bottom,bottom)-Math.max(area.top,top))+'px'});
    hits=new Set();
    for(const item of leaves()){
     const rect=item.getBoundingClientRect(),hit=rect.bottom>=top&&rect.top<=bottom&&rect.right>=left&&rect.left<=right;
     if(hit){hits.add(item.getAttribute('data-dkts-history-id'));item.setAttribute('data-dkts-history-band','true');}
     else item.removeAttribute('data-dkts-history-band');
    }
   });
   body.addEventListener('pointerup',event=>{
    if(!start||event.pointerId!==start.id)return;
    if(start.touch&&!armed&&held(event))arm();
    const picked=[...hits],drag=banding,press=start.touch&&armed&&!banding,additive=event.ctrlKey||event.metaKey||event.shiftKey;
    reset();
    if(!drag&&!press)return;
    suppressUntil=event.timeStamp+400;
    const now=historyChoice(scopeId(state())||'project');
    if(press&&picked.length)chooseHistory(now.has(picked[0])?[...now].filter(id=>id!==picked[0]):[...now,...picked]);
    else if(drag&&picked.length)chooseHistory(additive?[...now,...picked]:picked);
   });
   body.addEventListener('pointercancel',reset);
   body.addEventListener('touchmove',event=>{if(armed&&start?.touch)event.preventDefault();},{passive:false});
   body.addEventListener('contextmenu',event=>{if(!start?.touch)return;if(!armed)arm();event.preventDefault();});
   body.addEventListener('click',event=>{if(event.timeStamp<suppressUntil){event.preventDefault();event.stopPropagation();suppressUntil=0;}},true);
  }
  function renderHistory(s){
   const oldTop=historyHost.querySelector?.('.dkts-history-panel>[data-dkds-unit-panel-body=true]')?.scrollTop||0;
   document.querySelector?.('.dkts-history-band')?.remove?.();
   historyHost.replaceChildren();
   const scope=scopeId(s)||'project';
   const everyGroup=historyRuns(sources(s)),everything=everyGroup.flatMap(group=>group.runs.flatMap(run=>run.entries));
   const groups=filterHistory(everyGroup,historyFilter(scope)),all=groups.flatMap(group=>group.runs.flatMap(run=>run.entries));
   const known=new Set(everything.map(entry=>entry.ref.artifactId));
   const selected=new Set([...historyChoice(scope)].filter(id=>known.has(id)));
   historyChoices.set(scope,selected);
   const panel=units.panel.create(historyHost,{variant:'headed',title:tr('历史数据','History'),
    meta:(all.length<everything.length?all.length+' / ':'')+everything.length+tr(' 条记录',' records')+(selected.size?' · '+tr('已选 ','selected ')+selected.size:''),sizing:'fill',actionHost:true,className:'dkts-history-panel'});
   const actions=units.layout.create(panel.header.actionHost||panel.header.actions,
    {variant:'identity',className:'dkts-history-actions'});
   if(selected.size)units.action.create(actions,{id:'dkts-history-clear',label:tr('取消选择','Clear selection'),variant:'quiet',direct:true,
    onInvoke:()=>chooseHistory([])});
   if(!ctx.workspace.isAuxiliary?.())units.action.create(actions,{id:'dkts-history-data-center',
    label:tr('数据中心','Data Center'),variant:'quiet',direct:true,
    // Switch to the Data Center activity. Opening its page from this activity
    // left a blank, zero-size workspace on Android (bench 2026-12-01).
    // On Android the window-mode activity only opens embedded (the same call
    // the mobile host and MCP ui.activity.activate use).
    onInvoke:()=>void (async()=>{
     let opened=false;
     const embedded=()=>window.DKDSPlugins?.activities?.activateEmbedded?.('data-center',{invoke:true});
     // Android: go embedded first so the window attempt does not leave a failure status.
     if(window.ReactNativeWebView)try{opened=await embedded()===true;}catch{}
     if(!opened)try{opened=await ctx.ui.activities?.activate?.('data-center')===true;}catch{}
     if(!opened&&!window.ReactNativeWebView)try{opened=await embedded()===true;}catch{}
     if(!opened)ctx.workspace.openPage('builtin-data-center-data-center-page');
    })()});
   units.action.create(actions,{id:'dkts-history-plot',label:tr('显示到图窗','Show in plot'),
    variant:'quiet',menu:true,enabled:selected.size>0,items:()=>frameKinds.slice(0,Number(frameLayout))
     .map((kind,index)=>({id:'history-frame-'+index,label:tr('图窗 ','Plot ')+(index+1)+' · '+plotLabel(kind),
      onInvoke:()=>{
       saveGraphSetting(index,'source',[...selected].join('\n'));
       ctx.status.set(tr('已将历史数据放入图窗 ','History shown in plot ')+(index+1));
      }}))});
   const columns=units.layout.create(panel.body,{variant:'identity',className:'dkts-history-columns'});
   renderHistoryColumns(columns,scope,everyGroup);
   if(!all.length){
    units.note.create(panel.body,{variant:'meta',className:'dkts-history-empty',text:everything.length?tr('没有符合筛选条件的记录','No records match the filters'):tr('当前范围暂无历史数据','No history in this view')});
    return;
   }
   const rows=units.layout.create(panel.body,{variant:'stack-compact',className:'dkts-history-records'});
   const statusText=run=>({completed:tr('完成','Completed'),stopped:tr('已停止','Stopped'),failed:tr('失败','Failed')}[run?.runState]||'—');
   const timeText=(run,meta)=>{const stamp=run?.timestamp||meta?.createdAt;return stamp&&!Number.isNaN(Date.parse(stamp))?new Date(stamp).toLocaleString(language):'—';};
   const order=all.map(entry=>entry.ref.artifactId);
   // Row click shows the row; the check box (or Ctrl / Shift) builds a selection.
   const addItem=(target,title,ids,values,{child=false,last=false,head=false}={})=>{
    const chosen=ids.filter(id=>selected.has(id)).length,mark=chosen===ids.length?'true':chosen?'mixed':'false';
    const item=target.item({leading:ICON_SPACER,leadingClassName:'dkts-history-check',title,selected:mark==='true',
     attributes:{'aria-pressed':mark,'data-dkts-history-ids':ids.join('\n'),'data-dkts-history-id':head?undefined:ids[0],
      'data-dkts-history-child':child?'true':undefined,'data-dkts-history-last':last?'true':undefined,'data-dkts-history-run':head?'true':undefined},
     onInvoke:info=>{
      const event=info?.event,toggle=event?.ctrlKey||event?.metaKey||event?.target?.closest?.('.dkts-history-check');
      let next=ids;
      if(toggle)next=mark==='true'?[...selected].filter(id=>!ids.includes(id)):[...selected,...ids];
      else if(event?.shiftKey&&selected.size){
       const marks=[...selected,...ids].map(id=>order.indexOf(id));
       next=order.slice(Math.min(...marks),Math.max(...marks)+1);
      }
      chooseHistory(next);
     }});
    const row=item?.querySelector?.('.dkds-list-item-content');
    if(row)for(const value of values)units.note.create(row,{variant:'meta',text:value});
   };
   const values=entry=>[timeText(entry.run,entry.meta),statusText(entry.run),String(entry.meta?.rowCount??'—')];
   for(const group of groups){
    if(groups.length>1)units.note.create(rows,{variant:'meta',className:'dkts-history-group',text:group.name+' · '+group.count});
    for(const {name,cycles,entries} of group.runs){
     const list=units.list.create(rows,{variant:'compact'});
     if(cycles<=1){
      for(const entry of entries)addItem(list,[name,entry.run.eventLabel,entry.meta?.metadata?.pulseResource].filter(Boolean).join(' · '),[entry.ref.artifactId],values(entry));
      continue;
     }
     const first=entries[0];
     addItem(list,name+' · '+cycles+tr(' 个循环',' cycles'),entries.map(entry=>entry.ref.artifactId),
      [timeText(first.run,first.meta),statusText(entries.at(-1).run),String(entries.reduce((sum,entry)=>sum+(Number(entry.meta?.rowCount)||0),0))],{head:true});
     for(const [i,entry] of entries.entries())
      addItem(list,[tr('循环 ','Cycle ')+entry.run.routineCycle,entry.run.eventLabel,entry.meta?.metadata?.pulseResource].filter(Boolean).join(' · '),
       [entry.ref.artifactId],values(entry),{child:true,last:i===entries.length-1});
    }
   }
   attachHistoryBand(panel.body,rows);
   attachHistoryMenu(panel.body,rows);
   if(oldTop&&panel.body)panel.body.scrollTop=oldTop;
  }
  function frameDataMenu(index){
   const runs=historyRuns().flatMap(group=>group.runs),selected=selectedIds(index);
   const same=ids=>ids.length===selected.length&&ids.every(id=>selected.includes(id));
   const item=(id,label,ids)=>({id,label:(same(ids)?'✓ ':'')+label,onInvoke:()=>saveGraphSetting(index,'source',ids.join('\n'))});
   // The DKDS Action Menu owns source choices and export instead of
   // squeezing two full-width fields into the mobile PlotView titlebar.
   return [
    {id:'source-all',label:(followsRun(index)?'✓ ':'')+tr('当前轮结果','Current run'),
     onInvoke:()=>saveGraphSetting(index,'source',index?LATEST:'')},
    ...(index?[{id:'source-none',label:tr('清空图窗','Clear plot'),onInvoke:()=>saveGraphSetting(index,'source','')}]:[]),
    ...runs.slice(0,30).flatMap((run,r)=>{
     const ids=run.entries.map(entry=>entry.ref.artifactId);
     return [...(ids.length>1?[item('source-run-'+r,run.name+(run.cycles>1?' · '+run.cycles+tr(' 个循环',' cycles'):''),ids)]:[]),
      ...run.entries.map((entry,i)=>item('source-'+r+'-'+i,(ids.length>1?'　':'')+[ids.length>1&&run.cycles>1?tr('循环 ','Cycle ')+entry.run.routineCycle:run.name,entry.run.eventLabel,entry.meta?.metadata?.pulseResource].filter(Boolean).join(' · '),[entry.ref.artifactId]))];
    }),
    ...(isTargetPlot(frameKinds[index])?[{id:'export-target',label:tr('导出完整 Target 计算 CSV','Export full computed Target CSV'),onInvoke:()=>exportTargetCsv(index).catch(error=>ctx.status.set(String(error.message||error)))}]:[]),
    {id:'export-original',label:t('导出完整原始 CSV'),
     onInvoke:()=>exportOriginalCsv(index).catch(error=>
      ctx.status.set('导出失败：'+String(error.message||error)))}
   ];
  }
  async function exportTargetCsv(index){
   const ref=scopedSource(index);if(!ref)throw Error(tr('请先选择一个具体数据源','Select one data source first'));
   const target=model.dcTargetColumns(active()),id=ref.artifactId,rev=ctx.data.artifacts.artifactRevision(id),table=ctx.data.artifacts.get(id);
   if(!Number.isInteger(rev)||table?.kind!=='data.table'||!Number.isSafeInteger(table.rowCount)||table.rowCount>250000)throw Error('Target 导出需要可验证的完整 DataTable（最多 250000 行）');
   const rows=ctx.data.model.rows(table);if(!Array.isArray(rows)||rows.length!==table.rowCount)throw Error('原始数据行数不匹配');
   if(target.needsVector){const state=acquisition(artifactMetadata(id))?.runState;if(state&&state!=='completed')throw Error(tr('向量计算需要完整采集记录','Vector Target requires a completed acquisition'));}
   const output=model.targetExportRows(target,rows);if(!output.length)throw Error('P 筛选后没有可导出记录');if(ctx.data.artifacts.artifactRevision(id)!==rev)throw Error('数据源发生变化，请重试');
   const columns=Object.keys(output[0]).map(key=>({key,values:output.map(row=>row[key])}));
   const csv=ctx.io.csv.table({columns,rowCount:output.length});
   const name=ctx.io.names.safe(ref.name,'Measurement').slice(0,96);
   await ctx.io.saveCsv(csv,'DKTS_Target_'+name+'.csv');
   ctx.status.set(tr('已导出独立计算结果，原始数据未修改','Computed Target exported; raw data unchanged'));
  }
  async function exportOriginalCsv(index){
   // Full-resolution export belongs to canonical Data Center Artifact + DKDS IO.
   // Never use decimated ScientificPlot points as measurement originals.
   const ref=scopedSource(index);
   if(!ref){
    ctx.status.set(sources().length?'请选择一个具体数据源再导出':'尚无可导出的原始数据');
    return false;
   }
   const rev=ctx.data.artifacts.artifactRevision(ref.artifactId);
   if(!Number.isInteger(rev))throw Error('无法校验原始数据版本');
   const table=ctx.data.artifacts.get(ref.artifactId);
   if(!table||table.kind!=='data.table'||!Array.isArray(table.columns)||!table.columns.length)
    throw Error('选中数据源不是原始 DataTable');
   if(!Number.isSafeInteger(table.rowCount)||table.rowCount>250000)
    throw Error('原始数据过大或行数无效，请使用数据中心的完整导出功能');
   if(table.columns.some(column=>column.values?.length!==table.rowCount))
    throw Error('导出数据行数与 Data Center 原始记录不一致');
   const columns=table.columns.map(column=>({key:column.key,values:column.values}));
   const csv=ctx.io.csv.table({columns,rowCount:table.rowCount});
   const name=ctx.io.names.safe(ref.name,'Measurement').slice(0,96);
   if(ctx.data.artifacts.artifactRevision(ref.artifactId)!==rev)
    throw Error('导出时数据源已变更，请重试');
   await ctx.io.saveCsv(csv,'DKTS_4200A_'+name+'.csv');
   ctx.status.set('已通过 DKDS 导出 '+table.rowCount+' 条原始数据（未抽稀）');
   return true;
  }
  // Phones stack the frames: two 170px columns clipped titles and hid the Data menu.
  const narrowPlots=()=>Number(globalThis.innerWidth)>0&&globalThis.innerWidth<=620;
  function applyFrameLayout(){
   frameGroup?.setColumns?.(frameLayout==='1'||narrowPlots()?1:2);
   plotRegion?.setAttribute?.('data-dkts-plot-columns',frameLayout==='1'||narrowPlots()?'1':'2');
   for(let i=0;i<frameCards.length;i++)if(frameCards[i]?.style)
    frameCards[i].style.display=frameLayout==='1'&&i>0||frameLayout==='2'&&i>1?'none':'';
  }
  function updateEditorLayout(){
   // A Page and the plot overview share the same workspace surface.
   if(workRegion&&editorRegion&&plotRegion){
    workRegion.setAttribute?.('data-dkts-editor-open',editorOpen?'true':'false');
    editorRegion.hidden=!editorOpen;
    plotRegion.hidden=editorOpen;
    if(!editorOpen)for(const item of plots)item?.requestRender?.('graph-visible');
   }
  }
  function openTestType(kind){
   projectSurface?.close();
   editorOpen=true;plotScope='page';
   editorSection='sweep';
   persist(model.add(state(),kind));
  }
  function showEditor(id,section){
   projectSurface?.close();editorOpen=true;plotScope='page';editorSection=section;
   persist(model.select(state(),id));
   parameters.scrollTop=0;
  }
  function showRoutine(id){
   projectSurface?.close();editorOpen=false;plotScope='routine';
   persist(model.selectRoutine(state(),id));
  }
  function showPageGraphs(id,keepNavigation=false){
   projectSurface?.close();editorOpen=false;plotScope='page';
   if(!keepNavigation){persist(model.select(state(),id));return;}
   patchStore(model.select(state(),id));
   ctx.project.capture?.();
   render(true);
  }
  function updateTreeSelection(item,selected){
   item?.classList?.toggle('selected',selected);
   item?.setAttribute?.('aria-selected',String(selected));
  }
  const viewGlyph=showingSettings=>showingSettings?'▥':'⚙︎';
  async function renameDevice(device){
   const label=tr('器件名称','Device name');
   const name=await ctx.ui.dialogs.prompt({title:tr('重命名器件','Rename device'),input:{label,value:device.name},
    cancelLabel:t('取消'),confirmLabel:t('保存')});
   if(typeof name==='string'&&name.trim()!==device.name)commitTransaction(()=>model.editDevice(state(),{name:name.trim()},device.id));
  }
  function addTreeMenu(host,items){
   function open(event,anchor){
    const box=anchor?.getBoundingClientRect?.();
    if(!box||!ctx.ui.contextMenus?.open)return;
    treeMenu?.dispose?.();
    treeMenu=ctx.ui.contextMenus.open({anchor,
     x:event?.type==='contextmenu'?event.clientX:box.left,
     y:event?.type==='contextmenu'?event.clientY:box.bottom+3,items:items()});
   }
   host?.addEventListener?.('contextmenu',event=>{
    event.preventDefault();
    open(event,host);
   });
   return open;
  }
  // Template entries read as a left-aligned list, like the navigation tree.
  const alignTemplateEntry=(action,iconKey)=>{
   if(action?.element&&iconKey){
    const glyph=units.layout.create(null,{variant:'identity',tagName:'span',className:'dkts-template-icon'});
    glyph.setAttribute('aria-hidden','true');
    glyph.setAttribute('data-dkts-icon',iconKey);
    action.element.prepend(glyph);
   }
   if(action?.element)units.layout.apply(action.element,{variant:'identity',geometry:{alignSelf:'stretch',justifyContent:'flex-start'}});
   return action;
  };
  const savedTemplates=()=>{
   const rows=userTemplates.get('items');
   return Array.isArray(rows)?rows:[];
  };
  async function saveSetupTemplate(kind,id){
   try{
    const setup=model.templateSnapshot(state(),kind,id);
    const name=await ctx.ui.dialogs.prompt({title:tr('保存为模板','Save as template'),
     input:{label:tr('模板名称','Template name'),value:setup.name},cancelLabel:t('取消'),confirmLabel:t('保存')});
    if(name==null)return;
    const label=String(name).trim(),items=savedTemplates();
    if(!label||label.length>64)throw Error(tr('模板名须为 1–64 个字符。','Use a template name of 1–64 characters.'));
    if(items.some(item=>item.kind===kind&&item.name===label))
     throw Error(tr('已有同名模板。','A template with that name already exists.'));
    if(items.length>=100)throw Error(tr('最多保存 100 个用户模板。','Save up to 100 user templates.'));
    userTemplates.set({items:[...items,{...setup,name:label}]});
    templateGroups[kind]=false;
    templatesCollapsed=false;
    navigationPreferences.set({templatesCollapsed,templateGroups});
    render();
    librarySection.querySelector?.('#dkts-template-group-'+kind)?.scrollIntoView?.({block:'nearest'});
   }catch(error){await ctx.ui.dialogs.alert({title:tr('保存为模板','Save as template'),message:String(error.message||error)});}
  }
  function useSetupTemplate(setup){
   try{
    const next=model.insertSetup(state(),setup);
    projectSurface?.close();
    editorOpen=setup.kind==='test';
    plotScope=editorOpen?'page':'routine';
    editorSection='sweep';
    persist(next);
   }catch(error){void ctx.ui.dialogs.alert({title:tr('应用模板','Use template'),message:String(error.message||error)});}
  }
  async function duplicateTreeItem(kind,item){
   const title=kind==='test'?tr('复制测试','Copy test'):tr('复制流程','Copy routine');
   let value='1',message=item.name;
   for(;;){
    const entry=await ctx.ui.dialogs.prompt({title,message,input:{type:'number',min:1,max:128,step:1,
     label:tr('复制次数','Number of copies'),value},cancelLabel:t('取消'),confirmLabel:tr('复制','Copy')});
    if(entry==null)return;
    value=String(entry).trim();
    if(!/^[1-9][0-9]*$/.test(value)||Number(value)>128){
     message=tr('请输入 1–128 的整数。','Enter an integer from 1 to 128.');continue;
    }
    try{
     const next=model.duplicateSetup(state(),kind,item.id,value);
     editorOpen=kind==='test'&&editorOpen;
     plotScope=kind==='test'?'page':'routine';
     editorSection='sweep';
     persist(next);
    }catch(error){await ctx.ui.dialogs.alert({title,message:String(error.message||error)});}
    return;
   }
  }
  function openRoutineSettings(routine,anchor){
   if(popoverShouldSkip('routine',anchor,routineSettings))return;
   routineSettings?.close();
   const rows=state().pages.filter(page=>page.routineId===routine.id);
   const order=rows.map(page=>page.id),names=new Map(rows.map(page=>[page.id,page.name]));
   const pop=units.popover.create(null,{variant:'picker',className:'dkts-routine-settings',anchor,placement:'bottom-start',
    title:tr('流程设置','Routine settings')+' · '+routine.name,role:'dialog',dismissOnOutside:true,
    onClose:()=>{popoverClosed('routine');if(routineSettings===pop)routineSettings=null;}});
   routineSettings=pop;popoverOpened('routine',anchor);
   const list=dcLayout(pop.body,'dkts-routine-sort-list');
   const renderRows=()=>{
    list.replaceChildren();
    order.forEach((id,index)=>{
     const row=dcLayout(list,'dkts-routine-sort-row');
     units.note.create(row,{variant:'meta',text:(index+1)+'. '+names.get(id)});
     for(const [offset,glyph,label] of [[-1,'↑',tr('上移','Move up')],[1,'↓',tr('下移','Move down')]]){
      const target=index+offset;
      const button=units.action.create(row,{id:'dkts-sort-'+id+'-'+(offset<0?'up':'down'),label:glyph,variant:'quiet',direct:true,
       enabled:target>=0&&target<order.length,onInvoke:()=>{
        [order[index],order[target]]=[order[target],order[index]];
        renderRows();
       }}).element;
      button?.setAttribute('aria-label',label+' '+names.get(id));
     }
    });
   };
   renderRows();
   const controls=dcLayout(pop.body,'dkts-routine-sort-actions');
   units.action.create(controls,{label:tr('循环次数','Loop count')+' · '+routine.loops,variant:'quiet',direct:true,onInvoke:()=>{
    pop.close();void editRoutineLoops(routine);
   }});
   units.action.create(controls,{id:'dkts-apply-routine-order',label:t('应用'),variant:'primary',direct:true,
    enabled:Boolean(rows.length),onInvoke:()=>{
     pop.close();
     commitTransaction(()=>model.reorderTests(state(),routine.id,order));
    }});
  }
  async function editRoutineLoops(routine){
   const label=tr('流程循环次数','Routine loop count');
   let value=routine.loops,message=routine.name;
   for(;;){
    const draft=await ctx.ui.dialogs.prompt({title:label,message,input:{type:'number',label,value},
     cancelLabel:t('取消'),confirmLabel:t('保存')});
    if(draft===null)return;
    value=draft.trim();
    if(/^[1-9][0-9]*$/.test(value)&&Number(value)<=10000){
     commitTransaction(()=>model.setRoutineLoops(state(),routine.id,value));
     return;
    }
    message=tr('循环次数须为 1–10000 的整数。','Enter a whole number from 1 to 10000.');
   }
  }
  function renderSpecNavigation(s,p){
   specNavigation.replaceChildren();
   const specs=s.specs.filter(spec=>spec.deviceId===s.activeDeviceId);
   if(!specs.length)return;
   units.header.create(specNavigation,{kind:'section',variant:'section',title:t('关联规格'),meta:String(specs.length)});
   const list=units.list.create(specNavigation,{variant:'compact'});
   for(const spec of specs)list.item({leading:'◇',title:spec.name,selected:p.kind==='dc'?p.dc.specIds.includes(spec.id):spec.id===p.associateSpecId,
    onInvoke:()=>{projectSurface?.close();editorOpen=true;plotScope='page';editorSection='sweep';persist(model.associateSpec(state(),spec.id));}});
  }
  function render(keepNavigation=false){
   if(!nav||!parameters)return;
   updateEditorLayout();
   editorRegion?.setAttribute?.('lang',language);
   nav?.setAttribute?.('lang',language);
   const s=state(),p=s.pages.find(page=>page.id===s.activeId);
   const previousKinds=frameKinds;
   syncGraphSettings(s);applyFrameLayout();
   for(const [index,kind] of frameKinds.entries())
    if(previousKinds[index]!==kind||isTargetPlot(kind)&&targetPlotKeys[index]!==targetPlotKey(p,kind))createFramePlot(index);
   syncInstrumentButtons();
   updateGraphLanguage();
   refreshRawTables();
   renderHistory(s);
   for(const plot of plots)plot?.requestRender?.('view-scope');
   if(keepNavigation){
    for(const row of nav.querySelectorAll?.('[data-dkts-page-select]')||[]){
     const item=row.querySelector?.('[data-dkts-page-item]');
     updateTreeSelection(item,plotScope==='page'&&row.getAttribute('data-dkts-page-select')===s.activeId);
     const button=row.querySelector?.('.dkts-tree-page-view');
     const label=tr('设置','Settings');
     if(button){
      button.textContent=viewGlyph(false);
      button.title=label;
      button.setAttribute('aria-label',label+' · '+s.pages.find(page=>page.id===row.getAttribute('data-dkts-page-select'))?.name);
     }
    }
    for(const page of s.pages)syncRunButton(page);
    for(const item of nav.querySelectorAll?.('[data-dkts-routine-item]')||[])updateTreeSelection(item,false);
    renderSpecNavigation(s,p);
    renderEditor(p,s);
    return;
   }
   treeMenu?.dispose?.();treeMenu=null;
   runButtons.clear();
   navigation.replaceChildren();
   librarySection.replaceChildren();
   // Real DKDS Core Units own the Device/Routine/Page/Spec project tree.
   projectControls.replaceChildren();
   const projectActions=units.layout.create(projectControls,{variant:'identity',className:'dkts-project-actions'});
   const drawer=units.action.create(projectActions,{id:'dkts-project-toggle',
    label:t('导航'),title:t('打开或收起工程导航'),variant:'quiet',onInvoke:()=>projectSurface?.toggle()});
   drawer?.element?.setAttribute?.('data-dkts-nav-toggle','true');
   for(const [id,label,onInvoke] of [
    ['add-device',t('+ Device'),()=>{projectSurface?.close();editorOpen=false;plotScope='project';persist(model.addDevice(state()));}],
    ['add-routine',t('+ Routine'),()=>{projectSurface?.close();editorOpen=false;plotScope='routine';persist(model.addRoutine(state()));}],
    ['add-spec',t('+ Spec'),()=>{projectSurface?.close();editorOpen=true;plotScope='page';editorSection='sweep';persist(model.addSpec(state()));}]
   ])units.action.create(projectActions,{id,label,variant:'quiet',direct:true,onInvoke});
   units.action.create(projectActions,{id:'add-test-page',label:t('+ Page'),menu:true,variant:'quiet',
    items:()=>newTestKinds.map(kind=>({id:'add-test-'+kind.id,label:t(kind.label),icon:testIcons[kind.id],onInvoke:()=>openTestType(kind.id)}))});
   renderSharedPorts(s);
   const projectHeader=units.header.create(navigation,{kind:'panel',variant:'content',
    title:t('Project Explorer'),meta:'',actionHost:true});
   projectHeader.element?.setAttribute?.('data-dkts-workspace-heading','true');
   const closeNav=units.action.create(projectHeader.actions,{id:'close-project-drawer',label:'‹',
    title:t('收起工程导航'),variant:'quiet',direct:true,onInvoke:()=>projectSurface?.toggle()});
   closeNav?.element?.setAttribute?.('data-dkts-nav-toggle','true');
   const treeHost=units.layout.create(navigation,{variant:'stack-compact',className:'dkts-project-tree'});
   for(const item of s.devices){
    const branch=units.layout.create(treeHost,{variant:'stack-compact',className:'dkts-device-branch'});
    branch?.setAttribute?.('data-dkts-device',item.id);
    const deviceRow=units.layout.create(branch,{variant:'identity',className:'dkts-tree-row dkts-tree-device'});
    const deviceButton=units.list.create(deviceRow,{variant:'compact'}).item({leading:ICON_SPACER,title:item.name,
     attributes:{'data-dkts-test-icon':'device','data-dkts-device-item':item.id,title:item.name+' · '+tr('双击重命名器件','Double-click to rename device')},
     onInvoke:()=>{projectSurface?.close();editorOpen=false;plotScope='project';
      patchStore(model.selectDevice(state(),item.id));ctx.project.capture?.();render(true);}});
    deviceButton?.addEventListener?.('dblclick',()=>renameDevice(item));
    addTreeMenu(deviceRow,()=>[{id:'rename-device',label:tr('重命名器件','Rename device'),onInvoke:()=>renameDevice(item)}]);
    const routines=units.layout.create(branch,{variant:'stack-compact',className:'dkts-device-routines'});
    for(const routine of s.routines.filter(r=>r.deviceId===item.id))
     renderRoutine(routines,routine,s);
   }
   specNavigation=units.layout.create(navigation,{variant:'identity'});
   renderSpecNavigation(s,p);
   const libraryHeader=units.header.create(librarySection,{kind:'panel',variant:'content',
    title:t('TEST LIBRARY'),className:'dkts-library-heading',actionHost:true});
   const collapseTemplates=units.action.create(libraryHeader.actions,{
    id:'dkts-toggle-templates',label:'−',variant:'quiet',direct:true,onInvoke:()=>{
     templatesCollapsed=!templatesCollapsed;
     navigationPreferences.set({templatesCollapsed});
     syncTemplatePanel();
    }
   }).element;
   const syncTemplatePanel=()=>{
    librarySection.setAttribute('data-dkts-library-collapsed',String(templatesCollapsed));
    templateSplit.handle.hidden=templatesCollapsed;
    const label=templatesCollapsed?tr('展开测试模板','Expand test templates'):tr('收起测试模板','Collapse test templates');
    collapseTemplates.textContent=templatesCollapsed?'+':'−';
    collapseTemplates.title=label;
    collapseTemplates.setAttribute('aria-label',label);
    collapseTemplates.setAttribute('aria-expanded',String(!templatesCollapsed));
    collapseTemplates.setAttribute('aria-controls','dkts-test-templates');
   };
   syncTemplatePanel();
   libraryHeader.element?.setAttribute?.('data-dkts-workspace-heading','true');
   const library=dcLayout(librarySection,'dkts-template-groups');
   library.id='dkts-test-templates';
   const templates=savedTemplates();
   for(const [key,zh,en] of [['builtIn','内置模板','Built-in templates'],['test','用户测试模板','User test templates'],['routine','用户流程模板','User routine templates']]){
    const group=dcLayout(library,'dkts-template-group');
    const list=dcLayout(group,'dkts-test-library');
    list.id='dkts-template-group-'+key;
    let collapsed=templateGroups[key]??key!=='builtIn';
    const label=tr(zh,en);
    const button=units.action.create(group,{id:'dkts-template-toggle-'+key,label,variant:'quiet',direct:true,
     className:'dkts-template-toggle',onInvoke:()=>{
      collapsed=!collapsed;templateGroups[key]=collapsed;
      navigationPreferences.set({templateGroups});
      syncGroup();
     }}).element;
    if(button&&group.insertBefore)group.insertBefore(button,list);
    // Core action units default to align-self:end and centred text, which pushed
    // the group toggle to the right; keep it flush with the navigation tree.
    if(button)units.layout.apply(button,{variant:'identity',geometry:{alignSelf:'stretch',justifyContent:'space-between'}});
    function syncGroup(){
     list.hidden=collapsed;
     button?.setAttribute('aria-expanded',String(!collapsed));
     button?.setAttribute('aria-controls',list.id);
    }
    syncGroup();
    if(key==='builtIn'){
     for(const kind of newTestKinds)alignTemplateEntry(units.action.create(list,{id:'library-'+kind.id,label:t(kind.label),
      title:planOnlyKinds.has(kind.id)?tr('仅方案编辑','Plan editor only'):undefined,variant:'quiet',direct:true,onInvoke:()=>openTestType(kind.id)}),kind.id);
    }else{
     const rows=templates.filter(item=>item.kind===key);
     if(!rows.length)units.note.create(list,{variant:'meta',text:tr('暂无模板','No templates')});
     for(const [index,setup] of rows.entries())alignTemplateEntry(units.action.create(list,{id:'dkts-user-template-'+key+'-'+index,
      label:setup.name,variant:'quiet',direct:true,onInvoke:()=>useSetupTemplate(setup)}),(setup.kind==='test'?testIconKey(setup.pages?.[0]):'routine'));
    }
   }
   renderEditor(p,s);
  }
  async function executeRoutineFromTree(routine){
   const {run,runInfo,activeProjectRun}=measurementRuntime.status();
   if(run.running){if(activeProjectRun&&runInfo?.routineId===routine.id)measurementRuntime.stop();return;}
   if(runConfirmationPending)return;runConfirmationPending=true;
   try{const snapshot=state(),pages=snapshot.pages.filter(p=>p.routineId===routine.id),current=snapshot.routines.find(r=>r.id===routine.id);
    const issue=pages.find(page=>pageParameterIssue(page));if(issue)throw Error(issue.name+'：'+pageParameterIssue(issue).message);
    // R-20261201-007: only the run count is asked; it is the routine loop count.
    runConfirmationPending=false;
    const count=await askRunCount(current.name+' · '+pages.length,Number(current.loops)||1);
    runConfirmationPending=true;
    if(!count)return;
    if(String(count)!==String(current.loops)){patchStore(model.setRoutineLoops(state(),routine.id,String(count)));ctx.project.capture?.();}
    const loops=String(count);
    const prepared=measurementRuntime.prepareRoutine(pages,loops);if(!prepared.canExecute)throw Error(prepared.reason);
    const latest=state();if(JSON.stringify(latest.pages.filter(p=>p.routineId===routine.id))!==JSON.stringify(pages)||pages.some(p=>pageParameterIssue(p)))throw Error('流程参数已变化，请重新检查后执行。');
    runPageId=pages[0].id;
    const started=measurementRuntime.startRoutine(pages,loops,true,current.name);
    openRunResults(pages[0],started.runId,true);
   }catch(e){if(!measurementRuntime.status().run.running)runPageId=null;await compactAlert({title:tr('流程执行检查','Routine preflight'),message:String(e.message||e)});}
   finally{runConfirmationPending=false;}
  }
  function renderRoutine(treeHost,routine,s){
   const routinePages=s.pages.filter(page=>page.routineId===routine.id);
   const routineHost=units.layout.create(treeHost,{variant:'identity',className:'dkts-tree-routine'});
   routineHost?.setAttribute?.('data-dkts-routine',routine.id);
   const routineRow=units.layout.create(routineHost,{variant:'identity',className:'dkts-tree-row'});
   const routineItem=units.list.create(routineRow,{variant:'compact'}).item({leading:ICON_SPACER,title:routine.name,attributes:{'data-dkts-test-icon':'routine',title:routine.name},
    selected:plotScope==='routine'&&routine.id===s.activeRoutineId,
    onInvoke:()=>showRoutine(routine.id)});
   routineItem?.setAttribute?.('data-dkts-routine-item','true');
   addTreeMenu(routineRow,()=>[
    {id:'routine-execute',label:measurementRuntime.status().activeProjectRun&&measurementRuntime.status().runInfo?.routineId===routine.id&&measurementRuntime.status().run.running?tr('停止流程','Stop routine'):tr('执行流程','Run routine'),onInvoke:()=>executeRoutineFromTree(routine)},
    {id:'routine-settings',label:tr('流程设置','Routine settings'),onInvoke:()=>openRoutineSettings(routine,more?.element)},
    {id:'routine-copy',label:tr('复制','Copy'),onInvoke:()=>duplicateTreeItem('routine',routine)},
    {id:'routine-template',label:tr('保存为模板','Save as template'),onInvoke:()=>saveSetupTemplate('routine',routine.id)},
    {id:'show-plots',label:t('绘图区'),onInvoke:()=>showRoutine(routine.id)},
    ...newTestKinds.map(kind=>({id:'add-'+kind.id,label:tr('新增 ','Add ')+t(kind.label),icon:testIcons[kind.id],
     onInvoke:()=>{projectSurface?.close();editorOpen=true;plotScope='page';editorSection='sweep';
      persist(model.add(model.selectRoutine(state(),routine.id),kind.id));}}))
   ]);
   const menuLabel=tr('流程设置','Routine settings')+' · '+routine.name;
   const more=units.action.create(routineRow,{id:'dkts-routine-menu-'+routine.id,label:'⚙',title:menuLabel,
    variant:'quiet',direct:true,className:'dkts-tree-more',onInvoke:()=>openRoutineSettings(routine,more?.element)});
   more?.element?.setAttribute?.('aria-label',menuLabel);
   more?.element?.setAttribute?.('aria-haspopup','dialog');
   const pagesHost=units.layout.create(routineHost,{variant:'identity',className:'dkts-tree-pages'});
   for(const page of routinePages){
    const pageHost=units.layout.create(pagesHost,{variant:'identity',className:'dkts-project-page dkts-tree-row'});
    pageHost?.setAttribute?.('data-dkts-page-select',page.id);
    const pageItem=units.list.create(pageHost,{variant:'compact'}).item({leading:ICON_SPACER,title:page.name,attributes:{title:page.name,'data-dkts-test-kind':page.kind,'data-dkts-test-icon':testIconKey(page)},
     selected:plotScope==='page'&&page.id===s.activeId,
     onInvoke:()=>projectSurface?.isCollapsed?.()?openRailMenu(page,pageItem):showPageGraphs(page.id,true)});
    pageItem?.setAttribute?.('data-dkts-page-item','true');
    pageItem?.addEventListener?.('dblclick',()=>showEditor(page.id,'sweep'));
    const settingsOpen=editorOpen&&page.id===s.activeId;
    const viewLabel=settingsOpen?tr('数据图','Data plots'):tr('设置','Settings');
    const view=units.action.create(pageHost,{id:'dkts-page-view-'+page.id,label:viewGlyph(settingsOpen),title:viewLabel,
     variant:'quiet',direct:true,className:'dkts-tree-page-view',
     onInvoke:()=>editorOpen&&active().id===page.id?showPageGraphs(page.id):showEditor(page.id,'sweep')});
    view?.element?.setAttribute?.('aria-label',viewLabel+' · '+page.name);
    const stopping=measurementRuntime.status().run.running&&runPageId===page.id&&measurementRuntime.status().activeProjectRun;
    const issue=pageParameterIssue(page);
    const executionLabel=stopping?tr('停止测试','Stop test'):tr('执行测试','Run test');
    const run=units.action.create(pageHost,{id:'dkts-run-'+page.id,label:stopping?'■':'▶',
     title:executionLabel,variant:'quiet',direct:true,className:'dkts-tree-run',
     enabled:stopping||(!measurementRuntime.status().run.running&&!issue),
     onInvoke:()=>openExecution(page)});
    runButtons.set(page.id,run?.element);
    syncRunButton(page,issue);
    run?.element?.setAttribute?.('aria-label',executionLabel+' · '+page.name);
    if(stopping)run?.element?.setAttribute?.('data-dkts-running','true');
    addTreeMenu(pageHost,()=>[
     {id:'test-copy',label:tr('复制','Copy'),onInvoke:()=>duplicateTreeItem('test',page)},
     {id:'test-template',label:tr('保存为模板','Save as template'),onInvoke:()=>saveSetupTemplate('test',page.id)},
     {id:'edit',label:tr('编辑页面','Edit page'),onInvoke:()=>showEditor(page.id,'sweep')},
     {id:'rename',label:page.kind==='dc'?tr('重命名测试','Rename test'):tr('页面名称与信息','Name and page info'),
      onInvoke:async()=>{
       if(page.kind!=='dc'){showEditor(page.id,'info');return;}
       const label=tr('测试名称','Test name');
       const name=await ctx.ui.dialogs.prompt({title:tr('重命名测试','Rename test'),
        input:{label,value:page.name},cancelLabel:t('取消'),confirmLabel:t('保存')});
       if(name?.trim()&&name.trim()!==page.name)
        commitTransaction(()=>model.editPage(model.select(state(),page.id),{name:name.trim()}));
      }},
     {id:'remove',label:tr('删除页面','Delete page'),enabled:state().pages.length>1,
      onInvoke:async()=>{
       const confirmed=await ctx.ui.dialogs.confirm({title:tr('删除页面','Delete page'),
        message:page.name,confirmLabel:tr('删除','Delete'),destructive:true});
       if(confirmed)persist(model.remove(state(),page.id));
      }}
    ]);
   }
  }
  // R-20261201-013: with the navigation collapsed to its icon rail, tapping a
  // test icon offers its plots, parameters and run without reopening the panel.
  let railMenu=null;
  function openRailMenu(page,anchor){
   const rect=(anchor?.closest?.('.dkts-tree-row')||anchor)?.getBoundingClientRect?.();
   if(railMenu?.element?.dataset?.dktsRailPage===page.id){railMenu.close();return;}
   railMenu?.close?.();
   showPageGraphs(page.id,true);
   const running=measurementRuntime.status().run.running;
   const stopping=running&&runPageId===page.id&&measurementRuntime.status().activeProjectRun;
   const issue=pageParameterIssue(page);
   // Mounted at document level: plot frames form their own stacking layers.
   const pop=units.popover.create(null,{variant:'picker',header:false,ariaLabel:page.name,
    role:'group',className:'dkts-rail-menu',anchor,
    point:rect?{clientX:rect.left,clientY:rect.top}:undefined,dismissOnOutside:true,
    onClose:()=>{if(railMenu===pop){railMenu=null;anchor?.setAttribute?.('aria-expanded','false');}}});
   railMenu=pop;
   if(pop.element?.dataset)pop.element.dataset.dktsRailPage=page.id;
   if(rect){pop.element?.style?.setProperty('--dkts-rail-width',rect.width+'px');
    pop.element?.style?.setProperty('--dkts-rail-height',rect.height+'px');
    pop.element?.style?.setProperty('--dkts-rail-left',rect.left+'px');pop.element?.style?.setProperty('--dkts-rail-top',rect.top+'px');}
   anchor?.setAttribute?.('aria-expanded','true');
   const list=units.layout.create(pop.body,{variant:'identity',className:'dkts-rail-menu-actions'});
   const action=(id,icon,label,invoke,enabled=true,title=label)=>{
    const button=units.action.create(list,{id:id+'-'+page.id,label:icon,title,variant:'quiet',direct:true,
     enabled,onInvoke:()=>{pop.close();invoke();}}).element;
    button?.setAttribute?.('aria-label',label);
   };
   action('rail-collapse','',tr('收起','Collapse'),()=>{});
   const lead=list?.firstElementChild;
   lead?.classList?.add('dkts-rail-anchor');
   const origin=anchor?.querySelector?.('.dkds-list-item-leading');
   if(origin&&typeof getComputedStyle==='function')
    lead?.style?.setProperty('--dkts-icon',getComputedStyle(origin).getPropertyValue('--dkts-icon'));
   action('rail-settings','⚙',tr('参数设置','Parameters'),()=>showEditor(page.id,'sweep'));
   const runLabel=stopping?tr('停止测试','Stop test'):tr('执行测试','Run test');
   action('rail-run',stopping?'■':'▶',runLabel,()=>openExecution(page),
    Boolean(stopping||(!running&&!issue)),issue||runLabel);
  }
  function renderSharedPorts(project){
   const inventory=measurementRuntime.status().connection.inventory;
   const logicals=['S','D','G','B'];
   const hardware=inventory?(inventory.ports||ctx.modules.require('dkts-kxci').portCatalog(inventory))
    .filter(port=>['SMU','PMU'].includes(port.family)).map(port=>port.id):['SMU1','SMU2','SMU3','SMU4'];
   const offlinePmu=inventory?[]:[1,2,3,4].flatMap(card=>[1,2].map(channel=>'PMU'+card+'-'+channel));
   const resources=[...new Set(['None','GNDU',...hardware,...offlinePmu])];
   const portOptions=(value,logical)=>[
    ...resources.filter(resource=>logical!=='B'||!resource.startsWith('PMU')).map(resource=>({value:resource,
     label:resource==='None'?t(resource):resource.replace(/^SMU(\d)$/,'SMU $1')})),
    ...(resources.includes(value)?[]:[{value,label:value+' · '+(inventory?
     tr('未检测到','Not detected'):tr('未核验','Unverified'))}])
   ];
   const changePort=(draft,logical,value)=>logical==='B'?model.editDcBody(draft,value):model.edit(draft,logical,{resource:value});
   // Android WebView ignores field-sizing: reserve the selected text itself.
   const fitText=text=>'calc('+[...String(text||'')].reduce((sum,char)=>sum+(char.charCodeAt(0)>255?1.08:.68),0).toFixed(2)+'em + 36px)';
   const portLabel=logical=>t(logicalNames[logical])+' ('+logical+') '+t('端口');
   terminalRegion=units.layout.create(projectControls,{variant:'identity',className:'dkts-terminal-strip'});
   terminalRegion?.setAttribute?.('data-dkts-terminal-strip','true');
   terminalRegion?.setAttribute?.('data-dkts-project-ports','true');
   terminalRegion?.setAttribute?.('aria-label',tr('工程共享端口映射','Project-wide port mapping'));
   const terminalGroup=units.layout.create(terminalRegion,{variant:'row',className:'dkts-terminal-control-group'});
   const terminalToolbar=units.layout.create(terminalGroup,{variant:'row',className:'dkts-terminal-toolbar'});
   terminalToolbar?.setAttribute?.('data-dkts-port-desktop','true');
   for(const logical of logicals){
    const resource=project.portMapping[logical],terminal=units.layout.create(terminalToolbar,{variant:'identity',className:'dkts-terminal-item'});
    const tooltip=portLabel(logical)+(offlinePmu.includes(resource)?' · '+resource+' · '+tr('待核验','Unverified'):'');
    renderTerminalBadge(terminal,logical);
    fsproField(terminal,{kind:'select',label:t(logicalNames[logical])+' · '+logical,
     controlOnly:true,controlClassName:'dkts-terminal-field',value:resource,
     attributes:{'aria-label':portLabel(logical),title:tooltip,style:'min-width:'+fitText(portOptions(resource,logical).find(option=>option.value===resource)?.label)},
     options:portOptions(resource,logical),onChange:event=>commitTransaction(()=>changePort(state(),logical,event.target.value))});
   }
   let mobilePortAction=null;
   function openPortPopover(anchor){
    if(popoverShouldSkip('port',anchor,portPopover))return;
    portPopover?.close?.();let draft=state();
    const leave=()=>{if(!pop.element?.contains?.(document.activeElement))pop.close();};
    const pop=units.popover.create(workspace,{variant:'picker',title:t('Terminal 端口映射'),
     className:'dkts-dc-port-popover',role:'dialog',ariaLabel:tr('S、D、G、B 端口映射','S, D, G and B port mapping'),
     anchor,placement:'bottom-start',dismissOnOutside:true,offset:4,onClose:()=>{globalThis.removeEventListener?.('blur',leave);popoverClosed('port');if(portPopover===pop)portPopover=null;}});
    portPopover=pop;popoverOpened('port',anchor);
    // Presses outside are handled by the Unit. Focus or the window leaving closes it too,
    // except while a native drop-down of this panel is open.
    globalThis.addEventListener?.('blur',leave);
    pop.element?.addEventListener?.('focusout',event=>{
     if(event.relatedTarget&&!pop.element.contains(event.relatedTarget)&&portPopover===pop)pop.close();
    });
    const form=units.layout.create(pop.body,{variant:'identity',className:'dkts-mobile-port-grid'});
    for(const logical of logicals){
     const resource=draft.portMapping[logical];
     const pair=units.layout.create(form,{variant:'identity',className:'dkts-port-map-row'});
     renderTerminalBadge(pair,logical);
     fsproField(pair,{kind:'select',label:false,value:resource,options:portOptions(resource,logical),
      attributes:{'aria-label':portLabel(logical)},onChange:event=>{try{
       draft=changePort(draft,logical,event.target.value);
      }catch(error){
       event.target.value=draft.portMapping[logical];
       ctx.status.set('端口映射无效：'+String(error.message||error));
      }}});
    }
    const actions=units.layout.create(form,{variant:'identity',className:'dkts-port-map-actions'});
    units.action.create(actions,{id:'apply-port-map',label:t('应用'),variant:'primary',onInvoke:()=>{
     try{const next=model.validate(draft),opened=portPopover;portPopover=null;opened?.close?.();persist(next);}
     catch(error){ctx.status.set('端口映射无效：'+String(error.message||error));}
    }});
    units.action.create(actions,{id:'cancel-port-map',label:t('取消'),variant:'quiet',
     onInvoke:()=>{pop.close();if(portPopover===pop)portPopover=null;}});
    return pop;
   }
   mobilePortAction=units.action.create(terminalGroup,{id:'mobile-port-map',label:tr('映射','Port map'),
    title:tr('配置 S、D、G、B 端口','Configure S, D, G and B ports'),variant:'secondary',
    onInvoke:()=>openPortPopover(mobilePortAction?.element)});
   mobilePortAction?.element?.setAttribute?.('data-dkts-port-mobile','true');
  }
  function mountParameterIssue(host){
   parameterStatus=units.note.create(host,{variant:'warning',className:'dkts-parameter-issue',text:''});
   parameterStatus?.setAttribute?.('id','dkts-parameter-issue');
   parameterStatus?.setAttribute?.('aria-live','polite');
  }
  function renderEditor(p,s){
   closeTimeTimingTip();
   disposeTimePreview?.();
   disposeTimePreview=null;
   editorPageId=p.id;
   editorPlan=p.kind==='dc'?{id:p.id,draft:dcDraft(p)}:p.kind==='time'?{id:p.id,draft:timeDraft(p)}:
    p.timing?{id:p.id,draft:plannedTimingDraft(p)}:null;
   parameterStatus=null;
   parameterOutputs=null;
   editorHeading.replaceChildren();
   units.header.create(editorHeading,{kind:'panel',variant:'content',title:p.name,titleEmphasis:'prominent'});
   if(editorSection!=='info'&&!PAGE_TABS.some(([id])=>id===editorSection))editorSection='sweep';
   editorTabs.replaceChildren();
   if(p.kind==='dc'&&editorSection==='info')editorSection='sweep';
   editor?.setAttribute?.('data-dkts-editor-kind',p.kind);
   editor?.setAttribute?.('data-dkts-iv-editor',String(p.kind==='dc'||p.kind==='pulse'));
   editor?.setAttribute?.('aria-label',p.name);
   function selectTab(id){
    if(!PAGE_TABS.some(row=>row[0]===id)||id===editorSection)return;
    const scroll=parameters.scrollTop;
    editorSection=id;
    render();
    parameters.scrollTop=0;
    if(scroll)editorTabs.scrollIntoView?.({block:'nearest'});
    editorTabs.querySelector?.('[aria-selected="true"]')?.focus?.({preventScroll:true});
   }
   units.tabs.create(editorTabs,{variant:'compact',className:'dkts-tab-bar',value:editorSection,
    tabsClassName:'dkts-fspro-tablist',items:PAGE_TABS.map(([id,label])=>({
     id,label:t(label),selected:id===editorSection,onClick:()=>selectTab(id)
    })),onChange:selectTab});
   renderParameterControls(editorTabs,p);
   parameters.replaceChildren();
   if(editorSection==='info'||!['time','pulse'].includes(p.kind))mountParameterIssue(parameters);
   if(p.previousPortMapping&&Object.keys(s.portMapping).some(key=>p.previousPortMapping[key]!==s.portMapping[key]))
    units.note.create(parameters,{variant:'warning',text:tr(
     '此测试已改用工程共享端口。运行前请核对原映射与当前接线。','This test now uses the shared mapping. Check the original mapping against the wiring before running.')+
     ' '+Object.entries(p.previousPortMapping).map(([key,value])=>key+' '+value).join(' · ')});
   if(p.kind==='dc')renderDc(parameters,p,s);
   else if(editorSection==='info')renderPageInfo(parameters,p,s);
   else if(p.kind==='time')renderTime(parameters,p);
   else if(p.timing)renderTiming(parameters,p);
   else if(editorSection==='sweep')renderSweep(parameters,p,s);
   else if(editorSection==='target')renderTargetPanel(parameters,p);
   else if(editorSection==='strategy')renderStrategyPanel(parameters,p);
   refreshParameterIssue(p);
  }
  ctx.ui.activities.add({id:ACTIVITY,label:'4200A',contextLabel:'DK Test Studio',icon:'▦',
   order:82,primary:true,openMode:'window',artifactHydration:'live',
   onActivate:()=>{ctx.workspace.openPage(PAGE);refreshData();}});
  function toggleLanguage(){
   language=language==='en'?'zh-CN':'en';
   preferences.set({language});
   defineConnectionSettings();
   const scroll=parameters.scrollTop;
   render();
   parameters.scrollTop=scroll;
   for(let index=0;index<frameKinds.length;index++)createFramePlot(index);
   updateGraphLanguage();
   if(measurementRuntime.status().connection.phase==='disconnected')showOfflineStatus();
  }
  async function configureWiring(connection){
   const protocol=ctx.modules.require('dkts-kxci'),ports=protocol.portCatalog(connection.inventory);
   const rpms=ports.filter(p=>p.hasRpm&&p.verified),smus=ports.filter(p=>p.family==='SMU'&&p.verified).map(p=>p.id);
   if(!rpms.length){await ctx.ui.dialogs.alert({title:tr('接线','Wiring'),message:tr('未检测到 RPM。','No RPM detected.')});return;}
   let prior=null;try{prior=JSON.parse(wiringPreferences.get('profile')||'null');}catch{}
   const valid=prior?.signature===protocol.topologySignature(connection.inventory,connection.identity.serial);
   const links=[];
   for(const port of rpms){
    const answer=await ctx.ui.dialogs.prompt({title:port.id+' · RPM',message:tr('请按实际接线或 KCon 确认与该 RPM 连接的 SMU。未连接 SMU 时填 None。可选：','Confirm the SMU connected to this RPM in KCon or at the instrument. Enter None when no SMU is connected. Options: ')+smus.join(', ')+', None',input:{label:tr('连接的 SMU','Connected SMU'),value:valid?prior.links.find(l=>l.pmu===port.id)?.smu||'':''},cancelLabel:t('取消'),confirmLabel:tr('下一步','Next')});
    if(answer==null)return;
    const smu=answer.trim().toUpperCase()==='NONE'?'None':answer.trim().toUpperCase();
    if(![...smus,'None'].includes(smu))throw Error(tr('请选择实际存在的 SMU 或 None。','Enter an installed SMU or None.'));
    links.push({pmu:port.id,smu});
   }
   const ok=await ctx.ui.dialogs.confirm({title:tr('确认实际接线','Confirm physical wiring'),message:links.map(l=>l.pmu+' ↔ '+l.smu).join('\n'),detail:tr('这里只保存接线记录，不改变硬件输出。','This saves wiring only; it does not change instrument outputs.'),confirmLabel:t('保存'),cancelLabel:t('取消')});
   if(!ok)return;
   const profile=measurementRuntime.confirmWiring(links);
   wiringPreferences.set({profile:JSON.stringify(profile)});
   ctx.status.set(tr('已保存 RPM 接线。','RPM wiring saved.'));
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
   const pop=portScanPopover;
   if(!pop)return;
   const {body}=pop;
   body.replaceChildren();
   const status=units.layout.create(body,{variant:'identity',tagName:'p'});
   status.setAttribute('role','status');
   if(portScanPending){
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
   const terminalMap=model.visible(active());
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
   if(ports.some(port=>port.verified&&port.hasRpm))units.action.create(actions,{id:'dkts-port-wiring',
    label:tr('RPM 接线','RPM wiring'),variant:'quiet',direct:true,onInvoke:()=>{
     if(!instrumentIdle())return;
     pop.close();void configureWiring(measurementRuntime.status().connection).catch(error=>ctx.status.set(String(error.message||error)));
    }});
   pop.reposition();
  }
  async function scanPorts(anchor){
   if(anchor&&popoverShouldSkip('port-scan',anchor,portScanPopover))return;
   if(!portScanPending&&measurementRuntime.status().connection.phase!=='connected'){
    portScanPopover?.close();
    await connectFromToolbar();
    return;
   }
   if(!portScanPending&&(!instrumentIdle()||runConfirmationPending||executionDialogOpen||connectionDialogOpen))return;
   if(!portScanPopover){
    const title=tr('4200A 端口扫描','4200A port scan');
    const pop=units.popover.create(null,{variant:'picker',className:'dkts-port-scan-popover',
     title,anchor,point:anchor?undefined:{x:8,y:48},placement:'bottom-start',offset:4,dismissOnOutside:true,
     onClose:()=>{popoverClosed('port-scan');if(portScanPopover===pop)portScanPopover=null;}});
    portScanPopover=pop;popoverOpened('port-scan',anchor);
    pop.element.addEventListener('keydown',event=>{if(event.key==='Escape')pop.close();});
   }
   const alreadyScanning=portScanPending;
   portScanPending=true;
   renderPortScan(measurementRuntime.status().connection);
   if(alreadyScanning)return;
   let error;
   try{error=await updateInstrument();}
   finally{
    portScanPending=false;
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
   if(!instrumentIdle()||connectionDialogOpen)return;
   connectionDialogOpen=true;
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
   finally{connectionDialogOpen=false;}
  }
  const connectionLabel=()=>instrumentBusy&&!portScanPending?tr('处理中','Working'):
   measurementRuntime.status().connection.phase==='connected'?tr('已识别','Identified'):t('连接');
  const instrumentIdle=()=>{
   const {run,closing,saving,shutdownUnknown}=measurementRuntime.status();
   return !instrumentBusy&&!run.running&&!closing&&!saving&&!shutdownUnknown;
  };
  const instrumentButtonEnabled=()=>portScanPending||instrumentIdle();
  const languageTitle=()=>tr('Switch to English','切换为简体中文');
  function openSmuIntegration(anchor){
   if(!instrumentIdle())return;
   if(popoverShouldSkip('smu-integration',anchor,smuIntegrationPopover))return;
   smuIntegrationPopover?.close?.();
   const title=tr('SMU 积分档','SMU integration'),s=state(),p=s.pages.find(row=>row.id===s.activeId);
   const pop=units.popover.create(null,{variant:'picker',className:'dkts-smu-integration-popover',title,role:'dialog',ariaLabel:title,anchor,placement:'bottom-start',
    dismissOnOutside:true,offset:4,onClose:()=>{popoverClosed('smu-integration');if(smuIntegrationPopover===pop)smuIntegrationPopover=null;}});
   smuIntegrationPopover=pop;popoverOpened('smu-integration',anchor);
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
   if(p.kind==='time'&&['native-fixed','native-list'].includes(p.timing.mode)){
    const value=p.timing.integrationS?'legacy':p.timing.integrationPreset;
    const options=[{value:'instrument',label:tr('继承工程默认','Use project default')},...presets];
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
   units.note.create(form,{variant:'meta',text:tr('较长的积分时间可降低噪声，也会增加采样耗时。',
    'Longer integration reduces noise and increases acquisition time.')});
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
    tr('关断指令已确认，正在保存数据','Shutdown confirmed, saving data'),{phase:'saving',shortLabel:tr('保存数据中','Saving data')});
   if(run.state==='stopping')return display(tr('正在中止','Stopping'),{phase:'stopping'});
   if(run.running)return display(runInfo?.kind==='routine'?tr('停止流程','Stop routine'):tr('停止测试','Stop test'),
    {phase:'running',enabled:true});
   if(run.state==='stopped')return display(run.shutdown==='not-started'?tr('已中止，未开始输出','Stopped before output'):
    tr('已中止，关断指令已确认','Stopped, shutdown confirmed'),{phase:'stopped',shortLabel:tr('已中止','Stopped')});
   return display('',{visible:false});
  }
  async function stopOrReviewShutdown(){
   const {run,shutdownUnknown,runInfo}=measurementRuntime.status();
   if(run.state==='running'){measurementRuntime.stop();return;}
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
  const instrumentCommands=[
   {id:'dkts-workspace-connect',order:8,label:connectionLabel,
    enabled:instrumentButtonEnabled,
    onInvoke:()=>void connectFromToolbar()},
   {id:'dkts-workspace-scan',order:9,label:()=>tr('端口','Ports'),enabled:instrumentButtonEnabled,
    title:()=>tr('扫描并查看 4200A 实装端口','Scan and view installed 4200A ports'),
    onInvoke:({button}={})=>void scanPorts(button)},
   {id:'dkts-workspace-smu-integration',order:10,label:()=>tr('积分','Integration'),title:()=>tr('SMU 积分档','SMU integration'),enabled:instrumentButtonEnabled,
    onInvoke:({button}={})=>openSmuIntegration(button)},
   {id:'dkts-workspace-language',order:11,label:()=>tr('EN','中文'),title:languageTitle,onInvoke:toggleLanguage}
  ].map(action=>({variant:'quiet',...action}));
  const desktopInstrumentButtons=instrumentCommands.map(action=>units.toolbar.contribute({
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
  // The Core SUPER activity bar already identifies this testing workspace.
  // A duplicate Page Header wastes 42px; SUPER hides its import action slot.
  // Keep the DKDS-owned page body, tabs, plotting and status intact.
  const body=units.page.create(page,{variant:'analysis'}).element;
  const container=units.layout.create(body,{variant:'identity'});
  wb=units.workspace.create(container,{variant:'standard',header:false,
   activity:ACTIVITY,primaryScroll:'safe'});
  // The plugin composes standard DKDS Units, including in an unmodified DKDS host.
  const workspace=units.layout.create(null,{variant:'identity',className:'dkts-workbench'});
  const projectToolbar=units.layout.create(workspace,{variant:'identity',className:'dkts-project-toolbar'});
  const projectControls=units.layout.create(projectToolbar,{variant:'identity',className:'dkts-project-controls'});
  const resizePanels=(container,target,id,axis,token,label,limits)=>{
   const handle=units.splitHandle.create(container,{
    axis:axis==='x'?'vertical':'horizontal',className:'dkts-'+id+'-handle'
   });
   handle.setAttribute('data-dkts-resize',id);
   handle.setAttribute('aria-label',label);
   return units.splitPane.adopt({container,target,handle,id,axis,trackToken:'--dkds-unit-'+token,
    layoutOwner:'host',...limits});
  };
  const main=units.layout.create(workspace,{variant:'identity',className:'dkts-main-grid'});
  const projectPanel=units.panel.create(main,{variant:'control-card',
   header:false,sizing:'fill',className:'dkts-project-panel'});
  projectPanel.body?.setAttribute?.('data-dkts-project-body','true');
  nav=units.layout.create(projectPanel.body,{variant:'identity',
   className:'dkts-project-navigation'});
  const navigation=units.layout.create(nav,{variant:'stack-compact',className:'dkts-navigation-scroll'});
  const librarySection=units.layout.create(nav,{variant:'stack-compact',className:'dkts-library-section'});
  const templateSplit=resizePanels(nav,librarySection,'template','y','template-height',
   tr('调整测试模板高度','Resize test templates'),{defaultSize:258,min:66,max:400,reverse:true});
  const navigationSplit=resizePanels(main,projectPanel.element,'navigation','x','project-width',
   tr('调整工程导航宽度','Resize project navigation'),{defaultSize:270,min:240,max:510,mobileStateScope:true});
  // DKDS owns the drawer surface paint, not plugin CSS.
  projectSurface=uiShell.attach(units,main,projectPanel.element);
  // FS-Pro keeps the Page inspector and independent PlotGroup in sibling
  // columns. Selecting a Page never replaces or unmounts the graph surface.
  const work=units.layout.create(main,{variant:'identity',className:'dkts-work-region'});
  work?.setAttribute?.('data-dkts-work','true');
  const editor=units.layout.create(work,{variant:'identity',className:'dkts-page-editor'});
  editor?.setAttribute?.('data-dkts-editor','true');
   editorHeading=units.layout.create(editor,{variant:'identity',className:'dkts-page-heading'});
  editorTabs=units.layout.create(editor,{variant:'identity',className:'dkts-editor-tabs'});
  parameters=units.layout.create(editor,{variant:'identity',
   className:'dkts-parameter-content'});
  const plotArea=units.layout.create(work,{variant:'stack-comfortable',
   className:'dkts-project-plot-area',geometry:{display:'flex',flexDirection:'column',
    minWidth:'0',minHeight:'0',flex:'1 1 auto',overflow:'hidden',gap:'0px'}});
  // DKTS-owned markers let Electron validate real frames independently of
  // internal DKDS Unit attribute naming or temporary detached Page views.
  plotArea?.setAttribute?.('data-dkts-view','graph');
  workRegion=work;editorRegion=editor;plotRegion=plotArea;
  // Four independent DKDS PlotView subwindows, each with its own host controls.
  // Never synthesize measurement samples in an offline UI.
  plotsHeading=units.header.create(plotArea,{kind:'panel',
   variant:'content',title:t('绘图区'),meta:'',actionHost:true});
  plotsHeading.element?.setAttribute?.('data-dkts-workspace-heading','true');
  const frameTools=units.layout.create(plotsHeading.actions,{variant:'row-wrap',
   className:'dkts-plot-toolbar'});
  syncGraphSettings();
  layoutField=fsproField(frameTools,{kind:'select',label:t('图窗布局'),controlOnly:true,
    attributes:{'aria-label':'图窗布局','title':'图窗布局'},value:frameLayout,
   options:[{value:'1',label:t('单窗口')},{value:'2',label:t('双窗口')},
    {value:'4',label:t('四宫格')}],
   onChange:e=>saveGraphSetting(-1,'count',e.target.value)});
  const groupHost=units.layout.create(plotArea,{variant:'identity',
   className:'dkts-project-plot-group'});
  groupHost?.setAttribute?.('data-dkts-plot-group','four-independent-frames');
  frameGroup=units.plotGroup.create(groupHost,{columns:2,maxColumns:2,responsive:false,density:'compact'});
  historyHost=units.layout.create(plotArea,{variant:'identity',className:'dkts-history'});
  const historySplit=resizePanels(plotArea,historyHost,'history','y','history-height',
   tr('调整历史数据高度','Resize history'),{defaultSize:226,min:64,reserve:220,reverse:true});
  const frameTitles=[1,2,3,4].map(index=>tr('图窗 ','Plot ')+index);
  const graphUpdates=[];
    for(let index=0;index<4;index++){
   const graphic=units.panel.detached({variant:'plot-card',
    header:false,sizing:'fill'});
   frameCards.push(graphic.element);
   graphic.element?.setAttribute?.('data-dkts-plot-frame',String(index+1));
   const graphicHeader=units.header.create(graphic.body,{kind:'plot',
    variant:'plot',title:frameTitles[index],actionHost:true});
   graphicHeader.element?.setAttribute?.('data-dkts-plot-header',String(index+1));
   const frameActions=units.layout.create(graphicHeader.actions,{
    variant:'identity',className:'dkts-frame-actions'});
   const frameKind=units.action.create(frameActions,{
    id:'dkts-frame-kind-'+(index+1),label:()=>ICON_SPACER,
    title:tr('选择 X / Y 数据','Choose X / Y data'),
    menu:true,variant:'quiet',items:()=>frameOptions(state()).map(kind=>({
     id:'kind-'+kind,
     label:(frameKinds[index]===kind?'✓ ':'')+plotLabel(kind),
     onInvoke:()=>saveGraphSetting(index,'kind',kind)
    })).concat([{id:'kind-custom',label:(model.parseXyKind(frameKinds[index])&&!frameOptions(state()).includes(frameKinds[index])?'✓ '+plotLabel(frameKinds[index])+' · ':'')+tr('自选 X / Y…','Choose X / Y…'),
     onInvoke:()=>openAxisPicker(index,frameKind?.element)}])
   });
   const frameData=units.action.create(frameActions,{
    id:'dkts-frame-data-'+(index+1),
    label:()=>ICON_SPACER,title:tr('选择测试记录或导出原始 CSV','Choose a run or export original CSV'),
    menu:true,variant:'quiet',items:()=>frameDataMenu(index)
   });
   frameKind?.element?.setAttribute?.('data-dkts-icon-action','view');
   frameData?.element?.setAttribute?.('data-dkts-icon-action','data');
   graphUpdates.push(()=>{
    if(graphicHeader.title)graphicHeader.title.textContent=tr('图窗 ','Plot ')+(index+1);
    frameKind?.actionGroup?.update?.();
    frameData?.actionGroup?.update?.();
   });
   const plotHost=units.layout.create(graphic.body,{variant:'identity'});
   plotHost?.setAttribute?.('data-dkts-plot-host','true');
   framePlotHosts.push(plotHost);
   const rawHost=units.layout.create(graphic.body,{variant:'scroll-pane'});
   rawHost?.setAttribute?.('data-dkts-raw-host','true');
   frameTableHosts.push(rawHost);
   frameTableEmpty.push(units.emptyState.create(graphic.body,{className:'dkts-frame-raw-empty',
    message:tr('暂无可显示的数据','No data to display')}).element);
   frameTables.push(units.table.mount('dkts-frame-'+(index+1)+'-raw',rawHost,{
    variant:'standard',persistKey:'dkts-frame-'+(index+1)+'-raw',
    appearance:{density:'compact',stripe:'subtle'},columns:[],rows:[]}));
   const view=frameGroup.adoptPlot('dkts-4200a-frame-'+(index+1),graphic.element,{
    variant:'complete',title:frameTitles[index],plot:plotHost,
    header:graphicHeader.element,actionsHost:graphicHeader.actions,
    fileStem:'DKTS_4200A_frame_'+(index+1),images:true,exportImage:({format,fileStem})=>exportFrameImage(index,format,fileStem),copy:true,csv:()=>frameCsv(index),copyText:text=>copyFrameText(text),
    // Home plots use Core-owned available height, not a fixed 2.25:1 aspect
    // ratio that left a second empty-looking band below each plot on tablet.
    placements:['home','left','right','bottom','float','global'],stateVersion:'dkts-native-v5'});
   // Recreate only the scientific surface when this window changes axes.
   const instance=createFramePlot(index);
   plotViews.push(view);
   if(index===0){plotView=view;plot=instance;}
  }
  updateGraphLanguage=()=>{
   plotRegion?.setAttribute?.('lang',language);
   navigationSplit.handle.setAttribute('aria-label',tr('调整工程导航宽度','Resize project navigation'));
   templateSplit.handle.setAttribute('aria-label',tr('调整测试模板高度','Resize test templates'));
   historySplit.handle.setAttribute('aria-label',tr('调整历史数据高度','Resize history'));
   const s=state(),scope=scopeId(s);
   const owner=s.pages.find(page=>page.id===scope)||s.routines.find(routine=>routine.id===scope);
   if(plotsHeading.title)plotsHeading.title.textContent=owner?owner.name+' · '+t('绘图区'):t('绘图区');
   if(layoutField?.control){
    layoutField.control.setAttribute('aria-label',t('图窗布局'));
    layoutField.control.title=t('图窗布局');
    for(const [i,key] of ['单窗口','双窗口','四宫格'].entries())
     if(layoutField.control.options?.[i])layoutField.control.options[i].text=t(key);
   }
   for(const update of graphUpdates)update();
   refreshRawTables();
   for(const plot of plots)plot?.requestRender?.('language');
  };
  updateGraphLanguage();
  applyFrameLayout();
  refreshRawTables();
  wb.compose({primary:{id:'main',label:t('测试工程'),
   presentationRole:'scientific-primary',scroll:'safe',
   titlePolicy:'host-only',mainNode:workspace},primes:[],subs:[]});
  ctx.ui.topWorkspace.register({id:ACTIVITY,activity:ACTIVITY,
   label:'4200A',icon:'▦',layout:{mode:'native',
    root:{selector:'#'+PAGE+' .dkds-plugin-workspace'},
    primary:{id:'main',role:'analysis-primary',
     presentationRole:'scientific-primary',priority:100,collapsible:false},
    prime:[],sub:[]}});
  const off=ctx.events?.on?.('data:artifacts-changed',refreshData);
  const offProjectRestore=store.subscribe?.((_,meta)=>{
   if(!['project-restore','project-reset','undo','redo'].includes(meta?.reason))return;
   for(const drafts of [dcDrafts,timeDrafts,timingDrafts,fieldIssues,segmentDrafts])drafts.clear();
   sweepIssue=null;
   editorPlan=null;
   render();
  });
  const restoreProjectResults=()=>ctx.ui.dom?.frame?.(()=>{
   aiWorkflow.flush();
   measurementRuntime.flushPendingResults();
  });
  window.addEventListener?.('dkds:project-changed',restoreProjectResults);
  window.addEventListener?.('resize',updateEditorLayout);
  window.addEventListener?.('resize',applyFrameLayout);
  // Workspace recovery (R-20261201-006): an unsaved DKDS project lives only in
  // memory, so keep the DKTS state and the raw input of each publication in
  // IndexedDB and restore them when the app starts on a fresh project.
  const recoveryModule=ctx.modules.require('workspaceRecovery');
  const recoveryStorage=recoveryModule?.indexedDbStorage?.(globalThis.indexedDB);
  recovery=recoveryStorage?recoveryModule.create(recoveryStorage):null;
  const recoveryLog=error=>console.warn('DKTS recovery',error);
  const dktsArtifactIds=()=>(ctx.data.artifacts.listMetadata?.()||[]).map(row=>String(row?.id||'')).filter(id=>id.startsWith('dkts:kxci:'));
  const freshWorkspace=()=>JSON.stringify(state())===JSON.stringify(model.validate(model.initial()))&&!dktsArtifactIds().length;
  function saveRecoverySnapshot(){
   if(!recovery||!recoveryReady)return;
   // An empty new project (fresh launch, "+" tab) must not replace the last
   // unsaved work in the snapshot.
   if(freshWorkspace())return;
   recovery.saveSnapshot({state:state(),artifactIds:dktsArtifactIds()}).then(()=>recovery.prune()).catch(recoveryLog);
  }
  function scheduleRecoverySave(){
   if(!recovery||!recoveryReady)return;
   cancelRecoverySave?.();
   cancelRecoverySave=ctx.ui.dom?.timeout?.(()=>{cancelRecoverySave=null;saveRecoverySnapshot();},800)||null;
   if(!cancelRecoverySave)saveRecoverySnapshot();
  }
  function recordPublication({result,published,kind}){
   if(!recovery)return;
   const artifactIds=(published?.artifacts||[published]).map(item=>item?.artifactId).filter(Boolean);
   recovery.savePublication({runId:String(result?.runId||''),kind,artifactIds,result}).then(saveRecoverySnapshot).catch(recoveryLog);
  }
  async function restoreWorkspace(){
   if(!recovery)return;
   try{
    const fresh=freshWorkspace();
    const saved=fresh?await recovery.load():null;
    if(saved){
     let runs=0;
     for(const run of saved.runs){
      try{(run.kind==='sequence'?measurementData.publishSequence:measurementData.publishRun)(ctx,run.result);runs++;}
      catch(error){recoveryLog(error);}
     }
     const restored=model.validate(saved.state);
     store.patch(restored);ctx.project.capture?.();
     render();refreshData();
     ctx.status.set(tr('已恢复上次未保存的工程：','Restored the last unsaved project: ')+restored.pages.length+
      tr(' 个测试页，',' tests, ')+runs+tr(' 条测量记录。',' measurement records.'));
    }
    recoveryReady=true;
   }catch(error){
    // Leave recoveryReady false: never overwrite a snapshot we could not read.
    recoveryLog(error);
    ctx.status.set(tr('工程恢复数据读取失败，本次不会覆盖：','Recovery data unreadable; it will not be overwritten: ')+String(error?.message||error));
   }
  }
  function patchStore(value){store.patch(value);scheduleRecoverySave();}
  window.addEventListener?.('dkds:project-changed',()=>scheduleRecoverySave());
  render();refreshData();
  void restoreWorkspace();
  function showOfflineStatus(){ctx.status.set(tr('DK Test Studio · 4200A 离线','DK Test Studio · 4200A offline'));}
  const isInstrumentSession=(session,saved)=>session&&!session.owner&&
   (Number(session.settings.port)===1225||
    (saved.host&&sameHost(session.settings.host,saved.host)&&Number(session.settings.port)===Number(saved.port)));
  const offTcp=ctx.events?.on?.('communication:interactive-tcp',({event,session})=>{
   if(event==='opened'&&isInstrumentSession(session,connectionSettings.get()))void updateInstrument({session});
   if(event==='disconnect-requested'&&session?.owner===manifest.id)void disconnectInstrument();
  });
  const stopConnectionCheck=ctx.ui.dom?.interval?.(()=>{
   if(instrumentIdle()&&!runConfirmationPending)void measurementRuntime.checkConnection();
  },15000);
  // In-app plugin updates. GitHub Pages serves the channel with CORS (release
  // asset downloads do not), see tools/publish-plugin-channel.cjs. Nothing is
  // installed without confirmation, and never during a measurement.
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
    pluginUpdate=available;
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
   pluginUpdate=null;pluginUpdatePrefs.set({dismissed:''});
   ctx.status.set(tr('DKTS 插件 v','DKTS plugin v')+version+tr(' 已由 ',' installed by ')+(source||'automation')+tr(' 安装，重启后生效','; restart to use it'));
   return {ok:true,id:manifest.id,previousVersion:manifest.version,installedVersion:version,
    requiresRestart:result?.requiresRestart!==false,installationKind:result?.installationKind||null};
  }
  async function installPluginUpdate(info){
   const install=assertPluginInstallAllowed();
   const pkg=await fetchChannelPackage(info);
   await install(pkg,{enable:true});
   pluginUpdate=null;pluginUpdatePrefs.set({dismissed:''});
   ctx.status.set(tr('DKTS 插件 v','DKTS plugin v')+info.version+tr(' 已安装，重启 DKTS 后生效',' installed; restart DKTS to use it'));
   await ctx.ui.dialogs.alert({title:tr('插件更新已安装','Plugin update installed'),
    message:tr('请重启 DKTS，v','Restart DKTS to start v')+info.version+tr(' 将在重启后启用。',' after restart.')});
  }
  const pluginUpdatesEnabled=typeof fetch==='function'&&typeof pluginInstaller()==='function';
  const cancelFirstPluginCheck=pluginUpdatesEnabled?ctx.ui.dom?.timeout?.(()=>void checkPluginUpdate(),8000):null;
  const stopPluginUpdateCheck=pluginUpdatesEnabled?ctx.ui.dom?.interval?.(()=>{if(instrumentIdle())void checkPluginUpdate();},30*60*1000):null;
  async function restoreInstrument(){
   try{
    const session=await measurementRuntime.currentTcp(),saved=connectionSettings.get();
    if(isInstrumentSession(session,saved))await updateInstrument({session});
    else if(!session&&saved.host&&saved.autoReconnect)await updateInstrument({settings:saved});
    else if(instrumentIdle()&&measurementRuntime.status().connection.phase==='disconnected')showOfflineStatus();
   }catch(error){ctx.status.set(String(error.message||error));}
  }
  function beforeUnload(event){
   const {run,saving,shutdownUnknown}=measurementRuntime.status();
   if(!run.running&&!saving&&!shutdownUnknown)return;
   measurementRuntime.stop();
   event.preventDefault();
   event.returnValue='';
  }
  function prepareToExit(event){
   event.detail?.waitUntil?.(measurementRuntime.prepareToClose());
  }
  window.addEventListener?.('beforeunload',beforeUnload);
  window.addEventListener?.('dkts:prepare-to-close',prepareToExit);
  if(measurementRuntime.status().shutdownUnknown)ctx.status.set(shutdownWarning());
  else void restoreInstrument();
  return {async deactivate(){
   aiWorkflow.revoke();
   const safe=await measurementRuntime.dispose().catch(()=>false);
   if(!safe)ctx.status.set(shutdownWarning());
   window.removeEventListener?.('beforeunload',beforeUnload);
   window.removeEventListener?.('dkts:prepare-to-close',prepareToExit);
routineSettings?.close();closeTimeTimingTip();treeMenu?.dispose?.();projectSurface?.dispose();disposeTimePreview?.();window.removeEventListener?.('resize',updateEditorLayout);window.removeEventListener?.('resize',applyFrameLayout);
   pad?.close?.();portPopover?.close?.();portScanPopover?.close();smuIntegrationPopover?.close?.();off?.();offProjectRestore?.();offTcp?.();stopConnectionCheck?.();cancelFirstPluginCheck?.();stopPluginUpdateCheck?.();
   window.removeEventListener?.('dkds:project-changed',restoreProjectResults);
   for(const item of plots)item?.dispose?.();
   for(const item of plotViews)item?.dispose?.();
   for(const item of frameTables)item?.dispose?.();frameGroup?.dispose?.();wb?.dispose?.();}};
 });
})();

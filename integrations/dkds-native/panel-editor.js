(()=>{
 'use strict';
 // Page editor frame, tabs and port mapping.
 // Part of the 4200A workbench: see panel-context.js for "late", "app" and "ws".
 function attach({ctx,app,late,ws}){
  const {tr,t,popoverShouldSkip,popoverOpened,popoverClosed,fsproField,state,persist,refreshData,
   commitTransaction,renderTerminalBadge,plannedTimingDraft,renderTiming,closeTimeTimingTip,
   refreshParameterIssue,dcDraft,renderParameterControls,renderDc,timeDraft,renderTime,renderSweep,
   renderPageInfo,renderTargetPanel,renderStrategyPanel,render}=late;
  const {popoverWithBody,model,units,ACTIVITY,PAGE,measurementRuntime,PAGE_TABS,logicalNames}=app;
  Object.assign(app,{renderSharedPorts,mountParameterIssue,renderEditor,planSummary});
  // R-20261212-006: the plan check has one place, the last card of the editor, the same on every tab.
  // Parameter panels never carry issue lines or summaries; renderers write their summary here.
  function planSummary(){return ws.planSummary;}
  function mountPlanCheck(host){
   const panel=units.panel.create(host,{variant:'headed',title:tr('方案校验','Plan checks'),sizing:'content',className:'dkts-plan-check-panel'});
   const body=units.layout.create(panel.body,{variant:'identity',className:'dkts-plan-check'});
   mountParameterIssue(body);
   ws.planSummary=units.layout.create(body,{variant:'identity',className:'dkts-plan-summary'});
   return panel.element||null;
  }
  function renderSharedPorts(project){
   const logicals=['S','D','G','B'];
   const availablePorts=()=>{
    const inventory=measurementRuntime.status().connection.inventory;
    const hardware=inventory?(inventory.ports||ctx.modules.require('dkts-kxci').portCatalog(inventory))
     .filter(port=>['SMU','PMU'].includes(port.family)).map(port=>port.id):['SMU1','SMU2','SMU3','SMU4'];
    const offlinePmu=inventory?[]:[1,2,3,4].flatMap(card=>[1,2].map(channel=>'PMU'+card+'-'+channel));
    return {inventory,offlinePmu,resources:[...new Set(['None','GNDU',...hardware,...offlinePmu])]};
   };
   const {inventory,offlinePmu,resources}=availablePorts();
   const portOwner=()=>{
    const current=ctx.project?.current?.();
    return current?JSON.stringify([current.id,current.projectId??null]):null;
   };
   const renderedOwner=portOwner();
   function assertPortEditable(){
    const status=measurementRuntime.status();
    if(measurementRuntime.hotUpdateHeld()||status.run.running||status.closing||status.saving||status.shutdownUnknown||
       ws.instrumentBusy||ws.runConfirmationPending||ws.executionDialogOpen||ws.connectionDialogOpen)
     throw Error(tr('测试或仪器操作进行中，结束后再修改端口。','Finish the current test or instrument operation before editing ports.'));
   }
   const currentIssues=()=>ws.portRemapIssues?.owner===portOwner()?new Set(ws.portRemapIssues.roles):new Set();
   const updatedIssues=(issues,before,next,logical)=>{
    const rows=new Set([...issues].filter(key=>next.portMapping[key]==='None'));
    for(const key of logicals)if(key!==logical&&before.portMapping[key]!=='None'&&next.portMapping[key]==='None')rows.add(key);
    return rows;
   };
   const issueText=logical=>tr('原端口不适用，'+t(logicalNames[logical])+'已取消分配，请重新选择。',
    'The previous port is not eligible. '+t(logicalNames[logical])+' is unassigned; select another port.');
   const savePortIssues=issues=>{ws.portRemapIssues={owner:portOwner(),roles:[...issues]};};
   const reportPortIssues=issues=>{
    if(issues.size)ctx.status.set([...issues].map(issueText).join(' '));
   };
   const active=project.pages.find(page=>page.id===project.activeId);
   const bodyPmu=(active?.kind==='pulse'&&active.timing?.testMode==='sequence')||
    (active?.kind==='time'&&active.timing?.mode===model.TIME_PMU_MODE);
   const portOptions=(value,logical)=>[
    ...resources.filter(resource=>logical!=='B'||bodyPmu||!resource.startsWith('PMU')||resource===value).map(resource=>({value:resource,
     label:resource==='None'?t(resource):resource.replace(/^SMU(\d)$/,'SMU $1')})),
    ...(resources.includes(value)?[]:[{value,label:value+' · '+(inventory?
     tr('未检测到','Not detected'):tr('未核验','Unverified'))}])
   ];
   const changePort=(draft,logical,value)=>model.remapProjectPort(draft,logical,value,availablePorts().resources);
   const changeDesktopPort=(logical,value)=>{
    try{
     assertPortEditable();
     const before=state();
     if(portOwner()!==renderedOwner||JSON.stringify(before.portMapping)!==JSON.stringify(project.portMapping))
      throw Error(tr('工程配置已变化，请重新选择端口。','The project configuration changed. Select the port again.'));
     const next=changePort(before,logical,value);
     const issues=updatedIssues(currentIssues(),before,next,logical);
     savePortIssues(issues);
     persist(next);reportPortIssues(issues);
    }catch(error){ctx.status.set(tr('端口映射无效：','Invalid port mapping: ')+String(error.message||error));render();}
   };
   // Android WebView ignores field-sizing: reserve the selected text itself.
   const fitText=text=>'calc('+[...String(text||'')].reduce((sum,char)=>sum+(char.charCodeAt(0)>255?1.08:.68),0).toFixed(2)+'em + 36px)';
   const portLabel=logical=>t(logicalNames[logical])+' ('+logical+') '+t('端口');
   ws.terminalRegion=units.layout.create(ws.projectControls,{variant:'identity',className:'dkts-terminal-strip'});
   ws.terminalRegion?.setAttribute?.('data-dkts-terminal-strip','true');
   ws.terminalRegion?.setAttribute?.('data-dkts-project-ports','true');
   ws.terminalRegion?.setAttribute?.('aria-label',tr('工程共享端口映射','Project-wide port mapping'));
   // The port rows already center vertically. Request it from Core's accepted
   // place-items slot; the flex main axis/port contents and original gap stay unchanged.
   const centeredRow={variant:'row',geometry:{placeItems:'center'}};
   const terminalGroup=units.layout.create(ws.terminalRegion,{...centeredRow,className:'dkts-terminal-control-group'});
   const terminalToolbar=units.layout.create(terminalGroup,{...centeredRow,className:'dkts-terminal-toolbar'});
   terminalToolbar?.setAttribute?.('data-dkts-port-desktop','true');
   for(const logical of logicals){
    const resource=project.portMapping[logical],terminal=units.layout.create(terminalToolbar,{variant:'identity',className:'dkts-terminal-item'});
    const issue=resource==='None'&&currentIssues().has(logical);
    const tooltip=portLabel(logical)+(offlinePmu.includes(resource)?' · '+resource+' · '+tr('待核验','Unverified'):'')+(issue?' · '+issueText(logical):'');
    renderTerminalBadge(terminal,logical);
    const portField=fsproField(terminal,{kind:'select',label:t(logicalNames[logical])+' · '+logical,
     controlOnly:true,controlClassName:'dkts-terminal-field',value:resource,
     attributes:{'aria-label':portLabel(logical),title:tooltip,...(issue?{'aria-invalid':'true'}:{}),style:'min-width:'+fitText(portOptions(resource,logical).find(option=>option.value===resource)?.label)},
     options:portOptions(resource,logical),onChange:event=>changeDesktopPort(logical,event.target.value)});
    if(portField?.control){
     app.selectionFit(portField,'unbounded');
     units.layout.apply(portField.control,{variant:'identity',geometry:{flex:'none'}});
    }
   }
   let mobilePortAction=null;
   function openPortPopover(anchor){
    if(popoverShouldSkip('port',anchor,ws.portPopover))return;
    try{assertPortEditable();}catch(error){ctx.status.set(String(error.message||error));return;}
    ws.portPopover?.close?.();let draft=state(),draftIssues=currentIssues();
    const base=JSON.stringify(draft),owner=portOwner(),controls=new Map();
    const syncControls=()=>{
     for(const [key,control] of controls){
      control.value=draft.portMapping[key];
      if(draft.portMapping[key]==='None'&&draftIssues.has(key)){
       control.setAttribute('aria-invalid','true');control.setAttribute('title',issueText(key));
      }else{control.removeAttribute('aria-invalid');control.removeAttribute('title');}
     }
    };
    const assertCurrent=()=>{
     assertPortEditable();
     if(portOwner()!==owner||JSON.stringify(state())!==base)
      throw Error(tr('工程配置已变化，请重新打开端口映射。','The project configuration changed. Reopen the port map.'));
    };
    let stopLeave=null;
    const leave=()=>{if(!pop.element?.contains?.(document.activeElement))pop.close();};
    const pop=popoverWithBody(ws.workspace,{variant:'picker',title:t('Terminal 端口映射'),
     className:'dkts-dc-port-popover',role:'dialog',ariaLabel:tr('S、D、G、B 端口映射','S, D, G and B port mapping'),
     anchor,placement:'bottom-start',dismissOnOutside:true,offset:4,onClose:()=>{stopLeave?.();popoverClosed('port');if(ws.portPopover===pop)ws.portPopover=null;}},
     {display:'grid',gap:'12px',padding:'12px'});
    ws.portPopover=pop;popoverOpened('port',anchor);
    // Presses outside are handled by the Unit. Focus or the window leaving closes it too,
    // except while a native drop-down of this panel is open.
    stopLeave=ctx.ui.dom?.on?.(window,'blur',leave);
    pop.element?.addEventListener?.('focusout',event=>{
     if(event.relatedTarget&&!pop.element.contains(event.relatedTarget)&&ws.portPopover===pop)pop.close();
    });
    const form=units.layout.create(pop.body,{variant:'identity',className:'dkts-mobile-port-grid'});
    for(const logical of logicals){
     const resource=draft.portMapping[logical];
     const pair=units.layout.create(form,{variant:'identity',className:'dkts-port-map-row'});
     renderTerminalBadge(pair,logical);
     // Fill the grid track but preserve the select theme's existing maximum.
     const field=fsproField(pair,{kind:'select',label:false,value:resource,options:portOptions(resource,logical),
      attributes:{'aria-label':portLabel(logical)},onChange:event=>{try{
       assertCurrent();
       const next=changePort(draft,logical,event.target.value);
       draftIssues=updatedIssues(draftIssues,draft,next,logical);draft=next;
       syncControls();reportPortIssues(draftIssues);
      }catch(error){
       syncControls();ctx.status.set(tr('端口映射无效：','Invalid port mapping: ')+String(error.message||error));
      }}});
     if(field?.control)controls.set(logical,field.control);
     app.fieldInlineSize(field,'boundedFill');
    }
    syncControls();
    const actions=units.layout.create(form,{variant:'identity',className:'dkts-port-map-actions'});
    app.actionPresentation(units.action.create(actions,{id:'apply-port-map',label:t('应用'),variant:'primary',onInvoke:()=>{
     try{
      assertCurrent();const before=state(),available=availablePorts().resources;
      if(logicals.some(key=>before.portMapping[key]!==draft.portMapping[key]&&!available.includes(draft.portMapping[key])))
       throw Error(tr('可用端口已变化，请重新选择。','Available ports changed. Select again.'));
      const next=model.validate(draft),opened=ws.portPopover;
      savePortIssues(draftIssues);ws.portPopover=null;opened?.close?.();
      persist(next);reportPortIssues(draftIssues);
     }catch(error){ctx.status.set(tr('端口映射无效：','Invalid port mapping: ')+String(error.message||error));}
    }}),'stretch');
    app.actionPresentation(units.action.create(actions,{id:'cancel-port-map',label:t('取消'),variant:'quiet',
     onInvoke:()=>{pop.close();if(ws.portPopover===pop)ws.portPopover=null;}}),'stretch');
    return pop;
   }
   mobilePortAction=units.action.create(terminalGroup,{id:'mobile-port-map',label:tr('映射','Port map'),
    title:tr('配置 S、D、G、B 端口','Configure S, D, G and B ports'),variant:'secondary',
    onInvoke:()=>openPortPopover(mobilePortAction?.element)});
   mobilePortAction?.element?.setAttribute?.('data-dkts-port-mobile','true');
   ctx.ui.parts.fitOrFold(ws.terminalRegion,{full:terminalToolbar,folded:mobilePortAction?.element});
  }
  // R-20261209-004: the issue line says what is wrong, how to fix it, and jumps to the setting.
  function mountParameterIssue(host){
   const box=units.layout.create(host,{variant:'identity',className:'dkts-parameter-issue-box'});
   ws.parameterStatus=units.note.create(box,{variant:'warning',className:'dkts-parameter-issue',text:''});
   ws.parameterStatus?.setAttribute?.('id','dkts-parameter-issue');
   ws.parameterStatus?.setAttribute?.('aria-live','polite');
   ws.parameterIssueBox=box;
   ws.parameterJump=units.action.create(box,{id:'dkts-parameter-jump',label:tr('跳到该设置','Go to setting'),variant:'secondary',direct:true,
    className:'dkts-parameter-jump',onInvoke:()=>app.jumpToParameter?.(ws.parameterIssuePath)})?.element||null;
   if(ws.parameterJump)ws.parameterJump.hidden=true;
   if(box)box.hidden=true;
  }
  const modeGuidance=Object.freeze({
   'pmu-smu-hybrid':[
    ['段后回读','Post-burst read'],
    ['G / B：PMU 输出一整段波形 → D：SMU 重新加读偏置并读 Id、Vd。','G / B: PMU completes the waveform → D: SMU reapplies read bias and reads Id, Vd.'],
    ['适合写入后读取，不是在脉冲平台中读取。','For a read after writing, not during the pulse plateau.']],
   'pmu-smu-interleave':[
    ['交错扫描','Interleaved scan'],
    ['每一点：G / B 的 PMU 脉冲 → 结束 → D 的 SMU 读数 → 下一点。','Each point: G / B PMU pulse → finish → D SMU read → next point.'],
    ['在扫描表内设定 G、B、D 的起点与终点；相同起止值表示固定偏置。','Set G, B and D start/stop values. Equal endpoints hold a fixed bias.']],
   'pmu-smu-corun':[
    ['并行采集（实验）','Concurrent acquisition (experimental)'],
    ['G / B：双通道 PMU 波形；D：独立 SMU 在波形期间按自己的时间节奏读取。','G / B: dual-channel PMU waveform; D: independent SMU reads on its own cadence during the waveform.'],
    ['在扫描页设置波形和 D 偏置，在目标页设置 SMU 读取节奏。PMU 与 SMU 的时间轴独立，不假定完全同步。','Configure waveform and D bias in Scan; configure SMU cadence in Target. PMU and SMU keep independent clocks.']]
  });
  function renderModeGuide(host,p){
   if(model.isMixedTimelineTemplate?.(model.templateOf(p)))return;
   const guide=modeGuidance[p.template];if(!guide)return;
   const panel=units.panel.create(host,{variant:'headed',title:tr(...guide[0]),sizing:'content',className:'dkts-mode-guide'});
   units.note.create(panel.body,{variant:'meta',text:tr(...guide[1])});
   units.note.create(panel.body,{variant:'meta',text:tr(...guide[2])});
  }
  function renderEditor(p,s){
   closeTimeTimingTip();
   ws.disposeTimePreview?.();
   ws.disposeTimePreview=null;
   ws.editorPageId=p.id;
   ws.editorPlan=p.kind==='dc'?{id:p.id,draft:dcDraft(p)}:p.kind==='time'?{id:p.id,draft:timeDraft(p)}:
    p.timing?{id:p.id,draft:plannedTimingDraft(p)}:null;
   ws.parameterStatus=null;
   ws.parameterOutputs=null;
   // Every test has exactly the same three editor tabs. A stress test puts
   // its stress schedule inside Scan, and page metadata lives in Strategy.
   const tabs=PAGE_TABS;
   if(ws.editorSection==='info')ws.editorSection='strategy';
   if(ws.editorSection==='stress'||!tabs.some(([id])=>id===ws.editorSection))ws.editorSection='sweep';
   ws.editorTabs.replaceChildren();
   ws.editor?.setAttribute?.('data-dkts-editor-kind',p.kind);
   // R-20261210-030: DC and pulse pages use the time sweep's editor frame (tabs, margins, top row).
   ws.editor?.setAttribute?.('data-dkts-iv-editor','false');
   ws.editor?.setAttribute?.('aria-label',p.name);
   function selectTab(id){
    if(!tabs.some(row=>row[0]===id)||id===ws.editorSection)return;
    const scroll=ws.parameters.scrollTop;
    ws.editorSection=id;
    render();
    ws.parameters.scrollTop=0;
    if(scroll)ws.editorTabs.scrollIntoView?.({block:'nearest'});
    ws.editorTabs.querySelector?.('[aria-selected="true"]')?.focus?.({preventScroll:true});
   }
   const tabBar=units.tabs.create(ws.editorTabs,{variant:'compact',className:'dkts-tab-bar',value:ws.editorSection,
    tabsClassName:'dkts-fspro-tablist',items:tabs.map(([id,label])=>({
     id,label:t(label),selected:id===ws.editorSection,onClick:()=>selectTab(id)
    })),onChange:selectTab});
   if(tabBar?.element){
    units.layout.apply(tabBar.element,{variant:'identity',geometry:{flex:'0 0 auto',width:'auto'}});
    units.tabs.chrome(tabBar,{minHeightPx:37,focusUnderlineOffsetPx:4});
   }
   renderParameterControls(ws.editorTabs,p);
   ws.parameters.replaceChildren();
   ws.planSummary=null;
   const checkPanel=mountPlanCheck(ws.parameters);
   // R-20261209-043: notices go to the status bar; the plan check sits below the parameters, never on top.
   if(p.previousPortMapping&&Object.keys(s.portMapping).some(key=>p.previousPortMapping[key]!==s.portMapping[key]))
    ctx.status.set(tr(
     '此测试已改用工程共享端口。运行前请核对原映射与当前接线。','This test now uses the shared mapping. Check the original mapping against the wiring before running.')+
     ' '+Object.entries(p.previousPortMapping).map(([key,value])=>key+' '+value).join(' · '));
   if(ws.editorSection==='sweep')renderModeGuide(ws.parameters,p);
   if(p.kind==='dc')renderDc(ws.parameters,p,s);
   else if(p.kind==='time')renderTime(ws.parameters,p);
   else if(p.timing)renderTiming(ws.parameters,p);
   else if(ws.editorSection==='sweep')renderSweep(ws.parameters,p,s);
   else if(ws.editorSection==='target')renderTargetPanel(ws.parameters,p);
   else if(ws.editorSection==='strategy')renderStrategyPanel(ws.parameters,p);
   if(ws.editorSection==='strategy')renderPageInfo(ws.parameters,p,s);
   if(checkPanel)ws.parameters.appendChild(checkPanel);
   refreshParameterIssue(p);
  }
  ctx.ui.activities.add({id:ACTIVITY,label:'4200A',contextLabel:'DK Test Studio',icon:'▦',
   order:82,primary:true,openMode:'window',artifactHydration:'live',
   onActivate:()=>{ctx.workspace.openPage(PAGE);refreshData();}});
 }
 window.DKDSPluginModules.define('com.dkts.keithley-4200','editorPanel',Object.freeze({attach}),{replace:true});
})();

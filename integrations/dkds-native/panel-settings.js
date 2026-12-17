(()=>{
 'use strict';
 // General page settings: ports, target, strategy, limits, variables.
 // Part of the 4200A workbench: see panel-context.js for "late", "app" and "ws".
 function attach({ctx,app,late,ws}){
  const {tr,t,fsproField,state,commitTransaction,change,changeSweep,scalarField,numericField,validatedField,
   terminalPeaks,currentRanges,rangeChoices,terminalChoice,speedOptions,isSmu,renderSweepAxis,
   renderTerminalBadge,renderTerminalCaption}=late;
  const {model,units,newTestKinds,fieldIssues,measurementRuntime,logicalNames}=app;
  Object.assign(app,{renderSweep,renderPageInfo,renderTargetPanel,renderStrategyPanel,renderVariablesPanel});
  function renderSweep(host,p,s){
   const cv=p.kind==='cv';
   if(!cv&&!['iv','transfer','output'].includes(p.kind)){
    units.note.create(host,{variant:'warning',
     text:tr('此测试类型的专用波形编辑器尚未接入。','The waveform editor is unavailable for this test type.')});
    return;
   }
   const input=units.panel.create(host,{variant:'headed',title:cv?
    tr('C–V 偏压计划','C–V bias plan'):tr('输入设置','Input settings'),
    sizing:'content',className:'dkts-input-settings',actionHost:true});
   // Unit stage 3: the settings body stacks its groups through public Layout geometry.
   if(input.body)units.layout.apply(input.body,{variant:'identity',geometry:{display:'flex',flexDirection:'column',gap:'8px'}});
   app.panelBodyBox(input.body,{paddingPx:[9,10]});
   if(cv)units.note.create(input.body,{variant:'meta',text:tr(
    '仅用于离线合成。端子表示偏压轴，不代表已连接 CVU，也不会采集实测电容。',
    'Synthetic only. Terminals define bias axes, not a CVU connection. No capacitance is measured.')});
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
   if(!cv)renderLimitsPanel(options,p);
   renderVariablesPanel(options,p);
   renderAssociateSpecPanel(options,p,s);
   if(!cv)renderTerminalSettings(host,p);
  }
  function renderTerminalSettings(host,p){
   const visible=model.visible(p).filter(isSmu);
   const panel=units.panel.create(host,{variant:'headed',title:t('Terminal Settings'),
    meta:'',sizing:'content',className:'dkts-terminal-settings'});
   app.panelBodyBox(panel.body,{paddingPx:[9,11]});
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
   app.panelBodyBox(panel.body,{paddingPx:[9,11]});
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
   app.panelBodyBox(panel.body,{paddingPx:[12,14,14]});
   if(p.kind==='cv')units.note.create(panel.body,{variant:'meta',text:tr(
    '以下为辅助目标。离线 C–V 回放输出的是合成电容 C（F），不是实测电流或电压。',
    'These are auxiliary targets. C–V replay reports synthetic C (F), not measured current or voltage.')});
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
   app.panelBodyBox(panel.body,{paddingPx:[12,14,14]});
   const grid=units.layout.create(panel.body,{variant:'form-grid-4',className:'dkts-strategy-grid'});
   if(p.kind==='cv')units.note.create(panel.body,{variant:'meta',text:tr(
    '扫描模式只作标记。需要回扫时，请在“扫描”页添加反向段。',
    'Sweep mode is a label. Add a reverse segment on the Sweep tab for a return sweep.')});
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
   app.panelBodyBox(panel.body,{paddingPx:[8,10]});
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
  function renderVariablesPanel(host,p,sizing='content',bodyGeometry){
   const panel=units.panel.create(host,{variant:'headed',title:t('Page Var'),meta:'',sizing,
    className:'dkts-variables-panel',actions:[{id:'add-var',label:'＋',title:t('新增页面变量'),variant:'quiet',
     onInvoke:()=>commitTransaction(()=>model.addVariable(state()))}]});
   if(bodyGeometry&&panel.body)units.layout.apply(panel.body,{variant:'identity',geometry:bodyGeometry});
   if(host?.classList?.contains?.('dkts-sweep-options'))
    app.panelBodyBox(panel.body,{paddingPx:[8,10]});
   app.scopedPanelHeader(panel,host);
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
   app.panelBodyBox(panel.body,{paddingPx:12});
   const label=tr('关联器件规格','Associate device specification');
   fsproField(panel.body,{kind:'select',label:false,value:p.associateSpecId||'',
    options:[{value:'',label:t('未关联')},...available.map(spec=>({value:spec.id,label:spec.name}))],
    attributes:{'aria-label':label},controlDataset:{dktsAssociateSpec:'true'},disabled:!available.length,
    dataset:available.length?{}:{dkdsTooltip:tr('可使用标题栏的＋规格新建。','Use ＋ Spec to add a device specification.')},

    onChange:event=>commitTransaction(()=>model.associateSpec(state(),event.target.value||null))});
  }
 }
 window.DKDSPluginModules.define('com.dkts.keithley-4200','settingsPanel',Object.freeze({attach}),{replace:true});
})();

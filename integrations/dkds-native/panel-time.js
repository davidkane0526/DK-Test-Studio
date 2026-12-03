(()=>{
 'use strict';
 // Time scan parameters and preview.
 // Part of the 4200A workbench: see panel-context.js for "late", "app" and "ws".
 function attach({ctx,app,late,ws}){
  const {tr,t,state,commitTransaction,scalarField,currentRanges,rangeChoices,isSmu,createPlanPlot,emptyPlanPlot,
   timeHelp,timeWaitHelp,reciprocal,renderSamplingField,renderArbTiming,dcLayout,dcPanel,updateEditorPlan,
   dcInput,dcSelect,redrawDc,mountParameterIssue}=late;
  const {model,units,timeDrafts,logicalNames}=app;
  Object.assign(app,{timeDraft,smuIntegrationPresets,terminalColor,renderTimeMode,renderTime});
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
   const tag=ws.workspace?.querySelector?.('[data-dkts-terminal-tone="'+terminal+'"]');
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
   const draft=ws.editorPlan.draft,settings=draft.settings,list=settings.mode==='native-list',native=settings.mode==='native-fixed';
   const surface=dcLayout(host,'dkts-dc-editor dkts-time-editor');
   surface?.setAttribute?.('data-dkts-time-editor',ws.editorSection);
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
   if(ws.editorSection==='sweep'){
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
     const removeSegment=units.action.create(line,{id:'remove-time-segment-'+index,label:'−',title:tr('删除时间段','Remove time segment'),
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
     ctx.ui.parts.markRowButton(removeSegment?.element,'remove');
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
   }else if(ws.editorSection==='target'){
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
     const removeEvent=action(row,'remove-time-event-'+index,'−',bySignal?tr('删除采集信号','Remove measured signal'):tr('删除测量事件','Remove measure event'),settings.events.length>1,
      ()=>{settings.events.splice(index,1);redrawDc();});
     ctx.ui.parts.markRowButton(removeEvent?.element,'remove');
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

  Object.assign(app,{timePageOutputs});
 }
 window.DKDSPluginModules.define('com.dkts.keithley-4200','timePanel',Object.freeze({attach}),{replace:true});
})();

(()=>{
 'use strict';
 // Time scan parameters and preview.
 // Part of the 4200A workbench: see panel-context.js for "late", "app" and "ws".
 function attach({ctx,app,late,ws}){
  const {tr,t,scalarField,fsproField,isSmu,createPlanPlot,emptyPlanPlot,
   timeHelp,reciprocal,renderSamplingField,renderArbTiming,dcLayout,dcPanel,updateEditorPlan,
   dcInput,dcSelect,redrawDc,mountParameterIssue,timingTableHeader}=late;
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
   return tag?window.getComputedStyle(tag).getPropertyValue('--dkds-tone').trim():undefined;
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
     axis:grid.pointsAxis?'point':grid.readings.length&&!grid.smuTimed?'estimated_wait_s':'planned_s',start:grid.starts[i],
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
   const keep=model.pulseOutputQuantities(timing.pmu);
   // R-20261210-025: both PMU terminals are read.
   const terminals=[timing.pmu.terminal,timing.pmu.biasPartner?.terminal].filter(Boolean).map(terminal=>terminal.toLowerCase());
   return [...terminals.flatMap(terminal=>[...(keep.I?['I'+terminal]:[]),...(keep.V?['V'+terminal]:[])]),...(keep.N?['Index']:[])].join(', ');
  };
  function renderTimeMode(host,settings,label=tr('方式','Mode')){
   const smu=settings.mode===model.SMU_TIMED_MODE;
   dcSelect(host,label,smu?'smu-bias':settings.mode,[
    {value:'smu-bias',label:tr('时间偏置 · SMU','Time bias · SMU')},
    {value:model.TIME_PMU_MODE,label:tr('分段脉冲 · PMU','Segmented pulse · PMU')},
    {value:'linear-step',label:tr('线性步进 · 计划','Linear Step Plan')}
   ],value=>{
    // R-20261209-031: each 方式 keeps its own settings.
    const next=model.switchTimeMode(settings,value==='smu-bias'?model.SMU_TIMED_MODE:value);
    for(const key of Object.keys(settings))if(!(key in next))delete settings[key];
    Object.assign(settings,next);
    redrawDc();
   },{key:'time-mode',path:'mode',size:'content'});
  }
  function renderTime(host,p){
   const draft=ws.editorPlan.draft,settings=draft.settings,timed=settings.mode===model.SMU_TIMED_MODE;
   const surface=dcLayout(host,'dkts-dc-editor dkts-time-editor');
   surface?.setAttribute?.('data-dkts-time-editor',ws.editorSection);
   if(settings.mode===model.TIME_PMU_MODE){
    const panel=(zh,en,target=surface,onHeader)=>dcLayout(dcPanel(target,tr(zh,en),'dkts-timing-panel',{onHeader}),'dkts-timing-fields');
    settings.pmu.rangeV='auto';
    renderArbTiming(surface,p,settings.pmu,(key,value)=>{
     settings.pmu[key]=value;
     updateEditorPlan('pmu.'+key);
    },panel,settings);
    return;
   }
   const smus=p.terminals.filter(term=>isSmu(term)&&(!timed||term.logical!=='B'));
   const terminalKeys=smus.map(term=>term.logical);
   const detailed=Boolean(draft.timeSegmentDetails);
   const pageIndex=Math.max(0,Math.min(Math.ceil(settings.segments.length/32)-1,draft.timeSegmentPage||0));
   const displayCells=[];
   surface?.style?.setProperty?.('--dkts-time-segment-fields',String(2+smus.length+(detailed?1:0)));
   let plot=null,plotData=emptyPlanPlot(),displayTerminals=[],status=null,segmentCount=null,samplePoints=null;
   const timeValue=value=>Number.isFinite(value)?String(Number(value.toPrecision(12))):'—';
   function refreshPlan(){
    let plan=null,grid=null;
    let output=null,context;
    try{
     output=model.resolveTimeBias(settings,terminalKeys);
     context=timed?{terminals:terminalKeys,ranges:model.smuTimedContext({...p,timing:output},resource=>app.measurementRuntime?.smuPreamp?.(resource)??null).ranges}:undefined;
     grid=model.timeGrid(output,context);
     plan=model.timedSummary('time',output,context);
    }catch{}
    for(const {cell,index,bank,key} of displayCells){
     const row=grid?.smuTimed?.segments[index];
     cell.value=key?output?.segments[index]?.[bank]?.[key]??'—':timed?String(row?.readings??'—'):
      grid?timeValue(Number(settings.segments[index].durationS)/Number(settings.switchStepS)):'—';
    }
    const mapped=settings.events.every(event=>smus.some(term=>term.logical===event.terminal));
    if(segmentCount)segmentCount.value=String(grid?.segmentCount??'—');
    if(samplePoints)samplePoints.value=String(grid?.samplePoints??'—');
    if(status){
     const timing=plan?.smuTimed;
     status.textContent=plan&&mapped?tr('单循环 ','Per cycle ')+timeValue(plan.durationS)+' s · '+(timing?timing.plc+' PLC · '+(timing.delayFactor<1?tr('快速稳定 · ','Short settling · '):''):'')+plan.cycles+
      tr(' 循环 · ',' cycles · ')+plan.points+tr(' 次计划读数',' planned event readings'):'';
     status.setAttribute('data-dkts-time-valid',String(Boolean(plan&&mapped)));
     status.hidden=!(plan&&mapped);
    }
    let previewGrid=null;
    try{previewGrid=output?model.timePreviewGrid(output,draft.previewAxis,context):null;}catch{}
    plotData=smuTimePlotData(output||settings,displayTerminals,plan?previewGrid:null);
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
    if(timed){
     renderSamplingField(controls,draft,[
      [tr('采样间隔 (s)','Sampling interval (s)'),'sampleStepS'],
      [tr('采样频率 (Hz)','Sampling rate (Hz)'),'sampleStepS']
     ],showRate=>showRate?reciprocal(settings.sampleStepS,1):settings.sampleStepS,(showRate,value)=>{
      settings.sampleStepS=showRate?reciprocal(value,1):value;
      updateEditorPlan('sampleStepS');
      refreshPlan();
     },{scientificRate:true});
    }else{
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
    samplePoints=dcInput(controls,tr('单周期总采样点','Total Time Points'),'—',null,{readOnly:true,key:'time-points'}).control;
    // R-20261211-007: each terminal's source mode (D · 漏极 输出, G · 栅极 输出) sits in the 时间扫描 · 单周期
    // row after the sampling fields, not in the Time Bias Table.
    const unitFor=key=>settings.sourceModes[key]==='current'?'A':'V';
    for(const term of smus){
     const key=term.logical;
     dcSelect(controls,key+' · '+t(logicalNames[key])+' '+tr('输出模式','Source mode'),settings.sourceModes[key],[
      {value:'voltage',label:tr('电压源 (V)','Voltage source (V)')},{value:'current',label:tr('电流源 (A)','Current source (A)')}
     ],value=>{
      if(value===settings.sourceModes[key])return;
      settings.sourceModes[key]=value;
      for(const [target,link] of Object.entries(settings.biasRelations||{}))
       if(target===key||link.source===key)link.formula='';
      redrawDc();
     },
     {key:'time-source-'+key,path:'sourceModes.'+key});
    }
    if(terminalKeys.length>1){
     const relations=dcLayout(oneCycle,'dkts-time-relations');
     const links=settings.biasRelations||{};
     for(const key of terminalKeys){
      const link=links[key],sources=terminalKeys.filter(source=>source!==key&&!links[source]);
      if(!link&&(!sources.length||Object.values(links).some(item=>item.source===key)))continue;
      const row=dcLayout(relations,'dkts-waveform-voltage-link');
      const label=key+' · '+tr('偏置关系','Bias relation')+' ('+unitFor(key)+')';
      const put=value=>{
       const next={...links};
       if(value)next[key]=value;else delete next[key];
       settings.biasRelations=next;redrawDc();
      };
      dcSelect(row,label,link?.source??'',[{value:'',label:tr('独立设定','Independent')},...sources.map(source=>({
       value:source,label:key+' = f('+source+' · '+unitFor(source)+')'
      }))],value=>put(value?{source:value,formula:unitFor(value)===unitFor(key)?'getx()':''}:null),
      {key:'time-relation-'+key,path:'biasRelations.'+key+'.source'});
      if(link){
       const formula=fsproField(row,{kind:'input',label:tr('函数','Function'),value:link.formula,
        attributes:{'data-dkts-parameter-path':'biasRelations.'+key+'.formula',placeholder:tr('填写函数','Enter function')},
        onChange:event=>put({...link,formula:event.target.value.trim()})});
       timeHelp(formula.label,label,tr('getx() 取 '+link.source+' 端设定值（'+unitFor(link.source)+'），结果作为 '+key+' 端设定值（'+unitFor(key)+'）。',
        'getx() takes the '+link.source+' setpoint ('+unitFor(link.source)+'). The result is the '+key+' setpoint ('+unitFor(key)+').'));
      }
     }
    }
    const repeat=dcPanel(input,tr('重复','Repeat'),'dkts-time-panel dkts-time-repeat');
    plannedText(dcLayout(repeat,'dkts-time-grid-fields'),settings,'cycles','循环次数','Cycles');
    const panels=dcLayout(surface,'dkts-time-workspace');
    const inputs=dcPanel(panels,tr('时间偏置表','Time Bias Table'),'dkts-time-panel dkts-time-inputs',{onHeader:actions=>
     timingTableHeader(actions,{showDetails:detailed,count:settings.segments.length,page:pageIndex,
      onToggle:()=>{draft.timeSegmentDetails=!detailed;redrawDc();},
      onPage:value=>{draft.timeSegmentPage=value;redrawDc();}})});
    if(timed&&smus.some(term=>settings.sourceModes[term.logical]==='current')){
     const sourceSettings=dcLayout(inputs,'dkts-time-source-modes');
     for(const term of smus.filter(term=>settings.sourceModes[term.logical]==='current'))plannedText(sourceSettings,settings.voltageLimitsV,term.logical,term.logical+' · '+tr('电压保护 (V)','Voltage compliance (V)'),term.logical+' · Voltage compliance (V)','voltageLimitsV.'+term.logical);
    }
    const table=dcLayout(inputs,'dkts-time-table');
    if(!smus.length)ctx.status.set(tr('请在工程顶栏分配 SMU 端子。','Assign an SMU terminal in the project toolbar.'));
    const head=dcLayout(table,'dkts-time-segment dkts-time-column-head');
    const detailLabel=timed?tr('读数点数','Read count'):tr('切换步数','Switching steps');
    for(const label of [tr('段','Index'),tr('起始 (s)','Start (s)'),tr('持续时间 (s)','Duration (s)'),
     ...(detailed?[detailLabel]:[]),...smus.map(term=>
     term.logical+' · '+t(logicalNames[term.logical])+' ('+unitFor(term.logical)+')')]){
     units.note.create(head,{variant:'meta',text:label});
    }
    const starts=[];
    function refreshStarts(){
     let start=0;
     for(const [index,segment] of settings.segments.entries()){
      const count=Number(segment.durationS),end=Number.isFinite(start)&&count>0?start+count:NaN;
      if(starts[index])starts[index].value=Number.isFinite(start)?String(Number(start.toPrecision(12))):'—';
      start=end;
     }
    }
    const first=pageIndex*32;
    for(let index=first;index<Math.min(first+32,settings.segments.length);index++){
     const segment=settings.segments[index];
     const line=dcLayout(table,'dkts-time-segment');
     line?.setAttribute?.('data-dkts-time-segment',String(index+1));
     units.note.create(line,{variant:'meta',text:String(index+1)});
     starts[index]=dcInput(line,tr('起始 (s)','Start (s)'),'0',null,{readOnly:true,key:'time-start'}).control;
     if(detailed){
      dcInput(line,tr('持续时间 (s)','Duration (s)'),segment.durationS,null,{readOnly:true});
      displayCells.push({cell:dcInput(line,detailLabel,'—',null,{readOnly:true}).control,index});
     }else plannedText(line,segment,'durationS','持续时间 (s)','Duration (s)','segments.'+index+'.durationS',refreshStarts);
     for(const terminal of smus){
      const key=terminal.logical,unit=unitFor(key),bank=unit==='A'?'currentBias':'bias';
      const label=key+' · '+t(logicalNames[key])+' ('+unit+')';
      if(detailed||settings.biasRelations?.[key]){
       const path=settings.biasRelations?.[key]?'biasRelations.'+key+'.formula':undefined;
       displayCells.push({cell:dcInput(line,label,'—',null,{readOnly:true,path}).control,index,bank,key});
      }else plannedText(line,segment[bank],key,label,label,'segments.'+index+'.'+bank+'.'+key);
     }
     if(detailed)continue;
     const removeSegment=units.action.create(line,{id:'remove-time-segment-'+index,label:'−',title:tr('删除时间段','Remove time segment'),
      variant:'secondary',direct:true,enabled:settings.segments.length>1,onInvoke:()=>{
       settings.segments.splice(index,1);
       redrawDc();
      }});
     ctx.ui.parts.markRowButton(removeSegment?.element,'remove');
    }
    refreshStarts();
    if(!detailed)units.action.create(inputs,{id:'add-time-segment',label:'＋ '+tr('新增时间段','Add time segment'),
     variant:'secondary',direct:true,enabled:settings.segments.length<64,onInvoke:()=>{
      const last=settings.segments.at(-1);
      draft.timeSegmentPage=Math.floor(settings.segments.length/32);
      settings.segments.push({...last,bias:{...last.bias},currentBias:{...last.currentBias}});
      redrawDc();
      late.focusParameter('segments.'+(settings.segments.length-1)+'.durationS');
     }});
    const unitsUsed=[...new Set(smus.map(term=>unitFor(term.logical)))];
    const displayUnit=unitsUsed.includes(draft.previewUnit)?draft.previewUnit:unitsUsed[0]||'V';
    displayTerminals=smus.filter(term=>unitFor(term.logical)===displayUnit);
    const axisTitle=tr('时间 (s)','Time (s)');
    plot=createPlanPlot(panels,p,tr('计划时序预览','Planned timing'),
     axisTitle,displayUnit==='A'?tr('计划偏置 (A)','Planned bias (A)'):tr('计划偏置 (V)','Planned bias (V)'),()=>plotData,()=>[
      ...unitsUsed.map(unit=>({id:'dkts-plan-unit-'+unit,label:(displayUnit===unit?'✓ ':'')+(unit==='A'?tr('电流 (A)','Current (A)'):tr('电压 (V)','Voltage (V)')),
       onInvoke:()=>{draft.previewUnit=unit;redrawDc();}}))
     ]);
   }else if(ws.editorSection==='target'){
    const bySignal=timed;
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
     }
     const removeEvent=action(row,'remove-time-event-'+index,'−',bySignal?tr('删除采集信号','Remove measured signal'):tr('删除测量事件','Remove measure event'),settings.events.length>1,
      ()=>{settings.events.splice(index,1);redrawDc();});
     ctx.ui.parts.markRowButton(removeEvent?.element,'remove');
    }
    const addLabel=bySignal?tr('新增采集信号','Add signal'):tr('新增测量事件','Add measure event');
    action(target,'add-time-event','＋ '+addLabel,addLabel,settings.events.length<(bySignal?Math.min(6,smus.length*2):16),
     ()=>{if(bySignal){const candidates=smus.flatMap(term=>['Current','Voltage'].map(quantity=>({terminal:term.logical,quantity})));const next=candidates.find(c=>!settings.events.some(e=>e.terminal===c.terminal&&e.quantity===c.quantity));if(!next)return;settings.events.push({...settings.events[0],...next});}else settings.events.push({...settings.events.at(-1)});redrawDc();});
   }else{
    const strategy=dcPanel(surface,tr('测试策略','Measurement strategy'),'dkts-time-panel');
    const controls=dcLayout(strategy,'dkts-dc-strategy-fields');
    const presets=[{value:'instrument',label:timed?tr('自动（按段时长）','Auto (fits the segments)'):tr('计划默认','Planning default')},...smuIntegrationPresets()];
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

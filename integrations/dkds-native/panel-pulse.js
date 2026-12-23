(()=>{
 'use strict';
 // Pulse I-V parameters and timing.
 // Part of the 4200A workbench: see panel-context.js for "late", "app" and "ws".
 function attach({ctx,app,late,ws}){
  const {tr,t,fsproField,state,scalarField,validatedField,sweepSegmentActions,nextSweepSegment,insertSweepSegment,editSweepSegment,focusParameter,orientStepInput,parameterInput,timeHelp,formatSi,
   renderArbTiming,renderMixedTiming,dcLayout,dcPanel,planMessage,updateEditorPlan,dcInput,dcSelect,redrawDc,renderDcLimitTable,
   render,mountParameterIssue,createPlanPlot,emptyPlanPlot,terminalColor,formatSampleRate}=late;
  const {model,units,timingDrafts,hardware,measurementRuntime,logicalNames}=app;
  Object.assign(app,{pulsePort,pulseCaptureChecks,pulseCompatibility,plannedTimingDraft,terminalInputRow,dualSweepBox,
   renderTiming});
  function pulsePort(page,values){
   const mapped=page.terminals.find(term=>term.logical===values.terminal)?.resource||'None';
   const resource=page.kind==='pulse'||values.testMode==='bias-steps'||page.kind==='retention'&&values.readType!=='legacy'&&values.instrument==='pmu'?measurementRuntime.resolvePulsePort(mapped,values.channel):mapped;
   const connection=measurementRuntime.status().connection,inventory=connection.inventory;
   const match=/^(SMU|PMU)([1-9])(?:-([12]))?$/.exec(resource);
   const slot=inventory?.slots?.find(row=>row.family===match?.[1]&&row.channel===Number(match?.[2]));
   const pmuVerified=connection.phase==='connected'&&!connection.inventoryError&&!connection.inventoryPending&&
    slot?.family==='PMU'&&slot.physicalIdentityVerified===true&&slot.ratingsVerified===true;
   const withRpm=slot?.rpmChannels?.includes(Number(match?.[3]||values.channel))===true;
   return {resource,match,slot,pmuVerified,withRpm};
  }
  const captureBudget=(result,rate)=>hardware.getPmuCaptureBudget((result.captureWindowS??result.windowS)*(result.totalSweepPoints||result.points)*result.pulseCount,
   result.shortestWindowS??result.captureWindowS??result.windowS,rate,{pulseCount:result.pulseCount,sweepPoints:result.points,stepPoints:result.secondary?.points||1});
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
    return tr('周期、平顶或边沿不满足所选 PMU 电压量程的 KXCI 时序限制。',
     'Period, flat top or transitions exceed the KXCI limits for this PMU range.');
   if(budget.kxciBoundaryStatus!=='within-published-range')
    return tr('采样率和测量窗口达到或超出 KXCI 每通道点数边界。','Rate and measure windows reach or exceed the KXCI per-channel point limit.');
   return '';
  }
  function plannedTimingDraft(p){
   // The timing table is saved with every edit, and a port change may rewrite what follows from it.
   if(!timingDrafts.has(p.id)||p.timing.steps)timingDrafts.set(p.id,{settings:JSON.parse(JSON.stringify(p.timing))});
   return timingDrafts.get(p.id);
  }
  function terminalInputRow(host,logical,resource){
   const band=dcLayout(host,'dkts-dc-terminal');
   const identity=dcLayout(band,'dkts-dc-terminal-id');
   const resourceText=resource==='None'?t('None'):resource.replace(/^SMU(\d)$/,'SMU $1');
   // R-20261211-002: on a host with Core display fields, [D] 漏 极 is one: it has the label row (● SMU 1),
   // height, radius and border of the selects beside it, so it lines up with them by construction.
   if(ctx.ui.parts.createDisplayField){
    const head=dcLayout(identity,'dkts-dc-terminal-head');
    const field=ctx.ui.parts.createDisplayField(units,head,{label:resourceText,className:'dkts-native-field dkts-dc-terminal-field'});
    // R-20261217-017: an editor field keeps its rows at the top; Core writes that geometry.
    if(field?.element)units.layout.apply(field.element,{variant:'identity',geometry:{alignContent:'start'}});
    app.fieldPresentation?.(head,field,{leadingDisplay:true});
    const dot=units.note.create(field.labelRow||head,{variant:'meta',className:'dkts-dc-terminal-dot',text:''});
    dot?.setAttribute?.('data-dkts-terminal-tone',logical);
    if(field.labelRow&&dot)field.labelRow.prepend(dot);
    units.note.create(field.control,{variant:'meta',className:'dkts-terminal-badge dkts-dc-terminal-symbol',text:logical})
     ?.setAttribute?.('data-dkts-terminal-tone',logical);
    units.note.create(field.control,{variant:'meta',className:'dkts-dc-terminal-name',text:spacedName(t(logicalNames[logical]))});
    const settings=dcLayout(band,'dkts-dc-terminal-modes');
    const modeFields=dcLayout(settings,'dkts-dc-mode-fields');
    const segments=dcLayout(band,'dkts-dc-segments');
    return {band,identity,settings,modeFields,segments};
   }
   // Older hosts: R-20261210-028: a narrow column of three equal-width rows: ● resource, [D] name, 参考 | S.
   const labelRow=dcLayout(identity,'dkts-dc-terminal-label');
   const resourceLine=dcLayout(labelRow,'dkts-dc-terminal-resource-line');
   units.note.create(resourceLine,{variant:'meta',className:'dkts-dc-terminal-dot',text:''})
    ?.setAttribute?.('data-dkts-terminal-tone',logical);
   units.note.create(resourceLine,{variant:'meta',className:'dkts-dc-terminal-resource',
    text:resourceText});
   const caption=dcLayout(labelRow,'dkts-dc-terminal-caption');
   units.note.create(caption,{variant:'meta',className:'dkts-terminal-badge dkts-dc-terminal-symbol',text:logical})
    ?.setAttribute?.('data-dkts-terminal-tone',logical);
   units.note.create(caption,{variant:'meta',className:'dkts-dc-terminal-name',text:spacedName(t(logicalNames[logical]))});
   const settings=dcLayout(band,'dkts-dc-terminal-modes');
   const modeFields=dcLayout(settings,'dkts-dc-mode-fields');
   const segments=dcLayout(band,'dkts-dc-segments');
   return {band,identity,settings,modeFields,segments};
  }
  // R-20261210-029: a two-character Chinese name reads 「漏 极」 in the terminal block.
  const spacedName=name=>/^[\u4e00-\u9fff]{2}$/.test(name)?name[0]+' '+name[1]:name;
  // R-20261209-004/006: the 「双向扫描」 box of every Xsweep and Psweep row, beside its scan-role select.
  // R-20261210-007: sweep direction is a dropdown like the role select beside it: one way, both ways,
  // or a bipolar cycle (s→e, e→−e, −e→s). Only a single segment can turn; with more it is greyed out.
  function dualSweepBox(host,{value,path,onChange,disabled=false,blockedTip=''}){
   const field=dcSelect(host,false,disabled?'forward':value||'forward',[
    {value:'forward',label:tr('单向扫描','One way')},
    {value:'forward-reverse',label:tr('双向扫描','Dual sweep')},
    {value:'bipolar',label:tr('正负循环','Bipolar cycle')}],next=>onChange(next),
    {key:'sweep-direction-'+path,path,disabled,ariaLabel:tr('扫描方向','Sweep direction'),className:'dkts-dc-dual-sweep'});
   // R-20261209-007: no hover note; only a blocked field says why.
   if(blockedTip)(field?.element||field?.control)?.setAttribute?.('data-dkds-tooltip',blockedTip);
   return field;
  }
  function pulseSourceMode(host,logical,ground,key){
   const value=ground?'common':'voltage',label=tr('模式','Mode');
   const field=dcSelect(host,label,value,[{value,label:ground?'Common':'Voltage'}],null,
    {key,terminal:logical,disabled:true});
   const help=ground?tr('GNDU 是公共地。','GNDU is the common ground.'):
    tr('当前 SMU 脉冲由 mpulse 输出电压并读取 V/I。','The current SMU pulse uses mpulse to source voltage and measure V/I.');
   timeHelp(field.label,label,help);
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
     // R-20261210-019: the scan-role cell like every other row; an SMU bias is a Condition.
     dcSelect(modeFields,false,'condition',[{value:'condition',label:'Condition'}],null,{key:'pulse-role-'+logical,terminal:logical,disabled:true,ariaLabel:logical+' '+tr('扫描角色','Scan role')});
     dcSelect(settings,tr('方法','Method'),'bias',[{value:'bias',label:tr('SMU 偏置','SMU bias')}],null,{key:'pulse-method-'+logical,terminal:logical,disabled:true});
     const fields=dcLayout(dcLayout(segments,'dkts-dc-primary'),'dkts-dc-segment-fields');
     const bias=validatedField(fields,tr('设定值 (V)','Value (V)'),term.bias,logical+'.bias',value=>model.edit(state(),logical,{bias:value}),{ariaLabel:logical+' '+tr('SMU 固定偏置 (V)','SMU fixed bias (V)')});
     validatedField(fields,tr('限流 (A)','Limit (A)'),term.compliance,logical+'.compliance',value=>model.edit(state(),logical,{compliance:value,complianceMode:'custom'}),{ariaLabel:logical+' '+tr('SMU 偏置限流 (A)','SMU bias limit (A)')});
     if(bias?.label)timeHelp(bias.label,tr('SMU 固定偏置','SMU fixed bias'),tr(
      '脉冲期间由该 SMU 保持此电压；0 V 时不输出。经 RPM 连接的 SMU（SMU1/SMU2）不能与 PMU 同时使用。',
      'This SMU holds the voltage during the pulse; 0 V leaves it idle. RPM-attached SMUs (SMU1/SMU2) cannot be used with the PMU at the same time.'));
     continue;
    }
    const ground=!config&&mapping==='GNDU',role=primary?'x':outer?config.role||'psweep':'off';
    const constant=ground||role==='condition';
    const port=pulsePort(page,{...values,...config,terminal:logical});
    if(logical==='B'&&!/^PMU[1-9]-[12]$/.test(port.resource))continue;
    const {band,identity,settings,modeFields,segments}=terminalInputRow(host,logical,port.resource);
    band?.setAttribute?.('data-dkts-pulse-terminal',logical);
    band?.setAttribute?.('data-dkts-pulse-role',ground?'ground':role);
    const reference=ground?'GND':groundRef;
    const staticSelect=(target,label,value,display,key)=>dcSelect(target,label,value,[{value,label:display}],null,
     {key,terminal:logical,disabled:true,ariaLabel:label?undefined:logical+' '+tr('扫描角色','Scan role')});
    staticSelect(identity,tr('参考','Ref'),reference,reference,'pulse-ref-'+logical);
    const modeKey='pulse-role-'+logical;
    const roleLabel=tr('扫描角色','Scan role');
    if(ground)staticSelect(modeFields,roleLabel,'condition','Condition',modeKey);
    else{
     const available=roles.filter(option=>primary?option.value==='x':
      outer?option.value!=='x':!values.secondary||['off','x'].includes(option.value));
     dcSelect(modeFields,roleLabel,role,available,next=>{
      if(next===role)return;
      if(next==='x')put('terminal',logical);
      else if(next==='off')put('secondary',null);
      else if(outer)put('secondary',{...values.secondary,role:next,conditionV:values.secondary.conditionV??'0'});
      else put('secondary',model.pulseCompanion(values,logical,next));
      redrawDc();
     },{key:modeKey,ariaLabel:logical+' '+roleLabel,disabled:primary,
      help:tr('Condition 为固定偏置，Psweep 为第二扫描。','Condition applies fixed bias. Psweep adds a second sweep.')});
    }
    const set=(key,value)=>{
     if(outer)put('secondary',{...values.secondary,[key]:String(value)});
     else put(key,value);
     // R-20261209-004: Step follows Start→Stop.
     if(key==='start'||key==='stop'){
      const other=parameterInput(prefix+(key==='start'?'stop':'start'))?.value??config[key==='start'?'stop':'start'];
      const [start,stop]=key==='start'?[value,other]:[other,value];
      orientStepInput(start,stop,prefix+'step',step=>{if(outer)put('secondary',{...values.secondary,[key]:String(value),step});else put('step',step);});
     }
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
    if(config&&!constant){
     const waveformP=values.mode!=='spot'&&values.secondary&&values.secondary.role!=='condition';
     // R-20261209-027: dual sweep only for a single segment; with more segments it is greyed out and ignored.
     const multi=((outer?config.segments:config.xSegments)||[]).length>0;
     dualSweepBox(settings,{value:config.direction,path:prefix+'direction',disabled:waveformP||multi,
      blockedTip:multi?tr('多段扫描不做双向扫描或正负循环；只有单段扫描可以选择。','Multi-segment sweeps do not turn back; only a single segment can.'):waveformP?tr('窗内波形带 Psweep 时不能分段，也就不能双向扫描；改用窗内均值。','A Psweep with Window waveform cannot be segmented, so it cannot sweep both ways; use Spot mean.'):'',
      onChange:next=>{set('direction',next);redrawDc();}});
    }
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
    // R-20261212-007: voltage range and load are the 4200 control library's, as in the waveform and retention tests.
    select(channelFields,'rangeV','电压量程','Voltage range',app.controls4200.pmuVoltageRangeOptions(),true);
    if(/^PMU[1-9]$/.test(mapping))select(channelFields,'channel','卡内通道','Card channel',[{value:'1',label:'CH1'},{value:'2',label:'CH2'}],true);
    app.controls4200.pmuLoad(channelFields,config.loadOhms,value=>set('loadOhms',value),redrawDc,
     (host,label)=>number(host,'loadOhms',label),'pulse-'+logical+'-'+prefix);
    // R-20261212-011: load-line effect compensation sits next to the load it corrects for.
    // RPM ranges of 10 µA and below compensate in the RPM itself, so the switch is off there.
    const rpmLow=port.withRpm&&config.currentRangeA!==''&&Number(config.currentRangeA)<=10e-6;
    dcSelect(channelFields,'LLEC',rpmLow?'off':config.llec??'off',[{value:'off',label:tr('关','Off')},{value:'on',label:tr('开','On')}],
     value=>{set('llec',value);redrawDc();},{key:'pulse-'+logical+'-llec',path:prefix+'llec',terminal:logical,disabled:rpmLow,size:'content',
      help:rpmLow?tr('RPM 10 µA 及以下量程由 RPM 自行补偿负载线。','RPM ranges of 10 µA and below compensate the load line in the RPM.')
       :tr('负载线补偿：仪器逐次调整源电压，使器件上的电压达到设定值；测试时间会变长。','Load-line effect compensation: the PMU adjusts its source until the DUT sees the set voltage. Tests take longer.')});
    const ranges=port.pmuVerified?hardware.getPmuCurrentRanges(Number(config.rangeV),port.withRpm):[];
    select(channelFields,'currentRangeA','电流量程','Current measurement range',[{value:'',label:tr('自动','Auto')},
     ...ranges.map(range=>({value:String(range),label:formatSi(range,'A')}))],true);
    if(config.currentRangeA)select(channelFields,'rangePolicy','量程模式','Range mode',[{value:'fixed',label:tr('固定','Fixed')},
     {value:'limited-auto',label:tr('最低自动量程','Limited auto')}]);
    if(constant){
     const voltage=number(segmentLine().fields,'conditionV',fixedValue);
     timeHelp(voltage.label,tr('固定偏置','Fixed bias'),tr(
      '固定偏置沿用主通道时序，基线和峰值保持同一电压。','Fixed bias follows the primary timing and uses one voltage for the base and peak.'));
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
     // R-20261209-044: Start/Stop/Step of every segment follow the DC rule (editSweepSegment).
     const cellPath=(i,key)=>i?path+'.'+(i-1)+'.'+key:prefix+key;
     const level=(key,label)=>['start','stop','step'].includes(key)?scalarField(fields,label,segment[key],value=>{
      const {rows,changed}=editSweepSegment(model.pulseSweepSegments(primary?values:values.secondary,extras),index,key,value);
      const [first,...remaining]=rows;
      if(primary){for(const k of ['start','stop','step'])put(k,first[k]);put('xSegments',remaining);}
      else put('secondary',{...values.secondary,start:first.start,stop:first.stop,step:first.step,segments:remaining});
      extras.splice(0,extras.length,...remaining);
      for(const [i,k,v] of changed){const input=parameterInput(cellPath(i,k));if(input)input.value=v;}
      refresh();
     },false,{...(!index&&!outer?{'data-dkts-timing-field':key}:{}),'data-dkts-parameter-path':cellPath(index,key),'aria-label':logical+' '+(index+1)+' '+label},false,true):
      index?scalarField(fields,label,segment[key],value=>{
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
      add:()=>{const rows=model.pulseSweepSegments(primary?values:values.secondary,extras);writeSegments(insertSweepSegment(rows,index));
       focusParameter(path+'.'+index+'.stop');}});
    }
   }
  }
  function renderSmuPulseTiming(host,page,pulse,put){
   const values=pulse.settings;
   const settings=()=>values.smu;
   const change=(key,value)=>put('smu',{...settings(),[key]:value},'smu.'+key);
   const field=(target,key,zh,en,logical)=>scalarField(target,tr(zh,en),settings()[key],value=>{
    change(key,value);
    if(key==='start'||key==='stop')orientStepInput(settings().start,settings().stop,'smu.step',step=>change('step',step));
   },false,
    {'data-dkts-parameter-path':'smu.'+key,'aria-label':(logical?logical+' ':'')+tr(zh,en)},false,true);
   // R-20261209-006: target and strategy show their fixed settings as read-only fields, laid out like the other tests.
   if(ws.editorSection!=='sweep'){
    const target=ws.editorSection==='target';
    const fields=dcLayout(dcPanel(host,target?tr('采集信号','Measured signals'):tr('测量策略','Measurement strategy'),'dkts-timing-panel'),'dkts-timing-fields');
    const drain=page.terminals.find(term=>term.logical==='D')?.resource||'None';
    const rows=target?[
     [tr('采集端子','Terminal'),t(logicalNames.D)+' · '+drain.replace(/^SMU(\d)$/,'SMU $1')],
     [tr('采集量','Signals'),'Id, Vd'],
     [tr('采样时刻','Read point'),tr('每个脉冲结束前','Before each pulse ends')]
    ]:[
     [tr('执行方式','Execution'),tr('4200A 用户模块','4200A user module')],
     [tr('时间来源','Time source'),tr('仪器计时器','Instrument timer')],
     [tr('脉冲间','Between pulses'),tr('漏极回到 0 V','Drain back to 0 V')]
    ];
    for(const [label,value] of rows)dcInput(fields,label,value,null,{readOnly:true});
    return;
   }
   const input=dcPanel(host,tr('输入设置','Input settings'),'dkts-dc-input-panel',{bodyGeometry:{display:'grid'},headerGeometry:{position:'relative'}});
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
    pulseSourceMode(modeFields,logical,ground,'smu-pulse-mode-'+logical);
    if(drain||ground)fixed(modeFields,false,drain?'Xsweep':'Condition');
    else dcSelect(modeFields,false,role,[{value:'off',label:tr('未启用','Off')},{value:'condition',label:'Condition'}],value=>{
     change('gateRole',value);redrawDc();
    },{terminal:logical,ariaLabel:logical+' '+tr('扫描角色','Scan role'),path:'smu.gateRole'});
    fixed(mode,tr('方法','Method'),drain?'Linear Step':role==='condition'?'Constant':'—');
    const smuMulti=(settings().segments||[]).length>0;
    if(drain)dualSweepBox(mode,{value:settings().direction,path:'smu.direction',
     disabled:smuMulti,blockedTip:smuMulti?tr('多段扫描不做双向扫描或正负循环；只有单段扫描可以选择。','Multi-segment sweeps do not turn back; only a single segment can.'):'',
     onChange:next=>{change('direction',next);redrawDc();}});
    const segmentLine=()=>{const line=dcLayout(segments,'dkts-dc-primary');return {line,fields:dcLayout(line,'dkts-dc-segment-fields')};};
    if(ground)dcInput(segmentLine().fields,tr('设定值 (V)','Value (V)'),'0',null,{terminal:logical,readOnly:true});
    else if(drain){
     const keys=['start','stop','step'],rows=()=>model.pulseSweepSegments(settings(),settings().segments,keys);
     const writeSegments=([first,...extras])=>{put('smu',{...settings(),...first,segments:extras});redrawDc();};
     const list=rows();
     for(const [index,segment] of list.entries()){
      const {line,fields}=segmentLine();
      line?.setAttribute?.('data-dkts-smu-pulse-segment',String(index+1));
      // R-20261209-044: the same segment rule as DC and Pulse I–V.
      const cellPath=(i,key)=>i?'smu.segments.'+(i-1)+'.'+key:'smu.'+key;
      for(const [key,label] of [['start','Start (V)'],['stop','Stop (V)'],['step','Step (V)']]){
       scalarField(fields,label,segment[key],value=>{
        const {rows:next,changed}=editSweepSegment(rows(),index,key,value,{start:'start',stop:'stop',step:'step'});
        const [first,...extras]=next;
        put('smu',{...settings(),start:first.start,stop:first.stop,step:first.step,segments:extras});
        for(const [i,k,v] of changed){const input=parameterInput(cellPath(i,k));if(input)input.value=v;}
       },false,{'data-dkts-parameter-path':cellPath(index,key),'aria-label':logical+' '+(index+1)+' '+label},false,true);
      }
      sweepSegmentActions(line,{removeId:'smu-pulse-segment-remove-'+index,addId:'smu-pulse-segment-add',index,rows:list.length,
       remove:()=>writeSegments(rows().filter((_,i)=>i!==index)),add:()=>{writeSegments(insertSweepSegment(rows(),index));
        focusParameter('smu.segments.'+index+'.stop');}});
     }
    }else if(role==='condition'){
     const {fields}=segmentLine();
     field(fields,'gateV','设定值 (V)','Value (V)',logical);
    }
   }
   const bottom=dcLayout(host,'dkts-dc-bottom dkts-smu-pulse-options');
   const limits=renderDcLimitTable(bottom,terminals,[['I (A)','limitI']],(line,{logical,limitKey})=>{
    const limit=scalarField(line,false,limitKey?settings()[limitKey]:'',limitKey?value=>change(limitKey,value):null,false,
     {'data-dkts-dc-field':'limitI','data-dkts-parameter-path':limitKey?'smu.'+limitKey:undefined,
      'aria-label':logical+' I (A)',placeholder:limitKey?undefined:'—'},!limitKey,true);
    // Replaces the editor field geometry, so it carries align-content:start too (R-20261217-017).
    if(limit?.element)units.layout.apply(limit.element,{variant:'identity',geometry:{flex:'1',alignContent:'start'}});
   },{placeItems:'center'});
   if(limits){
    units.panel.bodyRowFlow(limits,{gapPx:5,atOrAbovePx:560,expandedGapPx:8});
    limits.setAttribute('data-dkts-core-panel-row-flow','true');
   }
   const timing=dcLayout(dcPanel(bottom,tr('SMU 脉冲设置','SMU Pulse Settings'),'dkts-timing-panel',{sizing:'fill',bodyGeometry:{padding:'8px 10px'}}),'dkts-timing-fields');
   // R-20261217-015: the label sits at its own width on one line and the box takes the rest, written by Core.
   const timingField=(key,zh,en)=>{
    const handle=field(timing,key,zh,en);
    if(handle?.labelRow)units.layout.apply(handle.labelRow,{variant:'identity',geometry:{flex:'none',whiteSpace:'nowrap'}});
    if(handle?.label)units.layout.apply(handle.label,{variant:'identity',geometry:{whiteSpace:'nowrap'}});
    if(handle?.control)units.layout.apply(handle.control,{variant:'identity',geometry:{flex:'1'}});
    return handle;
   };
   const on=timingField('onMs','导通时间 (ms)','On time (ms)');
   timeHelp(on.label,tr('导通时间','On time'),tr(
    '本模式设为 5–20,000 整毫秒。由 4200A 的 SMU 执行，脉冲结束前读取 V/I。',
    'This mode accepts 5–20,000 whole milliseconds. The 4200A SMU measures V/I before the pulse ends.'));
   const off=timingField('offMs','关断等待 (ms)','Off wait (ms)');
   timeHelp(off.label,tr('关断等待','Off wait'),tr(
    '每个脉冲结束后漏极回到 0 V，然后等待。实际点间隔还包含仪器操作时间。',
    'The drain returns to 0 V before this wait. Spacing also includes instrument overhead.'));
  }
  function renderTiming(host,p){
   if(model.isMixedTimelineTemplate?.(model.templateOf(p))&&renderMixedTiming(host,p))return;
   const pulse=p.kind==='pulse',draft=ws.editorPlan.draft;
   const selected=pulse?measurementRuntime.pulseSweepPlan(p,draft.settings):null;
   const values=selected?.settings||draft.settings;
   const put=(key,value,issuePath=key)=>{
    values[key]=value;
    draft.settings=values;
    const valid=updateEditorPlan(issuePath);
    if(valid&&selected?.requiresPmu&&measurementRuntime.pulseSweepPlan(p,values).settings.testMode!==values.testMode)render();
   };
   const panel=(zh,en,target=host,onHeader)=>{
    const group=units.panel.create(target,{variant:'headed',title:tr(zh,en),sizing:'content',className:'dkts-timing-panel',...(onHeader?{actionHost:true}:{})});
    if(onHeader)onHeader(group.header?.actionHost||group.header?.actions);
    app.scopedPanelHeader(group,target);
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
   if(pulse&&values.testMode==='smu-sweep'){renderSmuPulseTiming(host,p,selected,put);return;}
   if(pulse&&values.testMode!=='sweep'){
    renderArbTiming(host,p,values,put,panel);return;
   }
   let retentionPlot=null,retentionData=emptyPlanPlot();
   if(ws.editorSection==='sweep'){
    if(pulse){
     const input=dcPanel(host,tr('输入设置','Input settings'),'dkts-dc-input-panel',{bodyGeometry:{display:'grid'},headerGeometry:{position:'relative'}});
     const channels=dcPanel(host,tr('PMU 通道设置','PMU channel settings'),'dkts-pulse-channel-panel');
     const shared=panel(values.secondary?'双通道脉冲设置':'脉冲设置',values.secondary?'Dual-channel pulse settings':'Pulse settings');
     fields(shared,[['periodUs','脉冲周期 (µs)','Pulse period (µs)'],['pulseCount','每点脉冲数','Pulses per point'],
      ['widthUs','平顶 (µs)','Flat top (µs)'],['riseUs','上升 (µs)','Rise (µs)'],['fallUs','下降 (µs)','Fall (µs)']]);
     const advanced=panel('测量窗口','Measurement window',host,actions=>{
      units.action.create(actions,{id:'dkts-pulse-auto',label:tr('自动测量','Auto measurement'),variant:'quiet',direct:true,onInvoke:()=>{
       for(const config of [values,values.secondary].filter(Boolean))
        for(const key of ['windowStartUs','windowTimeUs','currentRangeA'])config[key]='';
       redrawDc();
      }});
     });
     if(values.mode==='spot')select(advanced,'spotWindows',tr('采集电平','Acquisition levels'),[
      ['high',tr('仅高电平','High only')],['both',tr('高＋低电平','High + low')]]);
     fields(advanced,[['delayUs','首脉冲延迟 (µs)','First-pulse delay (µs)'],['windowStartUs','测量延迟 (µs)','Measure delay (µs)'],
      ['windowTimeUs','测量时间 (µs)','Measure time (µs)']]);
     const channelRow=(target,logical,resource)=>{
      const channel=dcLayout(target,'dkts-pulse-channel');
      units.note.create(channel,{variant:'meta',className:'dkts-pulse-channel-label',
       text:logical+' · '+t(logicalNames[logical])+(resource?' · '+resource.replace(/^SMU(\d)$/,'SMU $1'):'')});
      return dcLayout(channel,'dkts-pulse-channel-fields');
     };
     renderPulseSweepInputs(input,(logical,resource)=>channelRow(channels,logical,resource),p,values,put,refreshTimingSummary);
     if(['holdUs','baseDelayUs'].some(key=>Number(values[key])!==0)){
      const label=tr('清除旧版延迟','Clear legacy delays');
      const legacy=dcLayout(advanced,'dkts-pulse-legacy-delay');
      units.action.create(legacy,{id:'dkts-pulse-legacy-delay-reset',label,variant:'quiet',direct:true,onInvoke:()=>{
       put('holdUs','0');put('baseDelayUs','0');redrawDc();
      }});
      timeHelp(legacy,label,tr('保持和基线延迟的旧值为 '+values.holdUs+' / '+values.baseDelayUs+' µs。当前仪器指令使用首脉冲延迟。',
       'Saved hold / baseline delays are '+values.holdUs+' / '+values.baseDelayUs+' µs. The instrument uses first-pulse delay.'));
     }
    }else{
     const input=panel('输入设置','Input settings');
     input.classList?.add('dkts-retention-input');
     const terminal=tr('读出端子','Read terminal');
     fsproField(input,{kind:'input',label:terminal,value:t(logicalNames.D)+' · '+resource,readOnly:true});
     const legacy=['conditionV','conditionS','holdV'];
     if(values.terminal!=='D'||legacy.some(key=>Number(values[key])!==0)){
      const label=tr('清除旧版保持偏置','Clear legacy retention bias');
      units.action.create(input,{id:'dkts-retention-clear-legacy',label,variant:'quiet',direct:true,onInvoke:()=>{
       Object.assign(values,{terminal:'D',conditionV:'0',conditionS:'0',holdV:'0'});
       put('terminal','D');render();
      }});
     }
     const windowed=values.readType!=='legacy',pmu=windowed&&values.instrument==='pmu';
     const current=windowed&&!pmu&&values.sourceMode==='current';
     if(windowed)select(input,'instrument',tr('读出仪器','Read instrument'),[['smu','SMU'],['pmu','PMU']]);
     if(windowed&&!pmu)select(input,'sourceMode',tr('输出模式','Source mode'),[
      ['voltage',tr('电压源','Voltage source')],['current',tr('电流源','Current source')]]);
     if(values.readType!=='timeline'){
      const between=select(input,'hold',tr('读出之间','Between reads'),[['off',tr('断电','Power off')],['on',tr('不断电','Bias on')]]);
      timeHelp(between.label,tr('读出之间','Between reads'),tr('断电：各窗口之间关闭输出。不断电：测试开始后持续施加读出偏置。',
       'Power off disables output between windows. Bias on applies the read bias throughout the test.'),true);
     }
     fields(input,current?[['readA','读出电流 (A)','Read current (A)'],['complianceV','电压保护 (V)','Voltage compliance (V)']]:
      [['readV','读出电压 (V)','Read voltage (V)'],...(!pmu?[['complianceA','电流保护 (A)','Current compliance (A)']]:[])]);
     // R-20261212-007: a PMU read uses the same voltage range, load and fixed current range controls as the
     // arbitrary waveform it is derived from.
     const controls=app.controls4200,asPairs=options=>options.map(option=>[option.value,option.label]);
     if(pmu){
      select(input,'rangeV',controls.label('voltageRange'),asPairs(controls.pmuVoltageRangeOptions()));
      controls.pmuLoad(input,values.loadOhms,value=>put('loadOhms',value),render,
       (target,label)=>scalarField(target,label,values.loadOhms,value=>{put('loadOhms',value);refreshTimingSummary();},false,
        {'data-dkts-timing-field':'loadOhms','data-dkts-parameter-path':'loadOhms'},false,true),'retention');
     }
     const rangeKey=pmu?'currentRangeA':'smuRangeA',stored=values[rangeKey];
     const ranges=pmu?(pmuVerified?hardware.getPmuCurrentRanges(Number(values.rangeV),withRpm):null):
      measurementRuntime.currentRanges(resource,[Number(current?values.complianceV:values.readV)]);
     const applicable=(ranges||[]).filter(r=>current?r>=Math.abs(Number(values.readA)):r<=0.1);
     if(stored&&stored!=='auto'&&!applicable.some(v=>Number(v)===Number(stored)))applicable.push(Number(stored));
     const range=select(input,rangeKey,controls.label('currentRange'),pmu?
      asPairs(controls.pmuCurrentRangeOptions(values,{pmuVerified,withRpm})):[
      ['auto',tr('自动','Auto')],...applicable.map(v=>[Number(stored)===v?String(stored):String(v),formatSi(v,'A')])]);
     if(!ranges)timeHelp(range.label,tr('电流量程','Current range'),tr('连接并确认模块后显示可用量程。','Connect and verify the installed module to list its ranges.'));
     const scheduleRow=dcLayout(host,'dkts-retention-workspace');
     const schedule=panel('保持时序','Retention schedule',scheduleRow);
     if(values.readType==='timeline'){
      const stages=dcLayout(schedule,'dkts-retention-stages');
      const setStage=(rows,key)=>{put('timeline',rows,key);refreshTimingSummary();};
      values.timeline.forEach((stage,i)=>{
       const row=dcLayout(stages,'dkts-retention-stage');
       const replace=patch=>values.timeline.map((item,index)=>index===i?{...item,...patch}:item);
       dcSelect(row,tr('阶段 ','Phase ')+(i+1),stage.kind,[
        {value:'off',label:tr('断电','Power off')},{value:'bias',label:tr('保持偏置','Hold bias')},{value:'read',label:tr('读出','Read')}],
        kind=>{setStage(replace({kind}),'timeline.'+i+'.kind');render();},{key:'retention-stage-'+i});
       const path='timeline.'+i+'.durationS',label=tr('时长 (s)','Duration (s)');
       scalarField(row,label,stage.durationS,durationS=>setStage(replace({durationS}),path),false,{'data-dkts-parameter-path':path});
       // R-20261212-008: each phase ends with the standard − / +; + inserts a phase after this one.
       app.controls4200.rowActions(row,{id:'dkts-retention-stage-'+i,
        removeTitle:tr('删除阶段 ','Remove phase ')+(i+1),addTitle:tr('在阶段 ','Insert a phase after phase ')+(i+1)+tr(' 后插入阶段',''),
        canRemove:values.timeline.length>1,canAdd:values.timeline.length<64,
        onRemove:()=>{setStage(values.timeline.filter((_,index)=>index!==i),'timeline');render();},
        onAdd:()=>{setStage([...values.timeline.slice(0,i+1),{kind:'off',durationS:'1'},...values.timeline.slice(i+1)],'timeline');render();}});
      });
      schedule.classList?.add('dkts-retention-timeline');
     }else{
      select(schedule,'spacing',tr('读出分布','Read spacing'),[['log',tr('对数','Logarithmic')],['linear',tr('线性','Linear')]]);
      fields(schedule,[['firstS','首次读出 (s)','First read (s)'],['lastS','末次读出 (s)','Last read (s)'],['points','读出次数','Read windows']]);
      if(windowed)fields(schedule,[['windowS','单次采样时长 (s)','Acquisition window (s)']]);
     }
     if(windowed){
      const rateKey=pmu?'pmuRateHz':'rateHz',label=tr('采样率 (点/秒)','Sample rate (samples/s)');
      const number=scalarField(schedule,label,formatSampleRate(values[rateKey]),value=>{put(rateKey,value);refreshTimingSummary();},
       false,{'data-dkts-parameter-path':rateKey});
      number.control?.addEventListener?.('blur',()=>number.setValue(formatSampleRate(number.control.value)));
      timeHelp(number.label,label,pmu?tr('PMU 在每个读出窗口内按仪器时钟采样。','The PMU samples each read window on its instrument clock.'):
       tr('SMU 由主机定时读取，实际采样率受积分时间和通信速度限制。','The host schedules SMU reads. Integration and communication limit the achieved rate.'));
      select(schedule,'resultMode',tr('读出结果','Read result'),[
       ['mean',tr('窗口均值','Window mean')],['raw',tr('原始波形','Raw waveform')]]);
      if(values.resultMode==='mean'){
       fields(schedule,[['averageStartS','均值起点 (s)','Mean start (s)'],['averageEndS','均值终点 (s)','Mean end (s)']]);
       const end=schedule.querySelector?.('[data-dkts-timing-field="averageEndS"]');
       if(end)end.placeholder=tr('窗口结束','End of window');
      }
     }
     retentionPlot=createPlanPlot(scheduleRow,p,tr('时序预览','Timing preview'),
      tr('计划时间 (s)','Scheduled time (s)'),current?tr('偏置 (A)','Bias (A)'):tr('偏置 (V)','Bias (V)'),()=>retentionData,()=>[]);
    }
   }else if(ws.editorSection==='target'){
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
     const rateLabel=tr('采样率 (采样点/秒)','Sample rate (samples/s)');
     const sampleRate=dcSelect(event,rateLabel,draft.customRate?'custom':selected||'custom',
      [...rates.map(value=>({value,label:Number(value).toLocaleString(ws.language)})),{value:'custom',label:customLabel}],
      value=>{
       draft.customRate=value==='custom';
       if(value!=='custom')put('rateHz',value);
       render();
      },{key:'pulse-rate-preset',path:'rateHz'});
     if(rateHelp)timeHelp(sampleRate.label,rateLabel,rateHelp);
     if(draft.customRate||!selected)fields(event,[['rateHz','自定义采样率 (采样点/秒)','Custom rate (samples/s)']]);
    }else fields(event,[['readSettleS','读出稳定等待 (s)','Read settling time (s)']]);
   }else{
    const strategy=panel('测量策略','Measurement strategy');
    if(pulse){
     dcInput(strategy,tr('定时','Timing'),tr('4225-PMU 硬件定时','4225-PMU hardware timing'),null,{key:'pmu-timing',readOnly:true});
    }else{
     const pmu=values.readType!=='legacy'&&values.instrument==='pmu';
     const label=pmu?tr('PMU 仪器定时','PMU instrument clock'):tr('SMU 主机定时','SMU host clock');
     const timingField=dcInput(strategy,tr('定时','Timing'),label,null,{key:'retention-timing',readOnly:true});
     timeHelp(timingField.label,label,pmu?tr('超过 1 秒的持续偏置会拆成连续 KXCI 段。原始数据保留仪器时间。',
      'Continuous bias beyond 1 s is split into contiguous KXCI segments. Raw data retains instrument time.'):
      tr('原始数据同时保留计划时间和实际采样时间。','Raw data retains both scheduled and actual acquisition times.'),true);
    }
   }
   const summary=app.planSummary()||dcLayout(host,'dkts-plan-summary');
   function refreshTimingSummary(){
    summary.replaceChildren();
    if(retentionPlot)retentionData=emptyPlanPlot();
   try{
    const result=model.timedSummary(p.kind,values);
    if(retentionPlot){
     const {hold,schedule,readV,readSettleS}=result;
     const color=terminalColor(values.terminal),level=result.sourceMode==='current'?result.readA:readV;
     const points=[{x:0,y:0}];
     if(result.windows){
      for(const {startS,endS} of result.groups)points.push({x:startS,y:0},{x:startS,y:level},{x:endS,y:level},{x:endS,y:0});
      points.push({x:result.durationS,y:0});
      for(const {index,startS,endS,count} of result.windows){
       retentionData.markers.push({id:'retention-read-'+index,x:startS,y:level,label:String(index),color});
       retentionData.rows.push({source:'planned',read:index,scheduled_s:startS,end_s:endS,planned_samples:count,
        ...(result.sourceMode==='current'?{current_A:level}:{voltage_V:level})});
      }
     }else{
      const held=hold==='on';
      if(held)points.push({x:0,y:readV},{x:schedule.at(-1),y:readV});
      let previousEnd=0;
      for(const [i,scheduled] of schedule.entries()){
       let sample=scheduled;
       if(!held){
        const start=Math.max(scheduled,previousEnd);
        sample=start+readSettleS;
        points.push({x:start,y:0},{x:start,y:readV},{x:sample,y:readV},{x:sample,y:0});
        previousEnd=sample;
       }
       retentionData.markers.push({id:'retention-read-'+i,x:sample,y:readV,label:String(i+1),color});
       retentionData.rows.push({source:'planned',read:i+1,scheduled_s:scheduled,preview_read_s:sample,voltage_V:readV,bias_between_reads:hold});
      }
     }
     retentionData.curves.push({id:'retention-bias',label:tr('读出偏置','Read bias'),color,points});
    }
    units.note.create(summary,{variant:'meta',text:pulse?`${result.points}${result.secondary&&values.secondary?.role!=='condition'?' × '+result.secondary.points:''} ${tr('扫描点','sweep points')} × ${result.pulseCount} ${tr('脉冲','pulses')}`:
     `${result.points} ${tr('次读出','reads')} · ${result.firstS}–${result.lastS} s · ${tr('稳定等待','Settle')} ${result.readSettleS} s`+(result.windows?' · '+result.totalPoints+' '+tr('计划采样点','scheduled samples'):'')});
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
      reason=tr('请选择与该 PMU 通道及 RPM 配置匹配的电流量程。','Select a current range for this PMU channel and RPM configuration.');
    }else if(result.instrument==='pmu'){
     if(!pmuVerified)reason=tr('请将读出端子映射到已核验的 PMU。','Map the read terminal to a verified PMU.');
     else if(!hardware.getPmuCurrentRanges(Number(values.rangeV),withRpm).includes(Number(values.currentRangeA)))
      reason=tr('请从已连接通道选择电流量程。','Select a current range for the connected channel.');
    }else if(slot?.family!=='SMU')reason=tr('该逻辑端子需映射到实装 SMU。','Map this terminal to an installed SMU.');
    else{
     // Retention summaries carry readV (plus legacy condition/hold levels), not peakV.
     const peakV=result.peakV??Math.max(...['readV','conditionV','holdV'].map(key=>Math.abs(Number(result[key]??values[key]))||0));
     const limits=hardware.getSmuLimits(slot,result.sourceMode==='current'?result.complianceV:peakV,
      result.sourceMode==='current'?Math.abs(result.readA)||undefined:result.complianceA);
     if(!limits.known||limits.requiresInterlock)reason=tr('SMU 额定值或现场互锁待核验。','Verify the SMU rating or physical interlock.');
    }
    if(reason)units.note.create(summary,{variant:'warning',text:reason});
   }catch(error){if(!pulse)units.note.create(summary,{variant:'warning',text:planMessage(error)});}
    retentionPlot?.requestRender?.('retention-plan');
   }
   refreshTimingSummary();
  }

 }
 window.DKDSPluginModules.define('com.dkts.keithley-4200','pulsePanel',Object.freeze({attach}),{replace:true});
})();

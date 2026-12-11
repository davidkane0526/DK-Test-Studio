(()=>{
 'use strict';
 // Segment Arb waveform editor.
 // Part of the 4200A workbench: see panel-context.js for "late", "app" and "ws".
 function attach({ctx,app,late,ws}){
   const {tr,t,fsproField,scalarField,pulsePort,createPlanPlot,emptyPlanPlot,arbSegmentColor,timeHelp,formatSi,
   pmuLoadChooser,reciprocal,renderSamplingField,dcLayout,dcPanel,dcInput,dcSelect,redrawDc,terminalColor,
   renderTimeMode,render,mountParameterIssue,timingTableHeader}=late;
  const {model,units,hardware,logicalNames}=app;
  Object.assign(app,{renderArbTiming});
  function renderArbTiming(host,p,values,put,panel,timeSettings){
   const draft=ws.editorPlan.draft,byBias=values.testMode==='bias-steps',path=byBias?'biasSteps':'arb';
   // R-20261210-025: a time bias table has its second PMU channel in biasPartner.
   const partnerKey=byBias?'biasPartner':'arbPartner',partner=values[partnerKey];
   const partnerConfig=()=>byBias?(values.biasPartner?hardware.biasStepChannel(values,1):null):values.arbPartner;
   const modeNotes=[];
   // R-20261210-029: one table for every terminal, like the bias table. The second terminal of a
   // waveform shares the durations and measure windows and keeps only its own levels.
   const blocksOf=arbValue=>arbValue?.blocks||(arbValue?[arbValue]:[]);
   const syncPartnerArb=(mainArb,partnerArb)=>{
    const old=blocksOf(partnerArb);
    let level=old[0]?.segments?.[0]?.startV??'0';
    return {blocks:blocksOf(mainArb).map((block,b)=>({...block,segments:block.segments.map((s,i)=>{
     const stopV=old[b]?.segments?.[i]?.stopV??level,row={...s,startV:level,stopV};
     level=stopV;return row;
    })}))};
   };
   const putArb=(next,companion)=>{
    if(values.arbPartner)companion=companion||syncPartnerArb(next,values.arbPartner.arb);
    if(values.arbEdgePercent){
     const retimed=model.retimeArbEdges(next,companion,values.arbEdgePercent);
     next=retimed.arb;companion=retimed.companion;
    }
    if(values.arbPartner)values.arbPartner={...values.arbPartner,arb:companion};
    put('arb',next);
   };
   const putPreset=(key,parameters,program,additional={},companion)=>{
    Object.assign(values,{[key]:parameters,rateHz:program.rateHz,arbEdgePercent:'',...additional});
    putArb(program.arb,companion);
   };
   const linkLevels=arbValue=>{
    let level=blocksOf(arbValue)[0]?.segments?.[0]?.startV??'0';
    return {blocks:blocksOf(arbValue).map(block=>({...block,segments:block.segments.map(s=>{
     const row={...s,startV:level};level=s.stopV;return row;
    })}))};
   };
   if(!byBias&&partner){
    const aligned=syncPartnerArb(values.arb,partner.arb);
    if(JSON.stringify(aligned)!==JSON.stringify(partner.arb))put('arbPartner',{...partner,arb:aligned});
   }
   const blockList=()=>byBias?[values.biasSteps]:blocksOf(values.arb);
   const blocks=blockList();
   const partnerBlocks=()=>blocksOf(values.arbPartner?.arb);
   const standalone={...values,arbPartner:null};
   const preset=model.pundMatches(standalone)?'pund':model.enduranceMatches(standalone)?'endurance':
    model.peMatches(standalone)?'peLoop':'';
   const isTriangle=preset==='peLoop'&&values.peLoop.method!=='pulse-read';
   const cycleSeries=preset==='endurance';
   const cycleKeys=new Set();
   const distinctBlocks=blocks.map((block,index)=>({block,index})).filter(({block,index})=>{
    if(!cycleSeries)return true;
    const key=JSON.stringify([block.segments,partnerBlocks()[index]?.segments]);
    if(cycleKeys.has(key))return false;
    cycleKeys.add(key);return true;
   });
   let selected=Math.max(0,Math.min(blocks.length-1,draft.arbBlock||0));
   if(cycleSeries&&!distinctBlocks.some(row=>row.index===selected))selected=distinctBlocks[0].index;
   const arb=blocks[selected];
   const derived=Boolean(partner?.voltageFormula);
   let resolved;
   try{resolved=model.resolveTimingVoltages(values);}catch{}
   const resolvedPartnerBlocks=blocksOf(resolved?.arbPartner?.arb);
   const previewBlock=cycleSeries?String(selected):draft.arbPreviewBlock??String(selected);
   const clearPreview=()=>{draft.arbPreviewBlock='';draft.arbPreviewSegment='';};
   const change=(key,value)=>{
    if(byBias)put('biasSteps',{...values.biasSteps,[key]:value});
    else putArb({blocks:blockList().map((block,i)=>i===selected?{...block,[key]:value}:block)});
    refresh();
   };
   const field=(target,label,value,onChange,path,disabled=false,readOnly=false,live=true)=>scalarField(target,label,String(value),v=>{onChange(String(v));},disabled,
    {'data-dkts-parameter-path':(byBias?'pmu.':'')+path},readOnly,live);
   const timingContext=()=>{const port=pulsePort(p,values);return {withRpm:port.pmuVerified&&port.withRpm};};
   let sequenceLayout,rangeDisplay,currentRangeControl,partnerRangeControl;
   if(ws.editorSection==='sweep'){
    const setup=byBias?dcLayout(host,'dkts-time-setup dkts-pmu-setup'):host;
    // R-20261210-030: a terminal on GNDU can never be a PMU channel, so it is not offered.
    const mappedTo=key=>p.terminals.find(term=>term.logical===key)?.resource||'None';
    const candidates=['S','D','G'].filter(key=>key!==values.terminal&&mappedTo(key)!=='GNDU');
    const otherChannelOf=values.channel==='1'?'2':'1';
    const addPartner=()=>{
     const otherChannel=otherChannelOf,port=pulsePort(p,values);
     // R-20261210-030: take the terminal wired to the other channel of the same PMU card (PMU1-1 → PMU1-2),
     // else any terminal on a PMU channel.
     const card=/^PMU(\d)/.exec(port.resource)?.[1];
     const resourceOf=key=>pulsePort(p,{...values,terminal:key,channel:otherChannel}).resource;
     const terminal=candidates.find(key=>card&&resourceOf(key)==='PMU'+card+'-'+otherChannel)||
      candidates.find(key=>/^PMU/.test(resourceOf(key)))||candidates[0];
     if(byBias){
      put('biasPartner',{terminal,channel:otherChannel,loadOhms:values.loadOhms,currentRangeA:'',mode:values.mode});
      put('biasSteps',{...values.biasSteps,segments:values.biasSteps.segments.map(row=>({...row,partnerBiasV:row.partnerBiasV??'0'}))});
     }else{
      const zero={blocks:blocksOf(values.arb).map(block=>({...block,segments:block.segments.map(s=>({...s,startV:'0',stopV:'0'}))}))};
      put('arbPartner',{terminal,channel:otherChannel,rangeV:values.rangeV,loadOhms:values.loadOhms,currentRangeA:'',mode:values.mode,
       arb:syncPartnerArb(values.arb,zero)});
     }
     clearPreview();redrawDc();
    };
    // R-20261211-001/002: the + (or − once there is a second terminal) sits at the right of the panel title and
    // is the same Core row button as the DC segment +/− (outline and shadow), so it is seen.
    const portButton=host=>{
     if(!host||!partner&&!candidates.length)return;
     host.classList?.add?.('dkts-pmu-port-host');
     const kind=partner?'remove':'add',label=partner?tr('移除第二端子','Remove the second terminal'):tr('添加第二端子','Add a second terminal');
     const button=units.action.create(host,{id:'dkts-pmu-port-'+kind,label:'',title:label,variant:'secondary',direct:true,
      onInvoke:partner?()=>{put(partnerKey,null);clearPreview();redrawDc();}:addPartner}).element;
     ctx.ui.parts.markRowButton(button,kind);
     button?.setAttribute?.('data-dkts-segment-icon',kind==='add'?'plus':'minus');
     button?.setAttribute?.('aria-label',label);
     button?.classList?.add('dkts-pmu-port-button');
    };
    const input=byBias?panel('时间扫描 · 单周期','Time sweep · One cycle',setup,portButton):panel('输入设置','Input settings',undefined,portButton);
    input?.classList?.add('dkts-pmu-port-panel');
    if(byBias)input?.classList?.add('dkts-pmu-time-settings');
    const loadLabel=tr('估计负载','Estimated load'),currentLabel=tr('电流量程','Current measurement range');
    const fixedRanges=(config,info)=>{
     const ranges=info.pmuVerified?hardware.getPmuCurrentRanges(Number(config.rangeV),info.withRpm).map(String):[];
     return [['',tr('选择量程','Select range')],...ranges.map(value=>[value,formatSi(value,'A')]),
      ...(config.currentRangeA&&!ranges.includes(config.currentRangeA)?
       [[config.currentRangeA,formatSi(config.currentRangeA,'A')+' · '+tr('待核验','Unverified')]]:[])];
    };
    const otherChannel=values.channel==='1'?'2':'1';
    const portLabel=(key,config)=>t(logicalNames[key])+' · '+pulsePort(p,{...values,...config,terminal:key}).resource;
    // Row 1: the terminal and its output; the + in the panel title adds the second terminal (row 2).
    const mainRow=dcLayout(input,'dkts-pmu-port-row');
    const mainSelect=(key,label,options)=>dcSelect(mainRow,label,String(values[key]),options.map(([value,label])=>({value,label})),
     value=>{put(key,value);render();},{key:'arb-'+key,path:(byBias?'pmu.':'')+key});
    mainSelect('terminal',tr('端子','Terminal'),['S','D','G'].filter(k=>k!==partner?.terminal&&mappedTo(k)!=='GNDU')
     .map(key=>[key,portLabel(key,{channel:values.channel})]));
    const port=pulsePort(p,values);
    // R-20261210-030: both rows always show 卡内通道 so their columns line up; a port that names its channel
    // (PMU1-2) shows it greyed.
    const channelField=(row,config,onChange,key,path)=>dcSelect(row,tr('卡内通道','Card channel'),
     pulsePort(p,{...values,...config}).match?.[3]||String(config.channel),[{value:'1',label:'CH1'},{value:'2',label:'CH2'}],
     onChange,{key,path,disabled:Boolean(pulsePort(p,{...values,...config}).match?.[3])});
    channelField(mainRow,values,value=>{put('channel',value);render();},'arb-channel',(byBias?'pmu.':'')+'channel');
    if(!byBias)mainSelect('rangeV',tr('电压量程','Voltage range'),[['10','10 V'],['40','40 V']]);
    pmuLoadChooser(mainRow,loadLabel,values.loadOhms,v=>put('loadOhms',v),render,
     (host,label)=>field(host,label,values.loadOhms,v=>{put('loadOhms',v);refresh();},'loadOhms'),'time-main');
    if(byBias)currentRangeControl=dcSelect(mainRow,currentLabel,values.currentRangeA,
     [{value:'',label:tr('请选择','Select')}],value=>{put('currentRangeA',value);refresh();},{key:'arb-currentRangeA'});
    else{
     mainSelect('currentRangeA',currentLabel,fixedRanges(values,port));
    }
    if(byBias){
     renderSamplingField(mainRow,draft,[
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
    }
    mainRow?.style?.setProperty?.('--dkts-port-fields',String(mainRow.children?.length||5));
    if(partner){
     const pc=values[partnerKey],secondRow=dcLayout(input,'dkts-pmu-port-row dkts-pmu-port-second');
     const putPartner=(key,value)=>put(partnerKey,{...values[partnerKey],[key]:value});
     const pathFor=key=>(byBias?'pmu.biasPartner.':'arbPartner.')+key;
     const second=dcSelect(secondRow,tr('端子','Terminal'),pc.terminal,candidates.map(key=>({value:key,label:portLabel(key,pc)})),
      value=>{putPartner('terminal',value);redrawDc();},{key:'pmu-second-terminal',path:pathFor('terminal')});
     timeHelp(second.label,tr('第二端子','Second terminal'),tr('两个端子须在同一块 PMU 卡的两个通道上（如 PMU1-1 与 PMU1-2）。',
      'Both terminals must use the two channels of one PMU card (such as PMU1-1 and PMU1-2).'));
     const pport=pulsePort(p,{...values,...pc});
     channelField(secondRow,pc,value=>{putPartner('channel',value);render();},'pmu-partner-channel',pathFor('channel'));
     if(!byBias)dcSelect(secondRow,tr('电压量程','Voltage range'),String(pc.rangeV),[{value:'10',label:'10 V'},{value:'40',label:'40 V'}],
      value=>{putPartner('rangeV',value);render();},{key:'pmu-partner-rangeV',path:pathFor('rangeV')});
     pmuLoadChooser(secondRow,loadLabel,pc.loadOhms,v=>putPartner('loadOhms',v),render,
      (host,label)=>field(host,label,pc.loadOhms,v=>{putPartner('loadOhms',v);refresh();},(byBias?'biasPartner.':'arbPartner.')+'loadOhms'),'time-second');
     if(byBias)partnerRangeControl=dcSelect(secondRow,currentLabel,pc.currentRangeA,[{value:'',label:tr('请选择','Select')}],
      value=>{putPartner('currentRangeA',value);refresh();},{key:'pmu-partner-currentRangeA',path:pathFor('currentRangeA')});
     else{
      dcSelect(secondRow,currentLabel,String(pc.currentRangeA),fixedRanges(pc,pport).map(([value,label])=>({value,label})),
       value=>{putPartner('currentRangeA',value);render();},{key:'pmu-partner-currentRangeA',path:pathFor('currentRangeA')});
     }
     // Both rows share one column count so the second lines up under the first.
     const columns=String(Math.max(mainRow?.children?.length||0,secondRow?.children?.length||0)||5);
     for(const row of [mainRow,secondRow])row?.style?.setProperty?.('--dkts-port-fields',columns);
     const link=byBias?secondRow:dcLayout(input,'dkts-waveform-voltage-link');
     const linkLabel=tr('电压关系','Voltage relation');
     const putFormula=formula=>put(partnerKey,{...values[partnerKey],voltageFormula:formula},pathFor('voltageFormula'));
     dcSelect(link,linkLabel,derived?'function':'manual',[
      {value:'manual',label:tr('独立设定','Independent')},
      {value:'function',label:pc.terminal+' = f('+values.terminal+')'}
     ],value=>{putFormula(value==='function'?(draft.voltageFormula||'getx()'):'');redrawDc();},{key:'waveform-voltage-relation'});
     if(derived){
      const label=pc.terminal+' = f('+values.terminal+')';
      const apply=event=>{
       const value=event.target.value.trim()||'getx()';
       if(value===values[partnerKey].voltageFormula)return;
       draft.voltageFormula=value;putFormula(value);redrawDc();
      };
      const formula=fsproField(link,{kind:'input',label,value:pc.voltageFormula,
       attributes:{'data-dkts-parameter-path':pathFor('voltageFormula')},onChange:apply});
      timeHelp(formula.label,label,tr('getx() 取主端子电压，例如 0.5*getx()。按各段端点计算，段内线性过渡。',
       'getx() is the main terminal voltage, e.g. 0.5*getx(). Each endpoint is calculated, with linear ramps between endpoints.'));
     }
    }
    if(byBias){
     const repeat=dcPanel(setup,tr('重复','Repeat'),'dkts-time-panel dkts-time-repeat');
     field(dcLayout(repeat,'dkts-time-grid-fields'),tr('循环次数','Cycles'),arb.loops,v=>change('loops',v),'biasSteps.loops');
    }
    // R-20261211-010: PUND parameters rebuild the 17 segments (wait, P, wait, U, wait, N, wait, D, wait).
    // A value is applied when it is committed (Enter or leaving the field), then the table is redrawn.
    if(!byBias&&values.pund){
     const pundPanel=panel('PUND 参数','PUND parameters',host,actions=>{
      if(!model.pundMatches(values))timeHelp(actions,tr('电荷计算','Charge calculation'),partner?
       tr('双通道记录原始数据。PUND 电荷计算目前仅支持单通道。','Dual-channel runs record raw data. PUND charge calculation currently uses single-channel runs.'):
       tr('当前段表与 PUND 参数不符。修改任一 PUND 参数可重建波形。','The segment table differs from the PUND settings. Edit a PUND parameter to regenerate it.'));
     });
     pundPanel?.classList?.add('dkts-pund-panel');
     // Same five-column row as the port row above, so the fields line up under it.
     const row=dcLayout(pundPanel,'dkts-pmu-port-row dkts-pund-row');
     row?.style?.setProperty?.('--dkts-port-fields','5');
     const apply=(key,value)=>{
      const next={...values.pund,[key]:String(value).trim()};
      try{
       putPreset('pund',next,{arb:model.pundArb(next),rateHz:model.pundRateHz(next)},
        key==='vp'?{rangeV:Math.abs(Number(next.vp))>10?'40':'10'}:{});
      }catch(error){ctx.status.set(error.message);}
      clearPreview();redrawDc();
     };
     const pundField=(key,label,help)=>{
      const f=scalarField(row,label,String(values.pund[key]??''),v=>apply(key,v),false,{'data-dkts-parameter-path':'pund.'+key});
      if(help)timeHelp(f.label,label,help);
     };
     pundField('vp',tr('幅值 Vp (V)','Amplitude Vp (V)'),tr('P、U 为 +Vp，N、D 为 −Vp。','P and U go to +Vp, N and D to −Vp.'));
     pundField('widthUs',tr('脉宽 (µs)','Width (µs)'));
     pundField('delayUs',tr('间隔 (µs)','Delay (µs)'),tr('每个脉冲前后都在 0 V 等待这么久。','The wait at 0 V before and after every pulse.'));
     pundField('areaUm2',tr('电容面积 (µm²)','Capacitor area (µm²)'),tr('可留空。填写后结果给出 Pr（µC/cm²）。','Optional. When set, the result also gives Pr (µC/cm²).'));
    }
    // R-20261211-016: P-E loop parameters rebuild the triangles.
    if(!byBias&&values.peLoop){
     const e=values.peLoop,pePanel=panel('P-E 参数','P-E parameters');
     pePanel?.classList?.add('dkts-pund-panel','dkts-pe-panel');
     const row=dcLayout(pePanel,'dkts-pmu-port-row dkts-pund-row');
     row?.style?.setProperty?.('--dkts-port-fields','5');
     const pulseRead=e.method==='pulse-read';
     const apply=(key,value)=>{
      let next={...e,[key]:String(value).trim()};
      // The write–read loop uses its own defaults and reads one mean per read pulse.
      if(key==='method'&&value==='pulse-read'&&e.method!=='pulse-read')
       next={...next,...model.PE_PULSE_READ,edgePercent:hardware.DEFAULT_PMU_EDGE_PERCENT};
      if(key==='method'&&value!=='pulse-read'&&e.method==='pulse-read')next={...next,vMax:model.PE_DEFAULTS.vMax};
      try{
       const program=model.peProgram(next),range=program.rangeV!==String(values.rangeV)?
        {rangeV:program.rangeV,currentRangeA:program.rangeV==='40'?'0.0001':'0.00001'}:{};
       putPreset('peLoop',next,program,{...range,mode:next.method==='pulse-read'?'spot':'waveform'});
       draft.arbBlock=0;draft.arbPage=0;}
      catch(error){ctx.status.set(error.message);}
      clearPreview();redrawDc();
     };
     const f1=dcSelect(row,tr('测量方式','Method'),String(e.method),[{value:'dhm',label:tr('PUND 修正（DHM）','PUND corrected (DHM)')},{value:'triangle',label:tr('单周期三角波','Single triangle cycle')},
      {value:'pulse-read',label:tr('脉冲写读回线','Pulsed write–read loop')}],
      v=>{apply('method',v);render();},{key:'pe-method',path:'peLoop.method'});
     timeHelp(f1.label,tr('测量方式','Method'),tr('PUND 修正：负预脉冲后打 P、U（+）和 N、D（−）四个三角波，用 P−U、N−D 的开关电流积分出剩余极化回线，去掉漏电和线性介电电荷，二维铁电漏电大时推荐。单周期三角波：负预脉冲后采一个完整 0→+V→0→−V→0，直接积分电流，回线包含介电和漏电。脉冲写读回线：写入脉冲按步长从 0 → +Vmax → −Vmax → 0 逐级变化，每个写入后打一个小读取脉冲，用读取电导对写入电压画回线。',
      'PUND corrected: after a negative pre-pulse, four triangles P, U (+) and N, D (−); the switching current P−U and N−D gives the remanent loop without leakage or linear dielectric charge. Recommended for leaky 2D ferroelectrics. Single triangle cycle: one full 0→+V→0→−V→0 cycle after the pre-pulse, integrated as measured, including dielectric and leakage charge. Pulsed write–read loop: write pulses step 0 → +Vmax → −Vmax → 0, each followed by a small read pulse; the read conductance against the write voltage gives the loop.'));
     const peField=(key,label,help)=>{
      const f=scalarField(row,label,String(e[key]??''),v=>apply(key,v),false,{'data-dkts-parameter-path':'peLoop.'+key});
      if(help)timeHelp(f.label,label,help);
     };
     if(pulseRead){
      peField('vMax',tr('写入范围 ± (V)','Write range ± (V)'),tr('写入电压在 ±这个值之间来回扫一圈。','Write voltages sweep a full loop within ± this value.'));
      peField('stepV',tr('写入步长 (V)','Write step (V)'),tr('相邻两次写入的电压差。一条回线 4 × 范围 / 步长 个写入，最多 255 个。','Voltage change between writes. A loop has 4 × range / step writes, at most 255.'));
      peField('writeUs',tr('写入脉宽 τ (µs)','Write width τ (µs)'),tr('每个写入脉冲的平顶时长。','Flat top of each write pulse.'));
      peField('vRead',tr('读取电压 (V)','Read voltage (V)'),tr('读取用小电压，不应改变器件状态。','A small voltage that does not change the state.'));
      peField('readUs',tr('读取脉宽 (µs)','Read width (µs)'),tr('取后 80 % 的平均电流算电导。','The conductance is the mean over the last 80 %.'));
      peField('gapUs',tr('间隔 (µs)','Gap (µs)'),tr('写入和读取之间在 0 V 等待的时间。','Wait at 0 V between write and read.'));
      const d=dcSelect(row,tr('先写方向','First direction'),String(e.direction||'positive'),[{value:'positive',label:tr('先正后负','Positive first')},{value:'negative',label:tr('先负后正','Negative first')}],
       v=>{apply('direction',v);render();},{key:'pe-direction',path:'peLoop.direction'});
      timeHelp(d.label,tr('先写方向','First direction'),tr('先正后负：0 → +V → −V → 0。先负后正：0 → −V → +V → 0。','Positive first: 0 → +V → −V → 0. Negative first: 0 → −V → +V → 0.'));
     }else{
     peField('vMax',tr('最大电压 (V)','Max voltage (V)'),tr('一般取 2–3 倍矫顽电压，回线顶部饱和即可。','Usually 2–3 times the coercive voltage, enough to saturate the loop.'));
     peField('freqHz',tr('频率 (Hz)','Frequency (Hz)'),tr('一个完整 0→+V→0→−V→0 周期的频率。二维铁电文献常用 100 Hz–5 kHz，默认 1 kHz。','Frequency of one full 0→+V→0→−V→0 cycle. 2D ferroelectric papers mostly use 100 Hz–5 kHz; default 1 kHz.'));
     peField('delayUs',tr('间隔 (µs)','Delay (µs)'),tr('预脉冲和各三角波之间在 0 V 等待的时间。','Wait at 0 V after the pre-pulse and between triangles.'));
     peField('wakeCycles',tr('唤醒循环','Wake-up cycles'),tr('测量前先跑这么多个不采样的双极三角波循环，0 表示不唤醒。','Unsampled bipolar triangle cycles before the measurement; 0 skips wake-up.'));
     peField('areaUm2',tr('电极面积 (µm²)','Electrode area (µm²)'),tr('上下电极重叠面积。默认 1257 µm² 即直径 40 µm 的圆形电极。','Overlap of top and bottom electrodes. The default 1257 µm² is a 40 µm diameter disc.'));
     peField('thicknessNm',tr('铁电层厚度 (nm)','Ferroelectric thickness (nm)'),tr('用来把电压换成电场 E = V / d。','Converts voltage to field, E = V / d.'));
     }
     if(!model.peMatches(values))timeHelp(pePanel,tr('波形已改动','Waveform edited'),tr(
      '分段表已和 P-E 参数不一致。测量照常执行，但不计算 P-E 回线；改任一 P-E 参数会重新生成波形。',
      'The segment table no longer matches the P-E parameters. The measurement still runs, but no P-E loop is calculated. Changing any P-E parameter rebuilds the waveform.'));
    }
    // R-20261211-015/-019: endurance is one cycle (a + and a − pulse) repeated, with reads taken a set number
    // of times. Program/erase is the same waveform with one program and one erase pulse, each read back.
    if(!byBias&&values.endurance){
     const e=values.endurance,progErase=e.purpose==='prog-erase';
     const apply=(key,value)=>{
      const next={...e,[key]:String(value).trim()};
      // Program/erase reads after every cycle.
      if(progErase&&key==='cycles')Object.assign(next,{readSpacing:'linear',readCount:next.cycles});
      try{
       const program=model.enduranceProgram(next),companion=values.arbPartner?.enduranceBias;
       putPreset('endurance',next,program,{rangeV:program.rangeV},companion?model.enduranceProgram(next,companion).arb:undefined);
       draft.arbBlock=0;draft.arbPage=0;}
      catch(error){ctx.status.set(error.message);}
      clearPreview();redrawDc();
     };
     // R-20261211-020: the two panels sit side by side, two fields to a line.
     const row=target=>{const r=dcLayout(target,'dkts-pmu-port-row dkts-pund-row');r?.style?.setProperty?.('--dkts-port-fields','2');return r;};
     const pair=dcLayout(host,'dkts-endurance-pair');
     const choose=(host,key,label,options,help)=>{
      const f=dcSelect(host,label,String(e[key]??''),options,v=>{apply(key,v);render();},{key:'endurance-'+key,path:'endurance.'+key});
      if(help)timeHelp(f.label,label,help);
     };
     const endField=(host,key,label,help)=>{
      const f=scalarField(host,label,String(e[key]??''),v=>apply(key,v),false,{'data-dkts-parameter-path':'endurance.'+key});
      if(help)timeHelp(f.label,label,help);
     };
     const owner=' · '+values.terminal+' '+t(logicalNames[values.terminal]);
     const cyclePanel=panel((progErase?'编程与擦除脉冲':'单循环')+owner,(progErase?'Program and erase pulses':'Single cycle')+owner,pair);
     cyclePanel?.classList?.add('dkts-pund-panel','dkts-endurance-panel');
     const pulses=row(cyclePanel);
     endField(pulses,'vPlus',progErase?tr('编程电压 (V)','Program voltage (V)'):tr('正脉冲电压 (V)','+ pulse voltage (V)'));
     endField(pulses,'widthUs',progErase?tr('编程脉宽 (µs)','Program width (µs)'):tr('正脉冲脉宽 (µs)','+ pulse width (µs)'));
     endField(pulses,'vMinus',progErase?tr('擦除电压 (V)','Erase voltage (V)'):tr('负脉冲电压 (V)','− pulse voltage (V)'));
     endField(pulses,'widthMinusUs',progErase?tr('擦除脉宽 (µs)','Erase width (µs)'):tr('负脉冲脉宽 (µs)','− pulse width (µs)'),
      tr('留空则与正脉冲相同。','Empty uses the + width.'));
     const edges=row(cyclePanel);
     endField(edges,'gapUs',tr('脉冲间隔 (µs)','Gap (µs)'),tr('每个脉冲之后在 0 V 等待的时间。','The wait at 0 V after each pulse.'));
     if(partner){
      const owner=' · '+partner.terminal+' '+t(logicalNames[partner.terminal]);
      const presetMatches=model.enduranceMatches({...values,arbPartner:null});
      const gate=panel((progErase?'编程与擦除脉冲':'单循环')+owner,(progErase?'Program and erase pulses':'Single cycle')+owner,pair,
       actions=>timeHelp(actions,tr('伴随端子','Companion terminal'),derived?
        tr('电压由函数计算，见段表。','Voltage follows the function. See the segment table.'):presetMatches?
        tr('修改后按主端子的脉宽、边沿及读取时序生成伴随波形。','Editing regenerates the companion waveform using the primary pulse and read timing.'):
        tr('当前为自定义段表。请直接编辑伴随端电压。','This is a custom waveform. Edit companion voltages in the segment table.')));
      gate?.classList?.add('dkts-endurance-panel');
      const fields=row(gate),fixed=derived||!presetMatches;
      const voltage=(key,label)=>scalarField(fields,label,fixed?'—':(partner.enduranceBias?.[key]??'0'),value=>{
       const prior=values.arbPartner,next={...prior.enduranceBias,[key]:String(value).trim()};
       try{
        const {arb}=model.enduranceProgram(values.endurance,next);
        put('arbPartner',{...prior,enduranceBias:next,arb},'arbPartner.enduranceBias.'+key);
        redrawDc();
       }catch(error){ctx.status.set(error.message);}
      },false,{'data-dkts-parameter-path':'arbPartner.enduranceBias.'+key},fixed);
      voltage('vPlus',progErase?tr('编程电压 (V)','Program voltage (V)'):tr('正脉冲电压 (V)','+ pulse voltage (V)'));
      voltage('vMinus',progErase?tr('擦除电压 (V)','Erase voltage (V)'):tr('负脉冲电压 (V)','− pulse voltage (V)'));
      if(progErase||e.readType==='resistance')voltage('vRead',tr('读取电压 (V)','Read voltage (V)'));
     }
     const readPanel=panel(progErase?'读取与重复':'循环与读取',progErase?'Read and repeat':'Cycles and reads',pair,actions=>{
      if(!progErase)try{
       const points=model.enduranceCheckpoints(e).filter(c=>c>0),show=points.length>8?[...points.slice(0,4),'…',...points.slice(-2)]:points;
       timeHelp(actions,tr('读取时点','Read checkpoints'),
        tr('在第 ','Reads after cycle ')+show.map(c=>c==='…'?c:Number(c).toLocaleString(ws.language)).join(tr('、',', '))+
        tr(' 次循环后读取，共 ',' · ')+points.length+tr(' 次',' reads'));
      }catch{}
      if(!model.enduranceMatches(values))timeHelp(actions,tr('波形已改动','Waveform edited'),tr(
       '主端子段表与设定不一致或正使用双通道，当前不计算 Pr 或电阻。',
       'Per-read Pr or resistance is unavailable with an edited primary waveform or two active channels.'));
     });
     readPanel?.classList?.add('dkts-pund-panel','dkts-endurance-panel');
     const loop=row(readPanel);
     endField(loop,'cycles',progErase?tr('重复次数','Repeats'):tr('循环次数','Cycles'),progErase?tr('编程、擦除各一次为一轮，每轮都读取。','One program and one erase per repeat, each read back.'):
      tr('一次循环 = 一个正脉冲加一个负脉冲。','One cycle is one + pulse and one − pulse.'));
     if(!progErase){
      if(e.readCount===undefined&&e.perDecade!==undefined)endField(loop,'perDecade',tr('每十倍读取点','Reads per decade'));
      else{
       choose(loop,'readSpacing',tr('读取分布','Read spacing'),[{value:'log',label:tr('对数','Logarithmic')},{value:'linear',label:tr('等间隔','Even')}]);
       endField(loop,'readCount',tr('读取次数','Read count'));
      }
      choose(loop,'readMode',tr('读取之间','Between reads'),[{value:'pulse',label:tr('断电','Power off')},{value:'continuous',label:tr('不断电','Bias on')}],
       tr('断电：两次读取之间输出回到 0 V，读取点单独打一次读取。不断电：不另加读取，在读取点采下正在进行的那个循环；测电阻时脉冲间隔停在读取电压，输出全程不回 0 V。',
        'Off: the output returns to 0 V and each read is a separate read. On: no separate read; the running cycle is sampled at each read point. For resistance the output rests at the read voltage between pulses.'));
     }
     const reading=loop;
     if(!progErase)choose(reading,'readType',tr('读取内容','Read'),[{value:'pund',label:tr('极化电荷（铁电）','Polarization (ferroelectric)')},{value:'resistance',label:tr('电阻（阻变 / 相变）','Resistance (RRAM / PCM)')}]);
     if(progErase||e.readType==='resistance'){
      endField(reading,'vRead',values.terminal+' · '+tr('读取电压 (V)','Read voltage (V)'),tr('读取用小电压，不应改变器件状态。','A small voltage that does not change the state.'));
      endField(reading,'readWidthUs',tr('读取时长 (µs)','Read time (µs)'),tr('取后 80 % 的平均值算电阻。','R is the average over the last 80 %.'));
     }else endField(reading,'areaUm2',tr('电容面积 (µm²)','Capacitor area (µm²)'),tr('可留空。填写后给出 Pr（µC/cm²）随循环的变化。','Optional. When set, Pr (µC/cm²) is given against cycles.'));
    }
    const showDetails=draft.arbSegmentView==='raw';
    const levelView=!byBias&&!showDetails;
    const pageFor=count=>Math.max(0,Math.min(Math.ceil(count/32)-1,draft.arbPage||0));
    const tableHeader=count=>actions=>timingTableHeader(actions,{showDetails,count,page:pageFor(count),
     onToggle:()=>{draft.arbSegmentView=showDetails?'level':'raw';draft.arbPage=0;redrawDc();},
     onPage:value=>{draft.arbPage=value;redrawDc();}});
    const controls=dcLayout(host,'dkts-sequence-and-edges');
    if(!byBias){
     const sequencePanel=panel('序列组合','Sequence list',controls);
     sequencePanel.classList?.add('dkts-arb-sequence-controls');
     const sequenceLabel=cycleSeries?tr('查看单循环','View one cycle'):tr('编辑序列','Edit sequence');
     const sequenceOptions=()=>distinctBlocks.map(({block,index},i)=>({
      value:String(index),label:cycleSeries?tr('阶段 ','Phase ')+(i+1):(index+1)+' · '+block.loops+' '+tr('次','repeats')
     }));
     const sequence=dcSelect(sequencePanel,sequenceLabel,String(selected),sequenceOptions(),v=>{
      draft.arbBlock=Number(v);draft.arbPage=0;delete draft.arbPreviewBlock;draft.arbPreviewSegment='';redrawDc();
     },{key:'arb-block'});
     timeHelp(sequence.label,sequenceLabel,tr(
      '选择要编辑的序列。下方段表随之切换，时序预览可以单独筛选。实机按编号执行全部序列。',
      'Choose the sequence to show in the segment table. The preview has its own filters. The instrument runs every sequence in order.'));
     if(!cycleSeries){
     const repeatLabel=tr('序列重复次数','Sequence repeats');
     const repeats=field(sequencePanel,repeatLabel,arb.loops,v=>{
      change('loops',v);
      sequence.setOptions?.(blockList().map((block,index)=>({value:String(index),label:(index+1)+' · '+block.loops+' '+tr('次','repeats')})),{value:String(selected)});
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
       putArb({blocks:[...currentBlocks,{loops:'1',segments:Array.from({length:3},()=>({...segment}))}]});
       draft.arbBlock=currentBlocks.length;draft.arbPage=0;render();
      }});
     if(blocks.length>1)units.action.create(actions,{id:'dkts-arb-block-remove',label:tr('删除当前序列','Remove sequence'),
      variant:'quiet',direct:true,onInvoke:()=>{
       const withoutSelected=blocks=>blocks.filter((_,i)=>i!==selected);
       const next={blocks:withoutSelected(blockList())};
       const companion=partner?{blocks:withoutSelected(partnerBlocks())}:undefined;
       putArb(linkLevels(next),companion?linkLevels(companion):undefined);
       draft.arbBlock=Math.max(0,selected-1);draft.arbPage=0;clearPreview();redrawDc();
      }});
     }
    }
    if(!isTriangle){
     const defaultPercent=hardware.DEFAULT_PMU_EDGE_PERCENT;
     const applied=byBias?arb.edgePercent:preset?values[preset].edgePercent:values.arbEdgePercent;
     let proposed=draft.pmuEdgeCandidate??applied??defaultPercent;
     const edges=panel('上升／下降沿','Rise and fall',controls);
     edges?.classList?.add('dkts-waveform-edge-controls');
     const label=tr('占脉宽 (%)','% of pulse width');
     const apply=percent=>{
      draft.pmuEdgeCandidate=percent;
      try{
       let next;
       if(byBias)next={...values,biasSteps:{...values.biasSteps,edgePercent:percent}};
       else if(preset){
        const parameters={...values[preset],edgePercent:percent};
        const program=preset==='pund'?{arb:model.pundArb(parameters),rateHz:model.pundRateHz(parameters)}:
         preset==='endurance'?model.enduranceProgram(parameters):model.peProgram(parameters);
        const companion=partner&&(preset==='endurance'&&partner.enduranceBias?
         model.enduranceProgram(parameters,partner.enduranceBias).arb:syncPartnerArb(program.arb,partner.arb));
        next={...values,[preset]:parameters,arbEdgePercent:'',arb:program.arb,rateHz:program.rateHz,
         ...(partner?{arbPartner:{...partner,arb:companion}}:{})};
       }else{
        const result=model.retimeArbEdges(values.arb,partner?.arb,percent);
        next={...values,arbEdgePercent:percent,arb:result.arb,...(partner?{arbPartner:{...partner,arb:result.companion}}:{})};
       }
       model.timedSummary('pulse',next,timingContext());
       Object.assign(values,next);
       put(byBias?'biasSteps':'arb',byBias?next.biasSteps:next.arb);
       delete draft.pmuEdgeCandidate;
       delete draft.pmuEdgeIssue;
       redrawDc();
      }catch(error){draft.pmuEdgeIssue=error.message;showEdgeProposal();}
     };
     const ratio=field(edges,label,proposed,v=>{proposed=v.trim();apply(proposed);},
      byBias?'biasSteps.edgePercent':'edgePercent',false,false,false);
     ratio.control?.setAttribute('inputmode','decimal');
     timeHelp(ratio.label,label,tr('按各脉冲的平顶时长分别计算，采用通过校验的比例。',
      'Calculated from each pulse’s flat top. A new percentage is applied after validation.'));
     const result=dcInput(edges,tr('计算边沿 (µs)','Calculated edges (µs)'),'—',null,{readOnly:true,key:'pmu-edge-result'});
     const notice=units.note.create(edges,{variant:'warning',className:'dkts-edge-notice',text:''});
     units.action.create(edges,{id:'dkts-reset-edge-percent',label:tr('恢复 0.1%','Reset to 0.1%'),variant:'quiet',direct:true,onInvoke:()=>{
      proposed=defaultPercent;ratio.setValue(proposed);apply(proposed);
     }});
     function showEdgeProposal(){
      try{
       const b=byBias?blocks.flatMap(block=>block.segments.map(row=>row.durationUs)):
        preset==='pund'?[values.pund.widthUs]:preset==='endurance'?
         [values.endurance.widthUs,values.endurance.widthMinusUs||values.endurance.widthUs,
          ...(values.endurance.readType==='resistance'?[values.endurance.readWidthUs]:[])]:
         preset==='peLoop'?[values.peLoop.writeUs,values.peLoop.readUs]:
          blocks.flatMap((block,index)=>model.arbEdgeBases(block,partnerBlocks()[index])).filter(value=>value!=null);
       const times=b.map(width=>hardware.pulseEdgeUs(width,proposed));
       const min=Math.min(...times),max=Math.max(...times);
       result.control.value=times.length?(min===max?String(min):min+'–'+max):'—';
       const below=b.some(width=>Number(width)*Number(proposed)/100<0.02-1e-12);
       notice.textContent=draft.pmuEdgeIssue||(below?tr('计算值低于 PMU 段时长下限，请增大比例。','Calculated edge is below the PMU segment minimum. Increase the percentage.'):'');
      }catch(error){result.control.value='—';notice.textContent=error.message;}
      notice.hidden=!notice.textContent;
     }
     showEdgeProposal();
    }
    sequenceLayout=dcLayout(host,byBias?'dkts-bias-step-layout':'dkts-bias-step-layout dkts-arb-workspace');
    if(byBias)sequenceLayout?.setAttribute('data-dkts-bias-timing','true');
    if(levelView){
     const startLevel=String(selected===0?(arb.segments[0]?.startV??'0'):(blocks[selected-1].segments.at(-1)?.stopV??'0'));
     const paired=partnerBlocks(),rows=model.arbLevelRows(arb,paired[selected]);
     const bases=model.arbEdgeBases(arb,paired[selected]);
     let offset=0;
     const shownRows=rows.map((r,i)=>{
      const first=offset;offset+=(r.ramp?1:0)+(r.hold?1:0);
      return {r,i,first};
     }).filter(({r,first})=>r.hold||bases[first]==null);
     const startPartner=partner?String(selected===0?paired[0].segments[0].startV:paired[selected-1].segments.at(-1).stopV):undefined;
     const seq=panel('时序段表 · 单循环','Sequence segments · One cycle',sequenceLayout,tableHeader(shownRows.length));
     const totalOther=blocks.reduce((n,b,i)=>n+(i===selected?0:b.segments.length),0);
     // Rebuild this sequence from its rows, then the later ones from where each one now starts.
     const commit=next=>{
      let previous=startLevel,previousPartner=startPartner;
      const all=[],other=[];
      blockList().forEach((block,b)=>{
       if(b<selected){all.push(block);if(partner)other.push(paired[b]);return;}
       const rowsToBuild=b===selected?next:model.arbLevelRows(block,paired[b]);
       const combined=model.arbFromLevelRows(rowsToBuild,previous,previousPartner);
       const segments=combined.map(({partnerStartV,partnerStopV,...segment})=>segment);
       all.push({...block,segments});
       previous=segments.at(-1)?.stopV??previous;
       if(partner){
        other.push({...paired[b],segments:combined.map(({partnerStartV,partnerStopV,...segment})=>({
         ...segment,startV:partnerStartV,stopV:partnerStopV
        }))});
        previousPartner=combined.at(-1)?.partnerStopV??previousPartner;
       }
      });
      draft.arbPreviewSegment='';
      putArb({blocks:all},partner?{blocks:other}:undefined);redrawDc();
     };
     const withRow=(i,patch)=>rows.map((r,j)=>j===i?{...r,...patch}:r);
     const pageIndex=pageFor(shownRows.length);
     const table=dcLayout(seq,'dkts-bias-step-table dkts-level-table'+(partner?' dkts-bias-pair-table':''));
     const header=dcLayout(table,'dkts-bias-step-header dkts-bias-step-row dkts-time-column-head');
     const levelLabel=values.terminal+' · '+t(logicalNames[values.terminal])+' (V)';
     const partnerLabel=partner?partner.terminal+' · '+t(logicalNames[partner.terminal])+' (V)':'';
     const heads=[[tr('行','Row'),null],
      [tr('平顶 (µs)','Flat top (µs)'),tr('到达电平后保持的时间。填 0 表示只有边沿，例如三角波。','How long the level is held. 0 leaves only the edge, as in a triangle wave.')],
      [levelLabel,tr('本行结束电压。电压改变时自动插入边沿。','End voltage. A voltage change inserts an edge automatically.')],
      ...(partner?[[partnerLabel,derived?tr('由主端子电压计算。','Calculated from the main terminal voltage.'):null]]:[]),
      [tr('测量','Measure'),tr('测这一行的哪一部分：平顶、边沿或两者，窗口覆盖整个部分。需要只测一部分时，切换到「按段显示」设置窗口。',
       'Which part of the row is measured: flat top, edge or both, over the whole part. For a partial window, switch to the per-segment view.')]];
     heads.forEach(([label,help])=>{
      if(!help){units.note.create(header,{variant:'meta',text:label});return;}
      const caption=dcLayout(header,'dkts-bias-column-caption');
      units.note.create(caption,{variant:'meta',text:label});
      timeHelp(caption,label,help);
     });
     shownRows.slice(pageIndex*32,(pageIndex+1)*32).forEach(({r,i,first},index)=>{
      const displayIndex=pageIndex*32+index+1;
      const row=dcLayout(table,'dkts-bias-step-row');
      row?.setAttribute?.('data-dkts-level-row',String(displayIndex));
      units.note.create(row,{variant:'meta',text:String(displayIndex)});
      const labelFor=label=>tr('第 ','Row ')+(i+1)+tr(' 行 · ',' · ')+label;
      const segPath=k=>path+'.segments.'+k+'.';
      const input=(label,value,onCommit,fieldPath,disabled=false,placeholder='',readOnly=false)=>{
       const f=scalarField(row,label,String(value),v=>onCommit(String(v).trim()),disabled,{'data-dkts-parameter-path':fieldPath},readOnly,false);
       f.control?.setAttribute?.('aria-label',labelFor(label));
       if(placeholder)f.control?.setAttribute?.('placeholder',placeholder);
       return f;
      };
      input(tr('时长 (µs)','Duration (µs)'),r.hold?r.holdUs:r.edgeUs,v=>{if(v!==r.holdUs)commit(withRow(i,{holdUs:v}));},
       segPath(first+(r.ramp?1:0))+'durationUs',false,'0',cycleSeries||!r.hold);
      const voltageChange=key=>v=>{if(v!==''&&Number.isFinite(Number(v))&&Number(v)!==Number(r[key]))commit(withRow(i,{[key]:v}));};
      input(levelLabel,r.level,voltageChange('level'),segPath(first)+'stopV',false,'',cycleSeries);
      if(partner)input(partnerLabel,derived?(resolvedPartnerBlocks[selected]?.segments[first]?.stopV??''):r.partnerLevel,
       voltageChange('partnerLevel'),'arbPartner.arb.blocks.'+selected+'.segments.'+first+'.stopV',false,'—',derived||cycleSeries);
      let value=r.measure;
      if(!r.ramp&&(value==='all'||value==='edge'))value='top';
      if(!r.hold&&(value==='all'||value==='top'))value='edge';
      const options=[{value:'off',label:tr('关','Off')},
       ...(r.hold?[{value:'top',label:tr('平顶','Flat top')}]:[]),
       ...(r.ramp?[{value:'edge',label:tr('边沿','Edge')}]:[]),
       ...(r.ramp&&r.hold?[{value:'all',label:tr('边沿+平顶','Edge + top')}]:[]),
       ...(value==='custom'?[{value:'custom',label:tr('自定义窗口','Custom window')}]:[])];
      dcSelect(row,tr('测量','Measure'),value,options,v=>commit(withRow(i,{measure:v})),{key:'level-measure-'+i,ariaLabel:labelFor(tr('测量','Measure')),disabled:cycleSeries});
      if(cycleSeries)return;
      const without=rows.filter((_,j)=>j!==i);
      const remaining=model.arbFromLevelRows(without,startLevel,startPartner).length;
      const remove=units.action.create(row,{id:'dkts-level-remove-'+i,label:'−',variant:'secondary',direct:true,
       enabled:remaining>=3,onInvoke:()=>commit(without)}).element;
      ctx.ui.parts.markRowButton(remove,'remove');
      remove?.setAttribute?.('aria-label',tr('删除第 ','Remove row ')+(i+1)+tr(' 行',''));
     });
     if(!cycleSeries&&totalOther+arb.segments.length<2046)
      units.action.create(seq,{id:'dkts-level-add',label:'＋ '+tr('新增一行','Add row'),variant:'secondary',className:'dkts-bias-step-add',direct:true,
       onInvoke:()=>{
        const last=rows.at(-1);
        draft.arbPage=Math.floor(shownRows.length/32);
        commit([...rows,{level:last?.level??startLevel,edgeUs:'',holdUs:'10',measure:'off',ramp:null,hold:null}]);
       }});
    }
    if(byBias&&showDetails){
     let segments=[],second=[];
     try{
      segments=hardware.segmentArbPreview(resolved,0,timingContext()).segments;
      if(partner)second=hardware.segmentArbPreview(hardware.biasStepChannel(resolved,1),0,timingContext()).segments;
     }catch{}
     const holds=segments.map((seg,i)=>({seg,other:second[i]})).filter(({seg,other})=>
      seg.startV===seg.stopV&&(!other||other.startV===other.stopV));
     const start=pageFor(holds.length)*32;
     const seq=panel('分段偏置表 · 单循环','Bias segments · One cycle',sequenceLayout,tableHeader(holds.length));
     const table=dcLayout(seq,'dkts-bias-step-table dkts-bias-details'+(partner?' dkts-bias-pair-table':''));
     const terminalLabel=key=>key+' · '+t(logicalNames[key])+' (V)';
     const detailRow=(cells,heading=false)=>{
      const row=dcLayout(table,'dkts-bias-step-row'+(heading?' dkts-bias-step-header dkts-time-column-head':''));
      for(const [index,value] of cells.entries()){
       if(heading||!index)units.note.create(row,{variant:'meta',text:String(value)});
       else dcInput(row,false,String(value),null,{readOnly:true,terminal:labels[index]});
      }
     };
     const labels=[tr('段','No.'),tr('起始 (µs)','Start (µs)'),tr('时长 (µs)','Duration (µs)'),
      terminalLabel(values.terminal),...(partner?[terminalLabel(partner.terminal)]:[]),tr('测量窗口 (µs)','Window (µs)')];
     detailRow(labels,true);
     holds.slice(start,start+32).forEach(({seg,other},i)=>detailRow([start+i+1,seg.startTicks/100,(seg.endTicks-seg.startTicks)/100,
      seg.stopV,...(other?[other.stopV]:[]),
      seg.window?(seg.window.startTicks-seg.startTicks)/100+'–'+(seg.window.endTicks-seg.startTicks)/100:'—']));
    }
    if(!levelView&&(!byBias||!showDetails)){
    const rawEdges=byBias?[]:model.arbEdgeBases(arb,partnerBlocks()[selected]);
    const rowIndices=arb.segments.map((_,i)=>i).filter(i=>rawEdges[i]==null);
    const count=rowIndices.length;
    const seq=panel(byBias?'分段偏置表 · 单循环':'时序段表 · 单循环',byBias?'Bias segments · One cycle':'Sequence segments · One cycle',sequenceLayout,tableHeader(count));
    const pageIndex=pageFor(count);
    // A waveform row ends at its level: the segment runs from the previous level to this one, so an equal
    // level holds and a different one ramps. The next row (and sequence) starts where this one stops.
    const setLevel=(arbValue,i,v)=>({blocks:blocksOf(arbValue).map((block,b)=>b!==selected?block:
     {...block,segments:block.segments.map((s,j)=>j===i?{...s,stopV:v}:s)})});
    const editMain=(i,key,val)=>{
     if(byBias){change('segments',values.biasSteps.segments.map((s,j)=>j===i?{...s,[key]:val}:s));return;}
     if(key==='stopV'){putArb(linkLevels(setLevel(values.arb,i,val)));refresh();return;}
     change('segments',blockList()[selected].segments.map((s,j)=>j===i?{...s,[key]:val}:s));
    };
    const editPartner=(i,val)=>{
     if(byBias){change('segments',values.biasSteps.segments.map((s,j)=>j===i?{...s,partnerBiasV:val}:s));return;}
     put('arbPartner',{...values.arbPartner,arb:linkLevels(setLevel(values.arbPartner.arb,i,val))});refresh();
    };
    const levelOf=(i,which)=>{
     if(!which)return byBias?arb.segments[i].biasV:arb.segments[i].stopV;
     if(byBias)return (derived?resolved?.biasSteps:values.biasSteps)?.segments[i]?.partnerBiasV??(derived?'':'0');
     return (derived?resolvedPartnerBlocks:partnerBlocks())[selected]?.segments[i]?.stopV??(derived?'':'0');
    };
    const terminals=[values.terminal,...(partner?[values[partnerKey].terminal]:[])];
    const table=dcLayout(seq,'dkts-bias-step-table'+(partner?' dkts-bias-pair-table':''));
    const levelLabel=terminal=>terminal+' · '+t(logicalNames[terminal])+' (V)';
    const header=dcLayout(table,'dkts-bias-step-header dkts-bias-step-row dkts-time-column-head');
    const holdLabel=byBias?['保持 (µs)','Hold (µs)']:['时长 (µs)','Duration (µs)'];
    const columns=[['段','No.'],holdLabel,...terminals.map(term=>[levelLabel(term),levelLabel(term)]),['测量','Measure'],
     ['起点 (µs)','Start (µs)'],['终点 (µs)','Stop (µs)']];
    columns.forEach(([zh,en],index)=>{
     const label=tr(zh,en);
     if(index===terminals.length+2||!byBias&&index===2){
      const caption=dcLayout(header,'dkts-bias-column-caption');
      units.note.create(caption,{variant:'meta',text:label});
      timeHelp(caption,label,index===2?tr('段结束时的电平。每段从上一段的电平线性变到这个值；与上一段相同就是保持。',
       'The level at the end of the segment. Each segment ramps from the previous level to this one; the same level holds.'):
       byBias?tr('启用后可设置测量窗口。终点留空表示段末。','Enable to set the measurement window. Leave the stop blank for the segment end.'):
       tr('启用后填写段内测量窗口。','Enable to set the measurement window within this segment.'));
     }else units.note.create(header,{variant:'meta',text:label});
    });
    for(let position=pageIndex*32;position<Math.min(count,(pageIndex+1)*32);position++){
     const i=rowIndices[position];
     const s=arb.segments[i],row=dcLayout(table,'dkts-bias-step-row');
     row?.setAttribute?.(byBias?'data-dkts-bias-row':'data-dkts-arb-row',String(position+1));
     units.note.create(row,{variant:'meta',text:String(position+1)});
     const rowPath=path+'.segments.'+i+'.';
     const labelFor=label=>tr('段 ','Segment ')+(i+1)+' · '+label;
     const duration=field(row,tr(...holdLabel),s.durationUs,v=>editMain(i,'durationUs',v),rowPath+'durationUs',false,!byBias);
     duration.control?.setAttribute('aria-label',labelFor(tr(...holdLabel)));
     terminals.forEach((term,which)=>{
      const key=which?(byBias?'partnerBiasV':'stopV'):(byBias?'biasV':'stopV');
      const label=levelLabel(term),input=field(row,label,levelOf(i,which),v=>{
       if(which)editPartner(i,v);
       else{editMain(i,key,v);if(derived)redrawDc();}
      },which&&!byBias?'arbPartner.arb.blocks.'+selected+'.segments.'+i+'.stopV':rowPath+key,
      false,!byBias||Boolean(which&&derived),!derived);
      input.control?.setAttribute('aria-label',labelFor(label));
      if(which&&derived)input.control?.setAttribute('placeholder','—');
     });
     dcSelect(row,tr('测量','Measure'),s.measure?'on':'off',[
      {value:'off',label:byBias?tr('不测量','Off'):tr('关','Off')},{value:'on',label:byBias?tr('测量','On'):tr('开','On')}
     ],v=>{editMain(i,'measure',v==='on');redrawDc();},{key:'arb-measure-'+i,ariaLabel:labelFor(tr('测量','Measure')),disabled:cycleSeries});
     for(const [key,zh,en] of [['measureStartUs','测量起点 (µs)','Measure start (µs)'],
      ['measureStopUs','测量终点 (µs)','Measure stop (µs)']]){
      const label=tr(zh,en),input=field(row,label,s.measure?s[key]:'',v=>editMain(i,key,v),rowPath+key,!s.measure,cycleSeries);
      input.control?.setAttribute('placeholder',byBias&&s.measure&&key==='measureStopUs'?tr('段末','Segment end'):'—');
      input.control?.setAttribute('aria-label',labelFor(label));
     }
     if(!byBias)continue;
     const remove=units.action.create(row,{id:'dkts-arb-remove-'+i,label:'−',variant:'secondary',direct:true,
      enabled:count>(byBias?1:3),onInvoke:()=>{
       draft.arbPreviewSegment='';
       if(byBias)change('segments',values.biasSteps.segments.filter((_,j)=>i!==j));
       else{
        const remove=blocks=>linkLevels({blocks:blocks.map((block,b)=>b===selected?{
         ...block,segments:block.segments.filter((_,j)=>i!==j)
        }:block)});
        putArb(remove(blockList()),partner?remove(partnerBlocks()):undefined);
       }
       redrawDc();
      }}).element;
     ctx.ui.parts.markRowButton(remove,'remove');
     remove?.setAttribute?.('aria-label',tr('删除段 ','Remove segment ')+(i+1));
    }
    if(byBias&&blocks.reduce((n,b)=>n+b.segments.length,0)<2048)
     units.action.create(seq,{id:'dkts-arb-add',label:'＋ '+(byBias?tr('新增时间段','Add time segment'):tr('新增时序段','Add segment')),
      variant:'secondary',className:'dkts-bias-step-add',direct:true,onInvoke:()=>{
       const segments=blockList()[selected].segments,last=segments.at(-1);
       const voltage=byBias?{biasV:last.biasV,...(partner?{partnerBiasV:last.partnerBiasV??'0'}:{})}:{startV:last.stopV,stopV:last.stopV};
       const next=[...segments,{...voltage,durationUs:'10',measure:false,measureStartUs:'0',measureStopUs:byBias?'':'0'}];
       if(byBias)change('segments',next);
       else putArb(linkLevels({blocks:blockList().map((block,b)=>b===selected?{...block,segments:next}:block)}));
       draft.arbPage=Math.floor(count/32);redrawDc();
       late.focusParameter(path+'.segments.'+count+'.'+(byBias?'biasV':'stopV'));
      }});
    }
   }else if(ws.editorSection==='target'){
    const event=panel('测量事件','Measure event');
    for(const [label,config,isPartner] of [[t(logicalNames[values.terminal]),values,false],...(partner?[[t(logicalNames[partner.terminal]),byBias?partnerConfig():partner,true]]:[])]){
     const acquisition=dcSelect(event,label+' · '+tr('采样方式','Acquisition'),config.mode,[
      {value:'spot',label:tr('窗口均值','Spot mean')},{value:'waveform',label:tr('窗口波形','Waveform')}
     ],v=>{if(isPartner)put(partnerKey,{...values[partnerKey],mode:v});else put('mode',v);refresh();},{key:'arb-mode-'+label});
     if(byBias)timeHelp(acquisition.label,tr('采样方式','Acquisition'),tr(
      '窗口均值每窗返回一条，波形返回逐点数据。','Spot mean returns one result per window. Waveform returns each sample.'));
     // R-20261208-023: say what the choice gives, without hovering.
     if(byBias)modeNotes.push([units.note.create(event,{variant:'meta',text:perWindowText(config)}),isPartner]);
    }
    if(!byBias)field(event,tr('采样率 (Sa/s)','Sample rate (Sa/s)'),values.rateHz,v=>{put('rateHz',v);refresh();},'rateHz');
   }else{
    const strategy=panel('测量策略','Strategy');
    if(byBias)rangeDisplay=dcInput(strategy,tr('电压量程（自动）','Auto voltage range'),'—',null,{key:'pmu-auto-range',readOnly:true}).control;
    if(!byBias){
     const timing=dcLayout(strategy,'dkts-bias-column-caption');
     units.note.create(timing,{variant:'meta',text:'4225-PMU'});
     timeHelp(timing,'4225-PMU',tr('序列与重复次数由仪器执行。','The instrument executes the sequences and repeats.'));
    }
   }
   function perWindowText(config,known){
    let s=known;
    if(!s)try{s=model.timedSummary('pulse',config,timingContext());}catch{s=null;}
    if(config.mode!=='waveform')return tr('窗口均值：每个测量段 1 点（逐点数据请在「目标 → 采样方式」选窗口波形）','Spot mean: 1 point per measured segment (choose Waveform under Target → Acquisition for every sample)');
    const each=s?.records?Math.round(s.estimatedRecords/s.records):null;
    return tr('窗口波形：每个测量段约 ','Waveform: about ')+(each??'—')+tr(' 点',' points per measured segment');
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
   if(ws.editorSection==='sweep'){
    plot=createPlanPlot(sequenceLayout||host,p,tr('时序预览','Sequence preview'),byBias?tr('时间 (µs)','Time (µs)'):tr('预览时间 (µs)','Preview time (µs)'),tr('计划偏置 (V)','Planned bias (V)'),()=>data,
     ()=>[{id:'dkts-plan-windows',label:(draft.hideWindows?'':'✓ ')+tr('测量窗口','Acquisition windows'),onInvoke:()=>{
      draft.hideWindows=!draft.hideWindows;draw();
     }}],byBias||cycleSeries?undefined:renderPreviewFilters);
   }
   function draw(){
    if(!plot)return;
    data=emptyPlanPlot();
    try{
     const config=model.resolveTimingVoltages(values);
     const segments=byBias?hardware.segmentArbPreview(config,selected,timingContext()).segments:
      hardware.segmentArbTimeline(config,previewBlock===''?null:Number(previewBlock)).filter(segment=>
       !draft.arbPreviewSegment||draft.arbPreviewSegment===segment.sequence+'.'+segment.index);
     const terminal=config.terminal,resource=pulsePort(p,config).resource;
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
     if(byBias&&values.biasPartner){
      const second=hardware.biasStepChannel(config,1),secondTerminal=second.terminal;
      const secondPoints=hardware.segmentArbPreview(second,0,timingContext()).segments.flatMap(({startTicks,endTicks,startV,stopV,index,window})=>{
       data.rows.push({source:'planned',terminal:secondTerminal,segment:index,start_us:startTicks/100,end_us:endTicks/100,start_V:startV,end_V:stopV,
        window_start_us:window?window.startTicks/100:'',window_end_us:window?window.endTicks/100:''});
       return [{x:startTicks/100,y:startV},{x:endTicks/100,y:stopV}];
      });
      data.curves.push({id:secondTerminal,label:secondTerminal+' · '+pulsePort(p,{...values,...values.biasPartner}).resource,color:terminalColor(secondTerminal),points:secondPoints});
     }
     // R-20261210-029: the second terminal of a waveform is drawn in its terminal colour.
     if(!byBias&&values.arbPartner){
      const pc=config.arbPartner,second={...config,...pc,arbPartner:null,secondary:null,testMode:'sequence'};
      const secondPoints=hardware.segmentArbTimeline(second,previewBlock===''?null:Number(previewBlock)).filter(segment=>
       !draft.arbPreviewSegment||draft.arbPreviewSegment===segment.sequence+'.'+segment.index).flatMap(({startTicks,endTicks,startV,stopV,sequence,index,window})=>{
       data.rows.push({source:'planned',terminal:pc.terminal,sequence,segment:index,start_us:startTicks/100,end_us:endTicks/100,start_V:startV,end_V:stopV,
        window_start_us:window?window.startTicks/100:'',window_end_us:window?window.endTicks/100:''});
       return [{x:startTicks/100,y:startV},{x:endTicks/100,y:stopV}];
      });
      data.curves.push({id:'arb-partner-'+pc.terminal,label:pc.terminal+' · '+pulsePort(p,{...values,...pc}).resource,color:terminalColor(pc.terminal),strokeWidth:2.5,points:secondPoints});
     }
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
    for(const [note,isPartner] of modeNotes){const text=perWindowText(isPartner?partnerConfig():values);if(note&&note.textContent!==text)note.textContent=text;}
    if(rangeDisplay||currentRangeControl){
     let range;
     try{range=hardware.segmentArbVoltageRange(values);}catch{}
     if(rangeDisplay)rangeDisplay.value=range?range+' V':'—';
     const context=timingContext(),port=pulsePort(p,values);
     const ranges=range&&port.pmuVerified?hardware.getPmuCurrentRanges(range,context.withRpm).map(String):[];
     const options=[{value:'',label:tr('请选择','Select')},...ranges.map(value=>({value,label:formatSi(value,'A')}))];
     if(values.currentRangeA&&!ranges.includes(values.currentRangeA))
      options.push({value:values.currentRangeA,label:formatSi(values.currentRangeA,'A')+' · '+tr('待核对','Review')});
     currentRangeControl?.setOptions?.(options,{value:values.currentRangeA});
     if(partnerRangeControl&&values.biasPartner){
      const pc=values.biasPartner,pport=pulsePort(p,{...values,...pc});
      let secondRange;
      try{secondRange=hardware.segmentArbVoltageRange(hardware.biasStepChannel(model.resolveTimingVoltages(values),1));}catch{}
      const list=secondRange&&pport.pmuVerified?hardware.getPmuCurrentRanges(secondRange,pport.pmuVerified&&pport.withRpm).map(String):[];
      const choices=[{value:'',label:tr('请选择','Select')},...list.map(value=>({value,label:formatSi(value,'A')}))];
      if(pc.currentRangeA&&!list.includes(pc.currentRangeA))choices.push({value:pc.currentRangeA,label:formatSi(pc.currentRangeA,'A')+' · '+tr('待核对','Review')});
      partnerRangeControl.setOptions?.(choices,{value:pc.currentRangeA});
     }
    }
    try{
     const s=model.timedSummary('pulse',values,timingContext());
     const count=byBias?values.biasSteps.segments.length+' '+tr('个保持段，含过渡共 ','holds, with transitions '):'';
     const blocks=s.blocks?s.blocks.length+' '+tr('序列','sequences')+' · ':'';
     units.note.create(summary,{variant:'meta',text:blocks+count+s.segments.length+' '+tr('段','segments')+
      (s.blocks?'':' × '+s.loops)+' · '+s.durationS+' s · '+tr('预计记录 ','Estimated records ')+(s.totalEstimatedRecords??s.estimatedRecords)+
      (byBias&&s.records?' · '+perWindowText(values,s):'')});
     if(s.loadOhms===null||values.currentRangeA===''||s.partner&&(s.partner.loadOhms===null||partner.currentRangeA===''))
      units.note.create(summary,{variant:'warning',text:tr('请填写负载并选择固定电流量程。','Enter the load and select a fixed current range.')});
     const policy=hardware.DATABASE.safetyPolicies.kxci;
     if(byBias&&(!policy.allowPulseModeOutput||!policy.allowSegmentArbOutput))
      units.note.create(summary,{variant:'meta',text:tr('当前策略未开放实机输出','Instrument output is disabled by policy')});
    }catch{}
   }
   refresh();
  }
 }
 window.DKDSPluginModules.define('com.dkts.keithley-4200','waveformPanel',Object.freeze({attach}),{replace:true});
})();

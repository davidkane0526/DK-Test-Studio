(()=>{
 'use strict';
 // Segment Arb waveform editor.
 // Part of the 4200A workbench: see panel-context.js for "late", "app" and "ws".
 const PMU_ROUTE=/^PMU([1-9])(?:-([12]))?$/;
 function waveformTerminalChoices(resolve,other){
  const peer=other&&PMU_ROUTE.exec(resolve(other.terminal,other));
  return ['S','D','G','B'].filter(key=>{
   if(key===other?.terminal)return false;
   return [1,2].some(n=>{
    const candidate=PMU_ROUTE.exec(resolve(key,{channel:String(n)}));
    return candidate&&(!peer||(candidate[1]===peer[1]&&
     (!candidate[2]||!peer[2]||candidate[2]!==peer[2])));
   });
  });
 }
 function waveformChannelField(resource,preferred){
  const route=PMU_ROUTE.exec(resource);
  return {value:route?(route[2]||String(preferred)):'',disabled:!route||Boolean(route[2])};
 }
 function attach({ctx,app,late,ws}){
   const {tr,t,fsproField,scalarField,pulsePort,createPlanPlot,emptyPlanPlot,arbSegmentColor,timeHelp,formatSi,
   reciprocal,renderSamplingField,dcLayout,dcPanel,dcInput,dcSelect,redrawDc,terminalColor,
   renderTimeMode,render,mountParameterIssue,timingTableHeader,timingTablePager,formatSampleRate,rangeChoices}=late;
  const {model,units,hardware,logicalNames,measurementRuntime}=app;
  Object.assign(app,{renderArbTiming});
  function renderArbTiming(host,p,values,put,panel,timeSettings,{previewOnly=false}={}){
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
    if(values.arbPartner)values.arbPartner={...values.arbPartner,arb:companion||syncPartnerArb(next,values.arbPartner.arb)};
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
   if(!previewOnly&&!byBias&&partner){
    const aligned=syncPartnerArb(values.arb,partner.arb);
    if(JSON.stringify(aligned)!==JSON.stringify(partner.arb))put('arbPartner',{...partner,arb:aligned});
   }
   const blockList=()=>byBias?[values.biasSteps]:blocksOf(values.arb);
   const blocks=blockList();
   const partnerBlocks=()=>blocksOf(values.arbPartner?.arb);
   const standalone={...values,arbPartner:null};
   const preset=model.pundMatches(standalone)?'pund':model.enduranceMatches(standalone)?'endurance':
    model.peMatches(standalone)?'peLoop':'';
   const scanTemplate=['transfer','output','dualgate-sync'].includes(p.template)||Boolean(values.sequenceDrainBias);
   const isTriangle=scanTemplate||Boolean(values.peLoop&&values.peLoop.method!=='pulse-read');
   const cycleSeries=preset==='endurance';
   const cycleRowsTitle=tr('循环的行由上方参数生成，在上方修改','A cycle\'s rows come from the settings above');
   const phaseSettings=values.endurance?.extraStages||[];
   const firstCustom=blocks.length-phaseSettings.length;
   const cycleKeys=new Set();
   const distinctBlocks=blocks.map((block,index)=>({block,index})).filter(({block,index})=>{
    if(!cycleSeries||index>=firstCustom)return true;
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
   const showDetails=(draft.arbSegmentView??(byBias?arb.edgeMode:values.arbEdgeMode))==='manual';
   const field=(target,label,value,onChange,path,disabled=false,readOnly=false,live=true)=>scalarField(target,label,String(value),v=>{onChange(String(v));},disabled,
    {'data-dkts-parameter-path':(byBias?'pmu.':'')+path},readOnly,live);
   const timingContext=()=>{
    const port=pulsePort(p,values),other=values[partnerKey],peer=other&&pulsePort(p,{...values,...other});
    return {withRpm:port.pmuVerified&&port.withRpm,partnerWithRpm:peer?.pmuVerified&&peer.withRpm};
   };
   const biasTiming=(config=values)=>hardware.pmuBiasTiming(model.resolveTimingVoltages(config),timingContext());
   let biasLayout=null;
   if(byBias&&resolved)try{biasLayout=biasTiming();}catch{}
   const parts=byBias?null:model.arbPulseParts(values.arb,(resolved||values).arbPartner?.arb);
   const pulseEdges=byBias||!isTriangle&&(Boolean(preset)||parts.some(block=>block.own.some(owner=>owner!==null)));
   const edgeRequest=(raw,fallback)=>raw==='auto'?undefined:raw||fallback||hardware.DEFAULT_PMU_EDGE_PERCENT;
   const requested=byBias?edgeRequest(arb.edgeRequest,arb.edgePercent):
    preset?edgeRequest(values[preset].edgeRequest,values[preset].edgePercent):edgeRequest(values.arbEdgeRequest,values.arbEdgePercent);
   function attempt(path,edit){
    try{
     delete draft.pmuTimingIssue;
     edit();
     return true;
    }catch(error){
     draft.pmuTimingIssue={path:(byBias?'pmu.':'')+path,message:error.message};
     late.refreshParameterIssue?.(p);
     return false;
    }
   }
   function change(key,value){
    if(byBias)put('biasSteps',{...values.biasSteps,[key]:value});
    else putArb({blocks:blockList().map((block,i)=>i===selected?{...block,[key]:value}:block)});
    refresh();
   }
   const resizedBias=(plan,mode,percent)=>{
    const original=biasTiming({...values,biasSteps:plan});
    const rows=plan.segments.map((row,i)=>{
     const hold=Number(original.holds[i].durationUs),owned=original.owned[i];
     const durationUs=mode==='manual'?hold:hold+owned;
     return {...row,durationUs:String(Number(durationUs.toFixed(8))),edgeUs:String(original.edges[i]?.durationUs??'')};
    });
    return {...plan,edgeMode:mode,edgePercent:percent??'',segments:rows,returnEdgeUs:String(original.edges.at(-1)?.durationUs??'')};
   };
   function fitBias(plan,percent){
    const next={...plan,edgeMode:'auto',edgeRequest:percent??'auto',edgePercent:percent??''};
    const layout=biasTiming({...values,biasSteps:next});
    // The compiler recalculates the lower bound against the connected hardware.
    return {...next,edgePercent:layout.fit?.percent??''};
   }
   function fitArb(arb,companion,percent,overrides){
    const config={...values,arb,...(values.arbPartner?{arbPartner:{...values.arbPartner,arb:companion||syncPartnerArb(arb,values.arbPartner.arb)}}:{})};
    const fitted=model.fitArbPulses(model.resolveTimingVoltages(config),percent,timingContext(),overrides);
    // Keep independently entered companion voltages when a relationship is selected.
    const manualCompanion=config.arbPartner?.voltageFormula&&config.arbPartner.arb;
    if(manualCompanion&&fitted.companion){
     const rows=blocksOf(manualCompanion);
     fitted.companion.blocks.forEach((block,b)=>block.segments.forEach((seg,i)=>{
      seg.startV=rows[b].segments[i].startV;seg.stopV=rows[b].segments[i].stopV;
     }));
    }
    Object.assign(values,{arbEdgeMode:'auto',arbEdgePercent:fitted.percent,arbEdgeRequest:percent??'auto'});
    putArb(fitted.arb,fitted.companion);
   }
   function fitPreset(key,raw,percent,additional={}){
    const next=model.pmuPresetEdges(key,raw,{...values,...additional},timingContext(),percent);
    const program=key==='pund'?{arb:model.pundArb(next),rateHz:model.pundRateHz(next)}:
     key==='endurance'?model.enduranceProgram(next):model.peProgram(next);
    const companion=key==='endurance'&&values.arbPartner?
     model.enduranceProgram(next,values.arbPartner.enduranceBias||{}).arb:undefined;
    putPreset(key,next,program,{...additional,arbEdgeMode:'auto'},companion);
   }
   function applyEdges(percent){
    if(byBias)put('biasSteps',fitBias(arb.edgeMode==='auto'?arb:resizedBias(arb,'auto'),percent));
    else if(preset)fitPreset(preset,values[preset],percent);
    else fitArb(values.arb,values.arbPartner?.arb,percent);
   }
   function setVoltageRange(key,value,path){
    if(showDetails||!pulseEdges||values.arbEdgeMode!=='auto')put(key,value,path);
    else{
     const previous=values[key];values[key]=value;
     if(!attempt(path,()=>applyEdges(requested)))values[key]=previous;
    }
    redrawDc();
   }
   let sequenceLayout,rangeDisplay,currentRangeControl,partnerRangeControl,rangeOptions,editEndurance;
   if(previewOnly){
    // The mixed timing table owns its edits; share only the existing planned PMU plot.
   }else if(ws.editorSection==='sweep'){
    const setup=byBias||values.endurance?dcLayout(host,'dkts-time-setup dkts-pmu-setup'):host;
    // Resolve the actual assigned ports, including confirmed RPM mappings. A standalone
    // SMU or GNDU is never a PMU input, and B is a valid independent terminal.
    const routed=(terminal,config)=>pulsePort(p,{...values,...config,terminal}).resource;
    const candidates=waveformTerminalChoices(routed,values);
    const otherChannelOf=values.channel==='1'?'2':'1';
    const addPartner=()=>{
     const otherChannel=otherChannelOf,port=pulsePort(p,values);
     const card=PMU_ROUTE.exec(port.resource)?.[1];
     const terminal=candidates.find(key=>card&&routed(key,{channel:otherChannel})==='PMU'+card+'-'+otherChannel)||candidates[0];
     if(!terminal)return;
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
     if(!host||values.sequenceDrainBias||!partner&&!candidates.length)return;
     host.classList?.add?.('dkts-pmu-port-host');
     const kind=partner?'remove':'add',label=partner?tr('移除第二端子','Remove the second terminal'):tr('添加第二端子','Add a second terminal');
     const button=units.action.create(host,{id:'dkts-pmu-port-'+kind,label:'',title:label,variant:'secondary',direct:true,
      onInvoke:partner?()=>{put(partnerKey,null);clearPreview();redrawDc();}:addPartner}).element;
     ctx.ui.parts.markRowButton(button,kind);
     button?.setAttribute?.('data-dkts-segment-icon',kind==='add'?'plus':'minus');
     button?.setAttribute?.('aria-label',label);
     button?.classList?.add('dkts-pmu-port-button');
     if(button)units.layout.apply(button,{variant:'identity',geometry:{placeItems:'center'}});
    };
    const input=panel('输入设置','Input settings',setup,portButton);
    input?.classList?.add('dkts-pmu-port-panel');
    if(byBias)input?.classList?.add('dkts-pmu-time-settings');
    // R-20261212-007: range and load choices come from the 4200 control library, as in every other PMU test.
    const lib=app.controls4200,currentLabel=lib.label('currentRange');
    const fixedRanges=rangeOptions=lib.pmuCurrentRangeOptions;
    const portLabel=(key,config)=>t(logicalNames[key])+' · '+pulsePort(p,{...values,...config,terminal:key}).resource;
    // Row 1: the terminal and its output; the + in the panel title adds the second terminal (row 2).
    const mainRow=dcLayout(input,'dkts-pmu-port-row');
    const mainSelect=(key,label,options,{disabled=false}={})=>dcSelect(mainRow,label,String(values[key]),
     options.map(option=>Array.isArray(option)?{value:option[0],label:option[1]}:option),
     value=>{if(key==='rangeV')setVoltageRange(key,value,key);else{put(key,value);render();}},
     {key:'arb-'+key,path:(byBias?'pmu.':'')+key,disabled});
    mainSelect('terminal',tr('端子','Terminal'),(values.sequenceDrainBias?
     [...new Set([values.terminal,'G'])]:waveformTerminalChoices(routed,partner))
     .map(key=>[key,portLabel(key,{channel:values.channel})+(values.sequenceDrainBias&&key!=='G'?tr('（请改选 G）',' (select G instead)'):'')]));
    const port=pulsePort(p,values);
    const channelField=(row,config,onChange,key,path)=>{
     const {value,disabled}=waveformChannelField(pulsePort(p,{...values,...config}).resource,config.channel);
     const options=value?[{value:'1',label:'CH1'},{value:'2',label:'CH2'}]:[{value:'',label:'—'}];
     return dcSelect(row,tr('卡内通道','Card channel'),value,options,onChange,{key,path,disabled});
    };
    channelField(mainRow,values,value=>{put('channel',value);render();},'arb-channel',(byBias?'pmu.':'')+'channel');
    if(!byBias)mainSelect('rangeV',lib.label('voltageRange'),lib.pmuVoltageRangeOptions());
    lib.pmuLoad(mainRow,values.loadOhms,v=>put('loadOhms',v),render,
     (host,label)=>field(host,label,values.loadOhms,v=>{put('loadOhms',v);refresh();},'loadOhms'),'time-main');
    if(byBias)currentRangeControl=dcSelect(mainRow,currentLabel,values.currentRangeA,
     [{value:'',label:tr('请选择','Select')}],value=>{put('currentRangeA',value);refresh();},{key:'arb-currentRangeA'});
    else{
     mainSelect('currentRangeA',currentLabel,fixedRanges(values,port));
    }
    if(byBias){
     renderSamplingField(mainRow,draft,[
      [tr('采样间隔 (µs)','Sampling interval (µs)'),'pmu.sampleStepUs'],
      [tr('采样率 (采样点/秒)','Sample rate (samples/s)'),'pmu.rateHz']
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
     const second=dcSelect(secondRow,tr('端子','Terminal'),pc.terminal,(values.sequenceDrainBias?['B']:candidates)
      .map(key=>({value:key,label:portLabel(key,pc)})),value=>{putPartner('terminal',value);redrawDc();},
      {key:'pmu-second-terminal',path:pathFor('terminal'),disabled:Boolean(values.sequenceDrainBias)});
     timeHelp(second.label,tr('第二端子','Second terminal'),tr('两个端子须在同一块 PMU 卡的两个通道上（如 PMU1-1 与 PMU1-2）。',
      'Both terminals must use the two channels of one PMU card (such as PMU1-1 and PMU1-2).'));
     const pport=pulsePort(p,{...values,...pc});
     channelField(secondRow,pc,value=>{putPartner('channel',value);render();},'pmu-partner-channel',pathFor('channel'));
     if(!byBias)dcSelect(secondRow,lib.label('voltageRange'),String(pc.rangeV),lib.pmuVoltageRangeOptions(),
      value=>setVoltageRange(partnerKey,{...values[partnerKey],rangeV:value},pathFor('rangeV')),{key:'pmu-partner-rangeV',path:pathFor('rangeV')});
     lib.pmuLoad(secondRow,pc.loadOhms,v=>putPartner('loadOhms',v),render,
      (host,label)=>field(host,label,pc.loadOhms,v=>{putPartner('loadOhms',v);refresh();},(byBias?'biasPartner.':'arbPartner.')+'loadOhms'),'time-second');
     if(byBias)partnerRangeControl=dcSelect(secondRow,currentLabel,pc.currentRangeA,[{value:'',label:tr('请选择','Select')}],
      value=>{putPartner('currentRangeA',value);refresh();},{key:'pmu-partner-currentRangeA',path:pathFor('currentRangeA')});
     else{
      dcSelect(secondRow,currentLabel,String(pc.currentRangeA),fixedRanges(pc,pport),
       value=>{putPartner('currentRangeA',value);render();},{key:'pmu-partner-currentRangeA',path:pathFor('currentRangeA')});
     }
     // Both rows share one column count so the second lines up under the first.
     const columns=String(Math.max(mainRow?.children?.length||0,secondRow?.children?.length||0)||5);
     for(const row of [mainRow,secondRow])row?.style?.setProperty?.('--dkts-port-fields',columns);
     const link=byBias?secondRow:dcLayout(input,'dkts-waveform-voltage-link');
     const linkLabel=tr('电压关系','Voltage relation');
     const putFormula=formula=>put(partnerKey,{...values[partnerKey],voltageFormula:formula},pathFor('voltageFormula'));
     if(p.template!=='pmu-smu-interleave'){
     const relation=dcSelect(link,linkLabel,derived?'function':'manual',[
      {value:'manual',label:tr('独立设定','Independent')},
      {value:'function',label:pc.terminal+' = f('+values.terminal+')'}
     ],value=>{putFormula(value==='function'?(draft.voltageFormula||'getx()'):'');redrawDc();},{key:'waveform-voltage-relation'});
     if(!byBias)app.fieldInlineSize(relation,'fill');
     if(derived){
      const label=pc.terminal+' = f('+values.terminal+')';
      const apply=event=>{
       const value=event.target.value.trim()||'getx()';
       if(value===values[partnerKey].voltageFormula)return;
       draft.voltageFormula=value;putFormula(value);redrawDc();
      };
      const formula=fsproField(link,{kind:'input',label,value:pc.voltageFormula,
       attributes:{'data-dkts-parameter-path':pathFor('voltageFormula')},onChange:apply});
      if(!byBias)app.fieldInlineSize(formula,'fill');
      timeHelp(formula.label,label,tr('getx() 取主端子电压，例如 0.5*getx()。按各段端点计算，段内线性过渡。',
       'getx() is the main terminal voltage, e.g. 0.5*getx(). Each endpoint is calculated, with linear ramps between endpoints.'),true);
     }
     }
    }
    if(byBias){
     const repeat=dcPanel(setup,tr('重复','Repeat'),'dkts-time-panel dkts-time-repeat');
     field(dcLayout(repeat,'dkts-time-grid-fields'),app.controls4200.label('cycles'),arb.loops,v=>change('loops',v),'biasSteps.loops');
    }
    // R-20261211-010: PUND parameters rebuild the 17 segments (wait, P, wait, U, wait, N, wait, D, wait).
    // A value is applied when it is committed (Enter or leaving the field), then the table is redrawn.
    if(!byBias&&values.pund){
     const pundPanel=panel('PUND 参数','PUND parameters',host,actions=>{
      if(!model.pundMatches(values))timeHelp(actions,tr('电荷计算','Charge calculation'),partner?
       tr('双通道记录原始数据。PUND 电荷计算目前仅支持单通道。','Dual-channel runs record raw data. PUND charge calculation currently uses single-channel runs.'):
       tr('当前段表与 PUND 参数不符。修改任一 PUND 参数可重建波形。','The segment table differs from the PUND settings. Edit a PUND parameter to regenerate it.'),true);
     });
     pundPanel?.classList?.add('dkts-pund-panel');
     // Same five-column row as the port row above, so the fields line up under it.
     const row=dcLayout(pundPanel,'dkts-preset-fields');
     const apply=(key,value)=>{
      const next={...values.pund,[key]:String(value).trim()};
      const range={rangeV:Math.abs(Number(next.vp))>10?'40':'10'};
      if(!attempt('pund.'+key,()=>{
       if(!showDetails)fitPreset('pund',next,edgeRequest(next.edgeRequest,next.edgePercent),range);
       else putPreset('pund',next,{arb:model.pundArb(next),rateHz:model.pundRateHz(next)},range);
      }))return;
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
     const e=values.peLoop,pePanel=panel('P-E 参数','P-E parameters',host,actions=>{
      if(!model.peMatches(values))timeHelp(actions,tr('波形已改动','Waveform edited'),tr(
       '段表与 P-E 参数不同。修改 P-E 参数可重建回线。','The segment table differs from the P-E settings. Edit a P-E parameter to rebuild the loop.'),true);
     });
     pePanel?.classList?.add('dkts-pund-panel','dkts-pe-panel');
     const row=dcLayout(pePanel,'dkts-preset-fields');
     const pulseRead=e.method==='pulse-read';
     const apply=(key,value)=>{
      let next={...e,[key]:String(value).trim()};
      // The write–read loop uses its own defaults and reads one mean per read pulse.
      if(key==='method'&&value==='pulse-read'&&e.method!=='pulse-read')
       next={...next,...model.PE_PULSE_READ,edgePercent:hardware.DEFAULT_PMU_EDGE_PERCENT};
      if(key==='method'&&value!=='pulse-read'&&e.method==='pulse-read')next={...next,vMax:model.PE_DEFAULTS.vMax};
      if(!attempt('peLoop.'+key,()=>{
       const rangeV=Math.abs(Number(next.vMax))>10?'40':'10';
       const range={rangeV,mode:next.method==='pulse-read'?'spot':'waveform',
        ...(rangeV!==String(values.rangeV)?{currentRangeA:rangeV==='40'?'0.0001':'0.00001'}:{})};
       if(next.method==='pulse-read'&&!showDetails)fitPreset('peLoop',next,edgeRequest(next.edgeRequest,next.edgePercent),range);
       else putPreset('peLoop',next,model.peProgram(next),range);
      }))return;
      draft.arbBlock=0;draft.arbPage=0;
      clearPreview();redrawDc();
     };
     const f1=dcSelect(row,tr('测量方式','Method'),String(e.method),[{value:'dhm',label:tr('PUND 修正（DHM）','PUND corrected (DHM)')},{value:'triangle',label:tr('单周期三角波','Single triangle cycle')},
      {value:'pulse-read',label:tr('脉冲写读回线','Pulsed write–read loop')}],
      v=>{apply('method',v);render();},{key:'pe-method',path:'peLoop.method'});
     timeHelp(f1.label,tr('测量方式','Method'),tr('PUND 修正：负预脉冲后打 P、U（+）和 N、D（−）四个三角波，用 P−U、N−D 的开关电流积分出剩余极化回线，去掉漏电和线性介电电荷，二维铁电漏电大时推荐。单周期三角波：负预脉冲后采一个完整 0→+V→0→−V→0，直接积分电流，回线包含介电和漏电。脉冲写读回线：写入脉冲按步长从 0 → +Vmax → −Vmax → 0 逐级变化，每个写入后打一个小读取脉冲，用读取电导对写入电压画回线。',
      'PUND corrected: after a negative pre-pulse, four triangles P, U (+) and N, D (−); the switching current P−U and N−D gives the remanent loop without leakage or linear dielectric charge. Recommended for leaky 2D ferroelectrics. Single triangle cycle: one full 0→+V→0→−V→0 cycle after the pre-pulse, integrated as measured, including dielectric and leakage charge. Pulsed write–read loop: write pulses step 0 → +Vmax → −Vmax → 0, each followed by a small read pulse; the read conductance against the write voltage gives the loop.'),true);
     const peField=(key,label,help)=>{
      const f=scalarField(row,label,String(e[key]??''),v=>apply(key,v),false,{'data-dkts-parameter-path':'peLoop.'+key});
      if(help)timeHelp(f.label,label,help);
     };
     if(pulseRead){
      peField('vMax',tr('写入范围 ± (V)','Write range ± (V)'),tr('写入电压在 ±这个值之间来回扫一圈。','Write voltages sweep a full loop within ± this value.'));
      peField('stepV',tr('写入步长 (V)','Write step (V)'),tr('相邻两次写入的电压差。一条回线 4 × 范围 / 步长 个写入，最多 255 个。','Voltage change between writes. A loop has 4 × range / step writes, at most 255.'));
      peField('vRead',tr('读取电压 (V)','Read voltage (V)'),tr('读取用小电压，不应改变器件状态。','A small voltage that does not change the state.'));
      peField('writeUs',tr('写入脉宽 τ (µs)','Write width τ (µs)'),tr('每个写入脉冲的总时长。','Total duration of each write pulse.'));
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
    }
    // R-20261211-015/-019: endurance is one cycle (a + and a − pulse) repeated, with reads taken a set number
    // of times. Program/erase is the same waveform with one program and one erase pulse, each read back.
    if(p.template==='pmu-smu-interleave'){
     const axes=panel('交错扫描 · 扫描范围','Interleaved scan · Sweep ranges');
     const timing=panel('每点时序 · PMU 后读 SMU','Per-point timing · PMU then SMU');
     for(const [parent,rows] of [[axes,[
      ['steps','扫描点数','Points'],['gateStartV','G 起点 (V)','G start (V)'],['gateStopV','G 终点 (V)','G stop (V)'],
      ['bodyStartV','B 起点 (V)','B start (V)'],['bodyStopV','B 终点 (V)','B stop (V)'],
      ['drainStartV','D 读偏置起点 (V)','D read bias start (V)'],['drainStopV','D 读偏置终点 (V)','D read bias stop (V)']
     ]],[timing,[
      ['edgeUs','PMU 边沿 (µs)','PMU edge (µs)'],['holdUs','PMU 平台 (µs)','PMU plateau (µs)'],
      ['recoveryUs','PMU 归零 (µs)','PMU zero (µs)'],['settleMs','SMU 稳定 (ms)','SMU settling (ms)']
     ]]])for(const [key,zh,en] of rows)
      field(parent,tr(zh,en),values.interleave[key],v=>put('interleave',{...values.interleave,[key]:v},'interleave.'+key),'interleave.'+key,false,false,false);
     units.note.create(axes,{variant:'meta',text:tr('起点 = 终点即固定偏置。','Equal start and stop keep a fixed bias.')});
     units.note.create(timing,{variant:'meta',text:tr('每个点先执行 G/B 波形，结束后才读 D；真实切换耗时以仪器记录为准。','At each point G/B run first, then D is read. Actual switching overhead is recorded.')});
    }
    if(values.sequenceDrainBias){
     const drain=p.template==='pmu-smu-interleave'?panel('漏极 SMU · 量程与限流','Drain SMU · Range and compliance'):panel('漏极 SMU · 读偏置','Drain SMU · Read bias');
     const rangePath='sequenceDrainBias.currentRangeA';
     const valueOf=()=>values.sequenceDrainBias.currentRangeA??'auto';
     const readRanges=()=>measurementRuntime.drainFixedCurrentRanges(p.terminals.find(term=>term.logical==='D')?.resource,
      values.sequenceDrainBias.voltageV,values.sequenceDrainBias.complianceA);
     let rangeField;
     const changeBias=(key,value)=>{
      const path='sequenceDrainBias.'+key;
      put('sequenceDrainBias',{...values.sequenceDrainBias,[key]:value},path);
      const nextChoices=rangeChoices(readRanges(),valueOf()).choices;rangeField?.setOptions?.(p.template==='pmu-smu-corun'?nextChoices.filter(choice=>choice.value!=='auto'):nextChoices,{value:valueOf()});
     };
     for(const [key,zh,en] of [...(p.template==='pmu-smu-interleave'?[]:[['voltageV','偏置电压 (V)','Bias voltage (V)']]),['complianceA','限流 (A)','Current limit (A)']])
      field(drain,tr(zh,en),values.sequenceDrainBias[key],value=>changeBias(key,value),'sequenceDrainBias.'+key,false,false,false);
     const ranges=readRanges(),rangeView=rangeChoices(ranges,valueOf());
     rangeField=dcSelect(drain,tr('SMU 电流量程','SMU current range'),valueOf(),(p.template==='pmu-smu-corun'?rangeView.choices.filter(choice=>choice.value!=='auto'):rangeView.choices),
      value=>changeBias('currentRangeA',value),
      {key:'drain-smu-current-range',path:rangePath,help:ranges===null?rangeView.help:
       tr('固定档按 SMU 型号、前放、电压和限流筛选。换档不会修改限流。','Fixed ranges are filtered by SMU model, preamp, voltage and current limit. Selecting a range does not change the current limit.')});
     if(p.template==='pmu-smu-corun'){
      const wiring=panel('并行接线','Concurrent wiring');
      units.note.create(wiring,{variant:'meta',text:tr('G / B 接同一 PMU 的两路，D 接独立直连 SMU。确认 DKTS 独占该仪器。','G / B use two channels of the same PMU; D uses a direct independent SMU. Confirm exclusive DKTS control.')});
      dcSelect(wiring,tr('接线确认','Wiring confirmed'),measurementRuntime.corunTopologyConfirmed(p)?'yes':'no',
       [{value:'no',label:tr('未确认','Not confirmed')},{value:'yes',label:tr('已确认','Confirmed')}],
       value=>{if(value==='yes')measurementRuntime.confirmCorunTopology(p);else measurementRuntime.clearCorunTopology();render();},{key:'corun-wiring'});
     }else if(p.template==='pmu-smu-hybrid'){
      field(drain,tr('段后等待 (ms)','Post-burst wait (ms)'),values.sequenceDrainBias.postBurstDelayMs??'0',
       value=>changeBias('postBurstDelayMs',value),'sequenceDrainBias.postBurstDelayMs',false,false,false);
      timeHelp(drain,tr('SMU 段后读','SMU post-burst read'),
       tr('每个序列全部重复结束并关闭输出后，SMU 重新加读偏置，再读 Id/Vd。不在脉冲平台内读。','After each sequence and all repeats finish, outputs are turned off and SMU read bias is reapplied for Id/Vd. This is not an in-pulse read.'));
     }else if(p.template!=='pmu-smu-interleave'){
     dcSelect(drain,tr('漏极触发前快照','Drain pre-trigger snapshot'),values.sequenceDrainBias.preTriggerSnapshot?'on':'off',
      [{value:'off',label:tr('关闭','Off')},{value:'on',label:tr('开启（一次）','On (one read)')}],
      value=>changeBias('preTriggerSnapshot',value==='on'),
      {key:'drain-pre-trigger-snapshot',path:'sequenceDrainBias.preTriggerSnapshot'});
     timeHelp(drain,tr('漏极读数','Drain readback'),tr('SMU 在波形启动前校验偏置。开启后仅在触发前读一次漏极电流，不与 G、B 同步。','The SMU verifies bias before triggering. If enabled, one pre-trigger drain current is read; it is not synchronized with G and B.'));
     }
    }
    if(!byBias&&values.endurance){
     const e=values.endurance,progErase=e.purpose==='prog-erase',resistance=progErase||e.readType==='resistance';
     const apply=(key,value,selectCustom,path='endurance.'+key)=>{
      const next={...e,[key]:key==='extraStages'?value:String(value).trim()};
      if(progErase&&key==='cycles')Object.assign(next,{readSpacing:'linear',readCount:next.cycles});
      if(!attempt(path,()=>{
       const program=model.enduranceProgram(next);
       const companion=partner?model.enduranceProgram(next,values.arbPartner.enduranceBias||{}):null;
       const range={rangeV:program.rangeV,...(companion?{arbPartner:{...values.arbPartner,rangeV:companion.rangeV}}:{})};
       if(!showDetails)fitPreset('endurance',next,edgeRequest(next.edgeRequest,next.edgePercent),range);
       else putPreset('endurance',next,program,range,companion?.arb);
      }))return;
      draft.arbBlock=selectCustom===undefined?0:blockList().length-next.extraStages.length+selectCustom;
      draft.arbPage=0;
      clearPreview();redrawDc();
     };
     editEndurance=apply;
     const choose=(target,key,label,options,help)=>{
      const f=dcSelect(target,label,String(e[key]??''),options,v=>apply(key,v),{key:'endurance-'+key,path:'endurance.'+key});
      if(help)timeHelp(f.label,label,help);
     };
     const endField=(target,key,label,help,placeholder)=>{
      const f=scalarField(target,label,String(e[key]??''),v=>apply(key,v),false,{'data-dkts-parameter-path':'endurance.'+key,...(placeholder?{placeholder}:{})});
      if(help)timeHelp(f.label,label,help);
     };
     const enduranceFields=node=>{
      if(!node)return;
      node.classList.add('dkts-endurance-fields');
      units.layout.apply(node,{variant:'identity',geometry:{alignContent:'start'}});
      units.layout.fieldGrid(node,{minCellPx:88,wide:{atOrAbovePx:850,columns:'four-or-five'}});
      node.setAttribute('data-dkts-core-endurance-grid','true');
     };
     const count=panel('重复','Repeat',setup);
     endField(count,'cycles',app.controls4200.label('cycles'));
     const voltagePair=dcLayout(host,'dkts-endurance-pair');
     // R-20261212-007: program/erase with one terminal has two short cards, so they share one row.
     const commonPair=progErase&&!partner?voltagePair:dcLayout(host,'dkts-endurance-pair');
     const cycleTitle=progErase?['编程与擦除脉冲','Program and erase pulses']:['单循环','Single cycle'];
     const titleFor=(terminal)=>' · '+terminal+' '+t(logicalNames[terminal]);
     const voltageLabels=[
      ['vPlus',progErase?tr('编程电压 (V)','Program voltage (V)'):tr('正脉冲电压 (V)','+ pulse voltage (V)')],
      ['vMinus',progErase?tr('擦除电压 (V)','Erase voltage (V)'):tr('负脉冲电压 (V)','− pulse voltage (V)')],
      ...(resistance?[['vRead',tr('读取电压 (V)','Read voltage (V)')]]:[])
     ];
     const owner=titleFor(values.terminal);
     const cycle=panel(cycleTitle[0]+owner,cycleTitle[1]+owner,voltagePair);
     enduranceFields(cycle);
     for(const [key,label] of voltageLabels)endField(cycle,key,label);
     if(partner){
      const owner=titleFor(partner.terminal),fixed=derived||preset!=='endurance';
      const gate=panel(cycleTitle[0]+owner,cycleTitle[1]+owner,voltagePair,actions=>{
       if(fixed)timeHelp(actions,tr('伴随端子','Companion terminal'),derived?
        tr('电压由函数计算，见段表。','Voltage follows the function. See the segment table.'):
        tr('当前为自定义段表。请直接编辑伴随端电压。','This is a custom waveform. Edit companion voltages in the segment table.'),true);
      });
      enduranceFields(gate);
      for(const [key,label] of voltageLabels)
       scalarField(gate,label,fixed?'—':(partner.enduranceBias?.[key]??'0'),value=>{
        const prior=values.arbPartner,next={...prior.enduranceBias,[key]:String(value).trim()};
        const path='arbPartner.enduranceBias.'+key;
        if(!attempt(path,()=>put('arbPartner',{...prior,enduranceBias:next,arb:model.enduranceProgram(e,next).arb},path)))return;
        redrawDc();
       },false,{'data-dkts-parameter-path':'arbPartner.enduranceBias.'+key},fixed);
     }
     const timing=panel('共用时序','Shared timing',commonPair);
     enduranceFields(timing);
     endField(timing,'widthUs',progErase?tr('编程脉宽 (µs)','Program width (µs)'):tr('正脉冲脉宽 (µs)','+ pulse width (µs)'));
     endField(timing,'widthMinusUs',progErase?tr('擦除脉宽 (µs)','Erase width (µs)'):tr('负脉冲脉宽 (µs)','− pulse width (µs)'),
      tr('留空则与正脉冲相同。','Empty uses the + width.'),String(e.widthUs??''));
     endField(timing,'gapUs',tr('脉冲间隔 (µs)','Gap (µs)'));
     if(resistance)endField(timing,'readWidthUs',tr('读取时长 (µs)','Read time (µs)'));
     if(!progErase){
      const reading=panel('读取方式','Readout',commonPair,actions=>{
       try{
        const points=model.enduranceCheckpoints(e).filter(c=>c>0),show=points.length>8?[...points.slice(0,4),'…',...points.slice(-2)]:points;
        timeHelp(actions,tr('读取时点','Read checkpoints'),tr('在第 ','Reads after cycle ')+show.map(c=>c==='…'?c:Number(c).toLocaleString(ws.language))
         .join(tr('、',', '))+tr(' 次循环后读取，共 ',' · ')+points.length+tr(' 次',' reads'),true);
       }catch{}
       if(!model.enduranceMatches(values))timeHelp(actions,tr('波形已改动','Waveform edited'),tr(
        '主端子段表与设定不一致或正使用双通道，当前不计算 Pr 或电阻。',
        'Per-read Pr or resistance is unavailable with an edited primary waveform or two active channels.'),true);
      });
      enduranceFields(reading);
      choose(reading,'readType',tr('读取内容','Read'),[{value:'resistance',label:tr('电阻（阻变 / 相变）','Resistance (RRAM / PCM)')},
       {value:'pund',label:tr('极化电荷（铁电）','Polarization (ferroelectric)')}]);
      choose(reading,'readMode',tr('读取之间','Between reads'),[{value:'pulse',label:tr('断电','Power off')},{value:'continuous',label:tr('不断电','Bias on')}],
       tr('断电时单独读取；不断电时在指定循环内读取。','Power off reads separately. Bias on reads during selected cycles.'));
      if(e.readCount===undefined&&e.perDecade!==undefined)endField(reading,'perDecade',tr('每十倍读取点','Reads per decade'));
      else{
       choose(reading,'readSpacing',tr('读取分布','Read spacing'),[{value:'log',label:tr('对数','Logarithmic')},{value:'linear',label:tr('等间隔','Even')}]);
       endField(reading,'readCount',tr('读取次数','Read count'));
      }
      if(!resistance)endField(reading,'areaUm2',tr('电容面积 (µm²)','Capacitor area (µm²)'));
     }
    }
    if(p.template==='pmu-smu-interleave'){
     try{
      const points=model.interleavePlan(values);
      const summary=panel('执行顺序预览','Execution order preview');
      const chosen=points.length<=8?points:[...points.slice(0,4),null,...points.slice(-3)];
      for(const row of chosen){
       const item=dcLayout(summary,'dkts-timing-fields');
       item.textContent=row?String(row.index)+' · PMU G '+row.gateV+' V / B '+row.bodyV+' V → SMU D '+row.drainV+' V':'…';
      }
     }catch{}
     return;
    }
    const levelView=!byBias&&!showDetails;
    const pageFor=count=>Math.max(0,Math.min(Math.ceil(count/32)-1,draft.arbPage||0));
    const tableHeader=actions=>timingTableHeader(actions,{showDetails,
     onToggle:()=>{
      if(showDetails){
       if(pulseEdges&&!attempt(byBias?'biasSteps.edgePercent':'edgePercent',()=>applyEdges(requested)))return;
       draft.arbSegmentView='auto';
      }else{
       if(byBias&&!attempt('biasSteps.edgePercent',()=>put('biasSteps',resizedBias(arb,'manual'))))return;
       if(!byBias){values.arbEdgeMode='manual';put('arb',values.arb);}
       draft.arbSegmentView='manual';
      }
      draft.arbPage=0;redrawDc();
     }});
    const pager=(host,count)=>timingTablePager(host,{count,page:pageFor(count),onPage:value=>{draft.arbPage=value;redrawDc();}});
    const controls=dcLayout(host,'dkts-sequence-and-edges');
    if(!byBias){
     const singleCorun=p.template==='pmu-smu-corun';
     const sequencePanel=singleCorun?panel('双通道序列','Dual-channel sequence',controls):panel('序列组合','Sequence list',controls);
     if(singleCorun)units.note.create(sequencePanel,{variant:'meta',text:tr('并行模式只允许一组序列，可在序列内添加分段和重复。','Concurrent mode supports one sequence; add segments and repeats within it.')});
     sequencePanel.classList?.add('dkts-arb-sequence-controls');
     const sequenceLabel=cycleSeries?tr('查看单循环','View one cycle'):tr('编辑序列','Edit sequence');
     const sequenceOptions=()=>distinctBlocks.map(({block,index})=>({
      value:String(index),label:!cycleSeries?(index+1)+' · '+block.loops+' '+tr('次','repeats'):
       index>=firstCustom?tr('自定义阶段 ','Custom phase ')+(index-firstCustom+1):
       // R-20261212-012 item 6: a program/erase cycle is named for what it does, not for its readout.
       values.endurance?.purpose==='prog-erase'?(block.segments.some(segment=>segment.measure)?
        tr('编程 · 擦除 · 读出','Program · erase · read'):tr('编程 · 擦除','Program · erase')):
       block.segments.some(segment=>segment.measure)?tr('读出阶段','Readout phase'):tr('循环应力','Stress cycle')
     }));
     const sequence=dcSelect(sequencePanel,sequenceLabel,String(selected),sequenceOptions(),v=>{
      draft.arbBlock=Number(v);draft.arbPage=0;delete draft.arbPreviewBlock;draft.arbPreviewSegment='';redrawDc();
     },{key:'arb-block'});
     timeHelp(sequence.label,sequenceLabel,tr(
      '选择要编辑的序列。下方段表随之切换，时序预览可以单独筛选。实机按编号执行全部序列。',
      'Choose the sequence to show in the segment table. The preview has its own filters. The instrument runs every sequence in order.'));
     if(cycleSeries){
      // R-20261212-008: the DC − / + beside the phase list; − removes the chosen custom phase, + adds one after it.
      const custom=selected>=firstCustom?selected-firstCustom:-1;
      app.controls4200.rowActions(sequencePanel,{id:'dkts-endurance-phase',
       removeTitle:tr('删除当前自定义阶段','Remove this custom phase'),addTitle:tr('新增自定义阶段','Add a custom phase'),
       canRemove:custom>=0,canAdd:phaseSettings.length<64,
       onRemove:()=>editEndurance('extraStages',phaseSettings.filter((_,i)=>i!==custom)),
       onAdd:()=>{
        const at=custom>=0?custom+1:phaseSettings.length;
        editEndurance('extraStages',[...phaseSettings.slice(0,at),{loops:'1',widthUs:'100',voltageV:'0',companionV:'0'},
         ...phaseSettings.slice(at)],at);
       }});
      if(selected>=firstCustom){
       const index=selected-firstCustom,phase=phaseSettings[index];
       const stage=panel(tr('自定义阶段 ','Custom phase ')+(index+1),tr('自定义阶段 ','Custom phase ')+(index+1),host,actions=>{
        timeHelp(actions,tr('自定义阶段','Custom phase'),tr('在计划读取结束后执行，仅施加脉冲。','Applies pulses after the scheduled readouts.'));
       });
       const fields=[['loops',tr('重复次数','Repeats')],['widthUs',tr('脉宽 (µs)','Width (µs)')],
        ['voltageV',partner?values.terminal+' · '+tr('电压 (V)','Voltage (V)'):tr('电压 (V)','Voltage (V)')]];
       if(partner&&!derived)fields.push(['companionV',partner.terminal+' · '+tr('电压 (V)','Voltage (V)')]);
       for(const [key,label] of fields){
        const path='endurance.extraStages.'+index+'.'+key;
        field(stage,label,phase[key],value=>editEndurance('extraStages',
         phaseSettings.map((row,i)=>i===index?{...row,[key]:value}:row),index,path),path,false,false,false);
       }
      }
     }
     if(!cycleSeries){
     const repeatLabel=tr('序列重复次数','Sequence repeats');
     const repeats=field(sequencePanel,repeatLabel,arb.loops,v=>{
      change('loops',v);
      sequence.setOptions?.(blockList().map((block,index)=>({value:String(index),label:(index+1)+' · '+block.loops+' '+tr('次','repeats')})),{value:String(selected)});
     },'arb.loops');
     timeHelp(repeats.label,repeatLabel,tr(
      '当前序列的整张段表重复几遍，包括已启用的测量窗口，然后才执行下一个序列。',
      'Repeat the full segment table, including enabled measurement windows, this many times before moving to the next sequence.'));
     // R-20261212-008: the DC − / + beside the sequence list replaces 新增序列 / 删除当前序列;
     // + inserts a three-segment sequence holding the current end level after the chosen one.
     app.controls4200.rowActions(sequencePanel,{id:'dkts-arb-block',
      removeTitle:tr('删除当前序列','Remove this sequence'),addTitle:tr('在当前序列后新增序列','Add a sequence after this one'),
      canRemove:blocks.length>1,canAdd:!singleCorun&&blocks.length<512&&blocks.reduce((n,b)=>n+b.segments.length,0)<=2045,
      onRemove:()=>{
       const withoutSelected=blocks=>blocks.filter((_,i)=>i!==selected);
       const next={blocks:withoutSelected(blockList())};
       const companion=partner?{blocks:withoutSelected(partnerBlocks())}:undefined;
       putArb(linkLevels(next),companion?linkLevels(companion):undefined);
       draft.arbBlock=Math.max(0,selected-1);draft.arbPage=0;clearPreview();redrawDc();
      },
      onAdd:singleCorun?undefined:()=>{
       const currentBlocks=blockList();
       const end=currentBlocks[selected].segments.at(-1).stopV;
       const segment={startV:end,stopV:end,durationUs:'10',measure:false,measureStartUs:'0',measureStopUs:'0'};
       const added={loops:'1',segments:Array.from({length:3},()=>({...segment}))};
       putArb(linkLevels({blocks:[...currentBlocks.slice(0,selected+1),added,...currentBlocks.slice(selected+1)]}));
       draft.arbBlock=selected+1;draft.arbPage=0;clearPreview();render();
      }});
     }
    }
    if(pulseEdges){
     const edges=panel('上升／下降沿','Rise and fall',controls);
     edges?.classList?.add('dkts-waveform-edge-controls');
     const label=app.controls4200.label('edgePercent');
     const edgePath=byBias?'biasSteps.edgePercent':'edgePercent';
     let current=byBias?biasLayout?.fit:preset&&values[preset].totalPulseWidths?
      {percent:values[preset].edgePercent,edgeUs:values[preset].edgeTimeUs}:null;
     if(!current&&!showDetails&&!byBias){
      try{
       if(preset){
        const preview=model.pmuPresetEdges(preset,values[preset],values,timingContext(),requested);
        current={percent:preview.edgePercent,edgeUs:preview.edgeTimeUs};
       }else current=model.fitArbPulses(resolved||values,requested,timingContext());
      }catch{}
     }
     const apply=percent=>{
      if(attempt(edgePath,()=>applyEdges(percent)))redrawDc();
     };
     const ratio=field(edges,label,app.controls4200.percentText(current?.percent||requested||hardware.DEFAULT_PMU_EDGE_PERCENT),apply,edgePath,showDetails,false,false);
     ratio.control?.setAttribute('inputmode','decimal');
     timeHelp(ratio.label,label,tr('按最短脉宽计算，同一边沿时长用于所有脉冲。','All pulses share the edge duration calculated from the shortest pulse.'));
     dcInput(edges,tr('边沿时长 (µs)','Edge duration (µs)'),current?.edgeUs||'—',null,{readOnly:true,disabled:showDetails,key:'pmu-edge-result'});
     units.action.create(edges,{id:'dkts-reset-edge-percent',label:tr('自动','Auto'),variant:showDetails?'quiet':'secondary',direct:true,
      enabled:!showDetails,onInvoke:()=>apply(undefined)});
    }else if(!byBias){
     const phases=scanTemplate&&selected===0&&arb.segments.length===4?[
      ['预偏置时长 (µs)','Pre-bias (µs)'],['正扫时长 (µs)','Forward sweep (µs)'],
      ['回扫时长 (µs)','Return sweep (µs)'],['归零时长 (µs)','Return to zero (µs)']
     ]:null;
     const timing=phases?panel('扫描时序','Sweep timing',controls):panel('段时长','Segment duration',controls);
     timing?.classList?.add('dkts-segment-duration-controls');
     if(phases)timing.classList.add('dkts-scan-timing-fields');
     const resize=(index,value)=>{
      const path='arb.segments.'+index+'.durationUs';
      if(!attempt(path,()=>{
       if(!(Number(value)>0)||!Number.isFinite(Number(value)))throw Error(tr('时长须大于 0 µs。','Duration must be greater than 0 µs.'));
       const resize=blocks=>({blocks:blocks.map((block,b)=>b!==selected?block:{...block,segments:block.segments.map((seg,i)=>
        i===index?model.resizeArbSegment(seg,value,parts[selected].ramps[i]?'manual':undefined):seg)})});
       putArb(resize(blockList()),partner?resize(partnerBlocks()):undefined);
      }))return;
      redrawDc();
     };
     const duration=(index,label)=>field(timing,label,arb.segments[index].durationUs,value=>resize(index,value),
      'arb.segments.'+index+'.durationUs',cycleSeries,false,false);
     if(phases)phases.forEach(([zh,en],index)=>duration(index,tr(zh,en)));
     else{
      const index=Math.max(0,Math.min(arb.segments.length-1,draft.arbDurationSegment??0));
      dcSelect(timing,tr('段','Segment'),String(index),arb.segments.map((_,i)=>({label:String(i+1),value:String(i)})),
       value=>{draft.arbDurationSegment=Number(value);redrawDc();},{key:'arb-duration-segment'});
      duration(index,tr('时长 (µs)','Duration (µs)'));
     }
    }
    sequenceLayout=dcLayout(host,byBias?'dkts-bias-step-layout':'dkts-bias-step-layout dkts-arb-workspace');
    if(byBias)sequenceLayout?.setAttribute('data-dkts-bias-timing','true');
    if(levelView){
     const startLevel=String(selected===0?(arb.segments[0]?.startV??'0'):(blocks[selected-1].segments.at(-1)?.stopV??'0'));
     const paired=partnerBlocks(),rows=model.arbLevelRows(arb,paired[selected]);
     const part=parts[selected];
     let offset=0;
     const shownRows=rows.map((r,i)=>{
      const first=offset;offset+=(r.ramp?1:0)+(r.hold?1:0);
      return {r,i,first};
     }).filter(({r,first})=>r.hold||part.own[first]===null);
     const startPartner=partner?String(selected===0?paired[0].segments[0].startV:paired[selected-1].segments.at(-1).stopV):undefined;
     const seq=panel('时序表','Timing table',sequenceLayout,tableHeader);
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
      const main={blocks:all},peer=partner?{blocks:other}:undefined;
      draft.arbPreviewSegment='';
      if(attempt('edgePercent',()=>pulseEdges?fitArb(main,peer,requested):putArb(main,peer)))redrawDc();
     };
     const withRow=(i,patch)=>rows.map((r,j)=>j===i?{...r,...patch}:r);
     const pageIndex=pageFor(shownRows.length);
     const table=dcLayout(seq,'dkts-bias-step-table dkts-level-table'+(partner?' dkts-bias-pair-table':''));
     const header=dcLayout(table,'dkts-bias-step-header dkts-bias-step-row dkts-time-column-head');
     const levelLabel=values.terminal+' · '+t(logicalNames[values.terminal])+' (V)';
     const partnerLabel=partner?partner.terminal+' · '+t(logicalNames[partner.terminal])+' (V)':'';
     const heads=[[tr('行','Row'),null],
      [tr('时长 (µs)','Duration (µs)'),pulseEdges?tr('脉宽包含上升、平顶和下降时间。','Pulse duration includes the rise, flat top and fall.'):null],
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
     app.fieldColumnLabels(row,330,'table');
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
      const segmentIndex=first+Number(Boolean(r.ramp&&r.hold));
      const total=part.widthUs[segmentIndex];
      input(tr('时长 (µs)','Duration (µs)'),total,v=>{
       if(Number(v)===total||cycleSeries)return;
       const durationPath=segPath(segmentIndex)+'durationUs';
       const apply=()=>{
        if(!(Number(v)>0)||!Number.isFinite(Number(v)))throw Error(tr('时长须大于 0 µs。','Duration must be greater than 0 µs.'));
        if(preset){
         const parameter={pund:'widthUs',peLoop:Number(r.level)===Number(values.peLoop?.vRead)&&r.hold?.measure?'readUs':'writeUs'}[preset];
         if(parameter&&r.hold&&part.edges[segmentIndex].length){
          fitPreset(preset,{...values[preset],[parameter]:v},requested);
          return;
         }
        }
        const overrides=[];overrides[selected]=[];overrides[selected][segmentIndex]=v;
        if(pulseEdges)fitArb(values.arb,values.arbPartner?.arb,requested,overrides);
        else{
         const resize=blocks=>({blocks:blocks.map((block,b)=>b!==selected?block:{...block,segments:block.segments.map((seg,j)=>
          j===segmentIndex?model.resizeArbSegment(seg,v,part.ramps[j]?'manual':undefined):seg)})});
         putArb(resize(blockList()),partner?resize(partnerBlocks()):undefined);
        }
       };
       if(attempt(durationPath,apply))redrawDc();
      },segPath(segmentIndex)+'durationUs',false,'0',cycleSeries);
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
      // R-20261213-001 item 3: a cycle's rows come from the settings above, so its − / + show but stay disabled.
      if(cycleSeries){
       app.controls4200.rowActions(row,{id:'dkts-level-'+i,removeTitle:cycleRowsTitle,addTitle:cycleRowsTitle,canRemove:false,canAdd:false});
       return;
      }
      const without=rows.filter((_,j)=>j!==i);
      const remaining=model.arbFromLevelRows(without,startLevel,startPartner).length;
      // R-20261212-008: the row ends with the DC − / +; + inserts a row holding this level after it.
      app.controls4200.rowActions(row,{id:'dkts-level-'+i,
       removeTitle:tr('删除第 ','Remove row ')+(i+1)+tr(' 行',''),addTitle:tr('在第 ','Insert a row after row ')+(i+1)+tr(' 行后插入一行',''),
       canRemove:remaining>=3,canAdd:totalOther+arb.segments.length<2046,
       onRemove:()=>commit(without),
       onAdd:()=>{
        draft.arbPage=Math.floor((i+1)/32);
        commit([...rows.slice(0,i+1),{level:r.level??startLevel,edgeUs:'',holdUs:'10',measure:'off',ramp:null,hold:null},...rows.slice(i+1)]);
       }});
     });
     pager(seq,shownRows.length);
    }
    if(!levelView){
    const rowIndices=arb.segments.map((_,i)=>i);
    const count=rowIndices.length;
    const seq=panel('时序表','Timing table',sequenceLayout,tableHeader);
    const pageIndex=pageFor(count);
    // A waveform row ends at its level: the segment runs from the previous level to this one, so an equal
    // level holds and a different one ramps. The next row (and sequence) starts where this one stops.
    const setLevel=(arbValue,i,v)=>({blocks:blocksOf(arbValue).map((block,b)=>b!==selected?block:
     {...block,segments:block.segments.map((s,j)=>j===i?{...s,stopV:v}:s)})});
    const editBias=(i,key,val)=>{
     const active=values.biasSteps;
     const plan=showDetails||active.edgeMode==='auto'?active:resizedBias(active,'auto');
     const next=i===null?{...plan,[key]:val}:{...plan,segments:plan.segments.map((row,j)=>j===i?{...row,[key]:val}:row)};
     const field=i===null?'biasSteps.'+key:'biasSteps.segments.'+i+'.'+key;
     if(attempt(field,()=>{
      if(['durationUs','edgeUs','returnEdgeUs'].includes(key)&&(!(Number(val)>0)||!Number.isFinite(Number(val))))
       throw Error(tr('时长须大于 0 µs。','Duration must be greater than 0 µs.'));
      put('biasSteps',showDetails?next:fitBias(next,edgeRequest(next.edgeRequest,next.edgePercent)));
     }))redrawDc();
    };
    const editMain=(i,key,val)=>{
     if(byBias){editBias(i,key,val);return;}
     if(key==='stopV'){putArb(linkLevels(setLevel(values.arb,i,val)));redrawDc();return;}
     const row=arb.segments[i],motion=parts[selected].ramps[i];
     const next=key==='durationUs'?model.resizeArbSegment(row,val,motion?'manual':undefined):
      key==='measure'&&val&&!row.measure?{...row,measure:true,measureStartUs:'0',measureStopUs:row.durationUs}:{...row,[key]:val};
     change('segments',blockList()[selected].segments.map((seg,j)=>j===i?next:seg));
     redrawDc();
    };
    const editPartner=(i,val)=>{
     if(byBias){editBias(i,'partnerBiasV',val);return;}
     put('arbPartner',{...values.arbPartner,arb:linkLevels(setLevel(values.arbPartner.arb,i,val))});redrawDc();
    };
    const levelOf=(i,which)=>{
     if(!which)return byBias?arb.segments[i].biasV:arb.segments[i].stopV;
     if(byBias)return (derived?resolved?.biasSteps:values.biasSteps)?.segments[i]?.partnerBiasV??(derived?'':'0');
     return (derived?resolvedPartnerBlocks:partnerBlocks())[selected]?.segments[i]?.stopV??(derived?'':'0');
    };
    const terminals=[values.terminal,...(partner?[values[partnerKey].terminal]:[])];
    const table=dcLayout(seq,'dkts-bias-step-table'+(partner?' dkts-bias-pair-table':'')+(showDetails&&byBias?' dkts-bias-manual-table':''));
    const levelLabel=terminal=>terminal+' · '+t(logicalNames[terminal])+' (V)';
    const header=dcLayout(table,'dkts-bias-step-header dkts-bias-step-row dkts-time-column-head');
    const holdLabel=byBias&&showDetails?['平顶 (µs)','Flat top (µs)']:['时长 (µs)','Duration (µs)'];
    const edgeLabel=tr('边沿 (µs)','Edge (µs)');
    const columns=[['段','No.'],...(showDetails&&byBias?[[edgeLabel,edgeLabel]]:[]),holdLabel,
     ...terminals.map(term=>[levelLabel(term),levelLabel(term)]),['测量','Measure'],
     ['起点 (µs)','Start (µs)'],['终点 (µs)','Stop (µs)']];
    columns.forEach(([zh,en],index)=>{
     const label=tr(zh,en);
     if(zh==='测量'||!byBias&&index===2||byBias&&!showDetails&&index===1){
      const caption=dcLayout(header,'dkts-bias-column-caption');
      units.note.create(caption,{variant:'meta',text:label});
      timeHelp(caption,label,byBias&&index===1?tr('时长包含该行的平顶与边沿。','Duration includes the flat top and edges assigned to this row.'):index===2?tr('段结束时的电平。每段从上一段的电平线性变到这个值；与上一段相同就是保持。',
       'The level at the end of the segment. Each segment ramps from the previous level to this one; the same level holds.'):
       byBias?tr('启用后可设置测量窗口。终点留空表示段末。','Enable to set the measurement window. Leave the stop blank for the segment end.'):
       tr('启用后填写段内测量窗口。','Enable to set the measurement window within this segment.'));
     }else units.note.create(header,{variant:'meta',text:label});
    });
    for(let position=pageIndex*32;position<Math.min(count,(pageIndex+1)*32);position++){
     const i=rowIndices[position];
     const s=arb.segments[i],row=dcLayout(table,'dkts-bias-step-row');
     app.fieldColumnLabels(row,330,'table');
     row?.setAttribute?.(byBias?'data-dkts-bias-row':'data-dkts-arb-row',String(position+1));
     if(byBias)app.fieldContainerFit(row,{kind:'table-row',maxTableWidthPx:330,minEditorWidthPx:600});
     const moving=!byBias&&parts[selected].ramps[i];
     const ramp=Number(s.startV)!==Number(s.stopV)?s:(derived?resolvedPartnerBlocks:partnerBlocks())[selected]?.segments[i];
     const direction=Number(ramp?.stopV)>Number(ramp?.startV)?'↑':'↓';
     units.note.create(row,{variant:'meta',text:String(position+1)+(moving?direction:'')});
     const rowPath=path+'.segments.'+i+'.';
     const labelFor=label=>tr('段 ','Segment ')+(i+1)+' · '+label;
     if(byBias&&showDetails){
      const edge=biasLayout?.edges[i];
      const input=field(row,edgeLabel,s.edgeUs||edge?.durationUs||'',v=>editBias(i,'edgeUs',v),rowPath+'edgeUs',!edge&&!s.edgeUs,false,false);
      input.control?.setAttribute('placeholder','—');
      input.control?.setAttribute('aria-label',labelFor(edgeLabel));
     }
     const durationLabel=moving?edgeLabel:tr(...holdLabel);
     const shown=byBias&&!showDetails&&arb.edgeMode!=='auto'&&biasLayout?
      Number((Number(s.durationUs)+biasLayout.owned[i]).toFixed(8)):s.durationUs;
     const duration=field(row,durationLabel,shown,v=>editMain(i,'durationUs',v),rowPath+'durationUs',false,false,false);
     duration.control?.setAttribute('aria-label',labelFor(durationLabel));
     terminals.forEach((term,which)=>{
      const key=which?(byBias?'partnerBiasV':'stopV'):(byBias?'biasV':'stopV');
      const label=levelLabel(term),input=field(row,label,levelOf(i,which),v=>{
       if(which)editPartner(i,v);
       else editMain(i,key,v);
      },which&&!byBias?'arbPartner.arb.blocks.'+selected+'.segments.'+i+'.stopV':rowPath+key,
      false,!byBias&&!scanTemplate||Boolean(which&&derived),false);
      input.control?.setAttribute('aria-label',labelFor(label));
      if(which&&derived)input.control?.setAttribute('placeholder','—');
     });
     dcSelect(row,tr('测量','Measure'),s.measure?'on':'off',[
      {value:'off',label:byBias?tr('不测量','Off'):tr('关','Off')},{value:'on',label:byBias?tr('测量','On'):tr('开','On')}
     ],v=>editMain(i,'measure',v==='on'),{key:'arb-measure-'+i,ariaLabel:labelFor(tr('测量','Measure')),disabled:cycleSeries});
     for(const [key,zh,en] of [['measureStartUs','测量起点 (µs)','Measure start (µs)'],
      ['measureStopUs','测量终点 (µs)','Measure stop (µs)']]){
      const label=tr(zh,en),input=field(row,label,s.measure?s[key]:'',v=>editMain(i,key,v),rowPath+key,!s.measure,cycleSeries);
      input.control?.setAttribute('placeholder',byBias&&s.measure&&key==='measureStopUs'?tr('段末','Segment end'):'—');
      input.control?.setAttribute('aria-label',labelFor(label));
     }
     if(!byBias){
      // R-20261212-012 item 1: segment rows end with the DC − / + too; + inserts a 10 µs hold at this
      // segment's end level (every terminal), − removes the segment and the levels re-link.
      if(cycleSeries)app.controls4200.rowActions(row,{id:'dkts-arb-segment-'+i,removeTitle:cycleRowsTitle,addTitle:cycleRowsTitle,canRemove:false,canAdd:false});
      else app.controls4200.rowActions(row,{id:'dkts-arb-segment-'+i,
       removeTitle:tr('删除段 ','Remove segment ')+(i+1),addTitle:tr('在段 ','Insert a segment after segment ')+(i+1)+tr(' 后插入一段',''),
       canRemove:count>1,canAdd:blocks.reduce((n,b)=>n+b.segments.length,0)<2048,
       onRemove:()=>{
        draft.arbPreviewSegment='';
        const drop=arbValue=>arbValue&&linkLevels({blocks:blocksOf(arbValue).map((block,b)=>b!==selected?block:
         {...block,segments:block.segments.filter((_,j)=>j!==i)})});
        putArb(drop(values.arb),drop(values.arbPartner?.arb));redrawDc();
       },
       onAdd:()=>{
        draft.arbPreviewSegment='';
        const insert=arbValue=>arbValue&&linkLevels({blocks:blocksOf(arbValue).map((block,b)=>{
         if(b!==selected)return block;
         const source=block.segments[i]||{};
         const hold={...source,startV:source.stopV??'0',stopV:source.stopV??'0',durationUs:'10',
          measure:false,measureStartUs:'0',measureStopUs:''};
         return {...block,segments:[...block.segments.slice(0,i+1),hold,...block.segments.slice(i+1)]};
        })});
        putArb(insert(values.arb),insert(values.arbPartner?.arb));
        draft.arbPage=Math.floor((i+1)/32);redrawDc();
       }});
      continue;
     }
     // R-20261212-008: the row ends with the DC − / +; + inserts a 10 µs segment at this bias after it.
     const putBias=change=>{
      const active=values.biasSteps,base=showDetails||active.edgeMode==='auto'?active:resizedBias(active,'auto');
      const next={...base,segments:change(base.segments)};
      return attempt('biasSteps',()=>put('biasSteps',showDetails?next:fitBias(next,edgeRequest(next.edgeRequest,next.edgePercent))));
     };
     app.controls4200.rowActions(row,{id:'dkts-arb-'+i,
      removeTitle:tr('删除段 ','Remove segment ')+(i+1),addTitle:tr('在段 ','Insert a segment after segment ')+(i+1)+tr(' 后插入一段',''),
      canRemove:count>1,canAdd:blocks.reduce((n,b)=>n+b.segments.length,0)<2048,
      onRemove:()=>{draft.arbPreviewSegment='';if(putBias(list=>list.filter((_,j)=>i!==j)))redrawDc();},
      onAdd:()=>{
       draft.arbPreviewSegment='';
       const source=blockList()[selected].segments[i]||{};
       const added={biasV:source.biasV??'0',...(partner?{partnerBiasV:source.partnerBiasV??'0'}:{}),
        durationUs:'10',measure:false,measureStartUs:'0',measureStopUs:''};
       if(!putBias(list=>[...list.slice(0,i+1),added,...list.slice(i+1)]))return;
       draft.arbPage=Math.floor((i+1)/32);redrawDc();
       late.focusParameter(path+'.segments.'+(i+1)+'.biasV');
      }});
    }
    if(byBias&&showDetails&&(biasLayout?.edges.at(-1)||arb.returnEdgeUs)){
     const end=dcLayout(seq,'dkts-bias-return-edge');
     field(end,tr('回到 0 V 的边沿 (µs)','Return to 0 V edge (µs)'),arb.returnEdgeUs||biasLayout.edges.at(-1).durationUs,
      v=>editBias(null,'returnEdgeUs',v),'biasSteps.returnEdgeUs',false,false,false);
    }
    pager(seq,count);
    }
   }else if(ws.editorSection==='target'){
    if(p.template==='pmu-smu-corun'){
     const cadence=panel('漏极 SMU · 读取节奏','Drain SMU · Read cadence');
     units.note.create(cadence,{variant:'meta',text:tr('SMU 按自己的节奏分别读取 Id、Vd，PMU 与 SMU 采用独立时间轴。','SMU reads separate Id and Vd at its own cadence; PMU and SMU retain independent time axes.')});
     const c=values.corun||{};
     for(const [key,zh,en] of [['firstMs','首次读取延迟 (ms)','First read delay (ms)'],['intervalMs','读取间隔 (ms)','Read interval (ms)'],['pairs','I/V 读取组数','I/V read pairs'],['plc','积分时间 (PLC)','Integration (PLC)']])
      field(cadence,tr(zh,en),c[key]??'',value=>put('corun',{...c,[key]:value},'corun.'+key),'corun.'+key,false,false,false);
    }else if(values.sequenceDrainBias)units.note.create(host,{variant:'meta',text:values.interleave?tr('每个扫描点的 PMU 序列结束后独立读取 D 的 Id / Vd。','D Id / Vd are read separately after the PMU sequence at each scan point.'):tr('D 的 Id / Vd 在整个 PMU 序列结束后独立读取。','D Id / Vd are read separately once the entire PMU sequence has finished.')});
    const event=panel('PMU 测量事件','PMU acquisition');
    for(const [label,config,isPartner] of [[t(logicalNames[values.terminal]),values,false],...(partner?[[t(logicalNames[partner.terminal]),byBias?partnerConfig():partner,true]]:[])]){
     const acquisition=dcSelect(event,label+' · '+tr('采样方式','Acquisition'),config.mode,[
      {value:'spot',label:tr('窗口均值（每窗 1 点）','Spot mean (1 point per window)')},{value:'waveform',label:tr('窗口波形（逐点）','Waveform (every sample)')}
     ],v=>{if(isPartner)put(partnerKey,{...values[partnerKey],mode:v});else put('mode',v);refresh();},{key:'arb-mode-'+label});
     if(byBias)timeHelp(acquisition.label,tr('采样方式','Acquisition'),tr(
      '窗口均值每窗返回一条，波形返回逐点数据。','Spot mean returns one result per window. Waveform returns each sample.'));
    }
    if(!byBias){
     const controls=dcLayout(event,'dkts-arb-rate-control');
     const rate=field(controls,tr('采样率 (采样点/秒)','Sample rate (samples/s)'),formatSampleRate(values.rateHz),value=>{
      delete draft.pmuTimingIssue;
      put('rateHz',String(value).trim());refresh();
     },'rateHz',false,false,false);
     rate.control?.addEventListener?.('blur',()=>rate.setValue(formatSampleRate(rate.control.value)));
     units.action.create(controls,{id:'dkts-arb-auto-rate',label:tr('自动','Auto'),variant:'secondary',direct:true,onInvoke:()=>{
      if(!attempt('rateHz',()=>{
       const rateHz=hardware.suggestArbSampleRate(model.resolveTimingVoltages(values),timingContext());
       rate.setValue(formatSampleRate(rateHz));
       put('rateHz',String(rateHz));
      }))return;
      refresh();
     }});
    }
   }else{
    const strategy=panel('测量策略','Strategy');
    if(p.template==='pmu-smu-corun'){
     const c=values.corun||{};
     field(strategy,tr('允许启动迟到 (ms)','Allowed start lateness (ms)'),c.graceMs??'',value=>put('corun',{...c,graceMs:value},'corun.graceMs'),'corun.graceMs',false,false,false);
     units.note.create(strategy,{variant:'meta',text:tr('这是计划启动容差，不代表 PMU 与 SMU 边沿或读数同步。','This is a scheduling tolerance, not synchronized PMU/SMU edges or readings.')});
    }
    if(byBias)rangeDisplay=dcInput(strategy,tr('电压量程（自动）','Auto voltage range'),'—',null,{key:'pmu-auto-range',readOnly:true}).control;
    if(!byBias){
     dcInput(strategy,tr('定时','Timing'),tr('4225-PMU 硬件定时','4225-PMU hardware timing'),null,{key:'pmu-timing',readOnly:true});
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
    ],value=>{draft.arbPreviewBlock=value;draft.arbPreviewSegment='';if(previewOnly)render();else redrawDc();},{key:'arb-preview-block'});
    timeHelp(sequence.label,label,tr(
     '全部序列按执行顺序各显示一遍。单看一个序列时，预览时间从 0 开始。',
     'All sequences are shown once in execution order. A single sequence starts at zero in the preview.'));
    const segmentOptions=blocks.flatMap((block,i)=>previewBlock!==''&&Number(previewBlock)!==i?[]:
     block.segments.map((_,j)=>({value:(i+1)+'.'+(j+1),label:tr('序列 ','Sequence ')+(i+1)+tr(' · 段 ',' · Segment ')+(j+1)})));
    dcSelect(filters,tr('显示时序段','Show segments'),draft.arbPreviewSegment??'',[{value:'',label:tr('全部时序段','All segments')},
     ...segmentOptions],value=>{draft.arbPreviewSegment=value;draw();},{key:'arb-preview-segment'});
   }
   if(ws.editorSection==='sweep'){
    plot=createPlanPlot(sequenceLayout||host,p,tr('时序预览','Timing preview'),byBias?tr('时间 (µs)','Time (µs)'):tr('预览时间 (µs)','Preview time (µs)'),tr('计划偏置 (V)','Planned bias (V)'),()=>data,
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
      hardware.segmentArbTimeline(config,previewBlock===''?null:Number(previewBlock),timingContext()).filter(segment=>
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
      else data.curves.push({id:'arb-segment-'+id,label:id,color,opacity:1,strokeWidth:2,points:ends,legend:segments.length<=10});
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
      const secondPoints=hardware.segmentArbTimeline(second,previewBlock===''?null:Number(previewBlock),{withRpm:timingContext().partnerWithRpm}).filter(segment=>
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
   const summary=app.planSummary()||dcLayout(host,'dkts-plan-summary');
   function refresh(){
    draw();summary.replaceChildren();
    for(const [note,isPartner] of modeNotes){const text=perWindowText(isPartner?partnerConfig():values);if(note&&note.textContent!==text)note.textContent=text;}
    if(rangeDisplay||currentRangeControl){
     let range;
     try{range=hardware.segmentArbVoltageRange(values);}catch{}
     if(rangeDisplay)rangeDisplay.value=range?range+' V':'—';
     const port=pulsePort(p,values);
     if(currentRangeControl)currentRangeControl.setOptions?.(rangeOptions({...values,rangeV:range},port),{value:values.currentRangeA});
     if(partnerRangeControl&&values.biasPartner){
      const pc=values.biasPartner,pport=pulsePort(p,{...values,...pc});
      let secondRange;
      try{secondRange=hardware.segmentArbVoltageRange(hardware.biasStepChannel(model.resolveTimingVoltages(values),1));}catch{}
      partnerRangeControl.setOptions?.(rangeOptions({...pc,rangeV:secondRange},pport),{value:pc.currentRangeA});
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
 window.DKDSPluginModules.define('com.dkts.keithley-4200','waveformPanel',Object.freeze({attach,waveformTerminalChoices,waveformChannelField}),{replace:true});
})();

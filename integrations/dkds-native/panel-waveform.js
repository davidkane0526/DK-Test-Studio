(()=>{
 'use strict';
 // Segment Arb waveform editor.
 // Part of the 4200A workbench: see panel-context.js for "late", "app" and "ws".
 function attach({ctx,app,late,ws}){
  const {tr,t,scalarField,pulsePort,createPlanPlot,emptyPlanPlot,arbSegmentColor,timeHelp,formatSi,
   pmuLoadChooser,reciprocal,renderSamplingField,dcLayout,dcPanel,dcInput,dcSelect,redrawDc,terminalColor,
   renderTimeMode,render,mountParameterIssue}=late;
  const {model,units,hardware,logicalNames}=app;
  Object.assign(app,{renderArbTiming});
  function renderArbTiming(host,p,values,put,panel,timeSettings){
   const draft=ws.editorPlan.draft,byBias=values.testMode==='bias-steps',path=byBias?'biasSteps':'arb';
   // R-20261210-025: a time bias table has its second PMU channel in biasPartner.
   const partnerKey=byBias?'biasPartner':'arbPartner',partner=values[partnerKey],partnerActive=Boolean(!byBias&&partner&&draft.arbChannel===1);
   const partnerConfig=()=>byBias?(values.biasPartner?hardware.biasStepChannel(values,1):null):values.arbPartner;
   const modeNotes=[];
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
   let sequenceLayout,edgeDisplay,rangeDisplay,currentRangeControl,partnerRangeControl;
   if(ws.editorSection==='sweep'){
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
     // R-20261210-025: the second PMU port is always offered here.
     const second=panel('第二 PMU 通道','Second PMU channel',setup);
     second?.classList?.add('dkts-pmu-time-settings');
     const otherChannel=values.channel==='1'?'2':'1';
     dcSelect(second,tr('第二端子','Second terminal'),values.biasPartner?.terminal||'None',[
      {value:'None',label:tr('未启用','Off')},
      ...['S','D','G'].filter(key=>key!==values.terminal).map(key=>({value:key,
       label:t(logicalNames[key])+' · '+pulsePort(p,{...values,terminal:key,channel:values.biasPartner?.channel??otherChannel}).resource}))
     ],terminal=>{
      const old=values.biasPartner;
      if(terminal==='None')put('biasPartner',null);
      else{
       put('biasPartner',old?{...old,terminal}:{terminal,channel:otherChannel,loadOhms:values.loadOhms,currentRangeA:'',mode:values.mode});
       if(!old)put('biasSteps',{...values.biasSteps,segments:values.biasSteps.segments.map(row=>({...row,partnerBiasV:row.partnerBiasV??'0'}))});
      }
      redrawDc();
     },{key:'pmu-second-terminal',path:'pmu.biasPartner.terminal'});
     const pc=values.biasPartner;
     units.note.create(second,{variant:'meta',text:tr('两通道须在同一块 PMU 卡上','Both channels must be on one PMU card')});
     if(pc){
      const putPartner=(key,value)=>put('biasPartner',{...values.biasPartner,[key]:value});
      if(!pulsePort(p,{...values,...pc}).match?.[3])dcSelect(second,tr('卡内通道','Card channel'),String(pc.channel),[{value:'1',label:'CH1'},{value:'2',label:'CH2'}],
       value=>{putPartner('channel',value);render();},{key:'pmu-partner-channel',path:'pmu.biasPartner.channel'});
      pmuLoadChooser(second,loadLabel,pc.loadOhms,v=>putPartner('loadOhms',v),render,
       (host,label)=>field(host,label,pc.loadOhms,v=>{putPartner('loadOhms',v);refresh();},'biasPartner.loadOhms'),'time-second');
      partnerRangeControl=dcSelect(second,currentLabel,pc.currentRangeA,[{value:'',label:tr('请选择','Select')}],
       value=>{putPartner('currentRangeA',value);refresh();},{key:'pmu-partner-currentRangeA',path:'pmu.biasPartner.currentRangeA'});
     }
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
    const paired=byBias&&values.biasPartner;
    const table=dcLayout(seq,byBias?'dkts-bias-step-table'+(paired?' dkts-bias-pair-table':''):'dkts-bias-step-table dkts-arb-step-table');
    const biasLabel=terminal=>terminal+' · '+t(logicalNames[terminal])+' (V)';
    const shapeFields=paired?[['biasV',biasLabel(values.terminal),biasLabel(values.terminal)],['partnerBiasV',biasLabel(paired.terminal),biasLabel(paired.terminal)],['durationUs','保持 (µs)','Hold (µs)']]:
     byBias?[['biasV','偏置 (V)','Bias (V)'],['durationUs','保持 (µs)','Hold (µs)']]:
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
      const label=tr(zh,en),input=field(row,label,s[key],v=>{
       // R-20261209-004: the next segment starts where this one stops.
       const list=blockList()[selected].segments,next=list[i+1];
       if(key==='stopV'&&next&&next.startV===list[i].stopV){
        change('segments',list.map((x,j)=>j===i?{...x,stopV:v}:j===i+1?{...x,startV:v}:x));
        const nextInput=late.parameterInput(path+'.segments.'+(i+1)+'.startV');
        if(nextInput)nextInput.value=v;
       }else edit(i,key,v);
      },rowPath+key);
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
     ctx.ui.parts.markRowButton(remove,'remove');
     remove?.setAttribute?.('aria-label',tr('删除段 ','Remove segment ')+(i+1));
    }
    if(blocks.reduce((n,b)=>n+b.segments.length,0)<2048)
     units.action.create(seq,{id:'dkts-arb-add',label:'＋ '+(byBias?tr('新增时间段','Add time segment'):tr('新增时序段','Add segment')),
      variant:'secondary',className:'dkts-bias-step-add',direct:true,onInvoke:()=>{
       const segments=blockList()[selected].segments,last=segments.at(-1);
       const voltage=byBias?{biasV:last.biasV,...(paired?{partnerBiasV:last.partnerBiasV??'0'}:{})}:{startV:last.stopV,stopV:last.stopV};
       change('segments',[...segments,{...voltage,durationUs:'10',measure:false,measureStartUs:'0',measureStopUs:byBias?'':'0'}]);
       draft.arbPage=Math.floor(count/32);redrawDc();
       late.focusParameter(path+'.segments.'+count+'.'+(byBias?'biasV':'stopV'));
      }});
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
    if(byBias)rangeDisplay=dcInput(strategy,tr('自动电压档','Auto voltage range'),'—',null,{key:'pmu-auto-range',readOnly:true}).control;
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
     if(byBias&&values.biasPartner){
      const second=partnerConfig(),secondTerminal=second.terminal;
      const secondPoints=hardware.segmentArbPreview(second,0,timingContext()).segments.flatMap(({startTicks,endTicks,startV,stopV,index,window})=>{
       data.rows.push({source:'planned',terminal:secondTerminal,segment:index,start_us:startTicks/100,end_us:endTicks/100,start_V:startV,end_V:stopV,
        window_start_us:window?window.startTicks/100:'',window_end_us:window?window.endTicks/100:''});
       return [{x:startTicks/100,y:startV},{x:endTicks/100,y:stopV}];
      });
      data.curves.push({id:secondTerminal,label:secondTerminal+' · '+pulsePort(p,{...values,...values.biasPartner}).resource,color:terminalColor(secondTerminal),points:secondPoints});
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
    if(edgeDisplay)edgeDisplay.value='—';
    if(rangeDisplay||currentRangeControl){
     let range;
     try{range=hardware.segmentArbVoltageRange(values);}catch{}
     if(rangeDisplay)rangeDisplay.value=range?range+' V':'—';
     const context=timingContext(),port=pulsePort(p,settings);
     const ranges=range&&port.pmuVerified?hardware.getPmuCurrentRanges(range,context.withRpm).map(String):[];
     const options=[{value:'',label:tr('请选择','Select')},...ranges.map(value=>({value,label:formatSi(value,'A')}))];
     if(values.currentRangeA&&!ranges.includes(values.currentRangeA))
      options.push({value:values.currentRangeA,label:formatSi(values.currentRangeA,'A')+' · '+tr('待核对','Review')});
     currentRangeControl?.setOptions?.(options,{value:values.currentRangeA});
     if(partnerRangeControl&&values.biasPartner){
      const pc=values.biasPartner,pport=pulsePort(p,{...values,...pc});
      let secondRange;
      try{secondRange=hardware.segmentArbVoltageRange(partnerConfig());}catch{}
      const list=secondRange&&pport.pmuVerified?hardware.getPmuCurrentRanges(secondRange,pport.pmuVerified&&pport.withRpm).map(String):[];
      const choices=[{value:'',label:tr('请选择','Select')},...list.map(value=>({value,label:formatSi(value,'A')}))];
      if(pc.currentRangeA&&!list.includes(pc.currentRangeA))choices.push({value:pc.currentRangeA,label:formatSi(pc.currentRangeA,'A')+' · '+tr('待核对','Review')});
      partnerRangeControl.setOptions?.(choices,{value:pc.currentRangeA});
     }
    }
    try{
     const s=model.timedSummary('pulse',values,timingContext());
     if(edgeDisplay)edgeDisplay.value=s.transitionUs.join(' / ')||'—';
     const count=byBias?values.biasSteps.segments.length+' '+tr('个保持段，含过渡共 ','holds, with transitions '):'';
     const blocks=s.blocks?s.blocks.length+' '+tr('序列','sequences')+' · ':'';
     units.note.create(summary,{variant:'meta',text:blocks+count+s.segments.length+' '+tr('段','segments')+
      (s.blocks?'':' × '+s.loops)+' · '+s.durationS+' s · '+tr('预计记录 ','Estimated records ')+(s.totalEstimatedRecords??s.estimatedRecords)+
      (byBias&&s.records?' · '+perWindowText(values,s):'')});
     if(s.loadOhms===null||values.currentRangeA===''||s.partner&&(s.partner.loadOhms===null||partner.currentRangeA===''))
      units.note.create(summary,{variant:'warning',text:tr('请填写负载并选择固定电流档。','Enter the load and select a fixed current range.')});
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

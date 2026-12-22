(()=>{
 'use strict';
 const ID='com.dkts.keithley-4200',WAVE_ANCHORS=['after-group','after-point','during'];
 const copy=value=>JSON.parse(JSON.stringify(value));
 const blocks=arb=>arb?.blocks||(arb?.segments?[arb]:[]);
 const finite=value=>String(value??'').trim()!==''&&Number.isFinite(Number(value));
 const show=value=>value===undefined||value===null||value===''?'—':String(value);
 function segmentRows(block,peer){
  let absolute=0;
  return (block?.segments||[]).map((main,index)=>{
   const other=peer?.segments?.[index]||null,offset=absolute;
   absolute=absolute===null||!finite(main.durationUs)?null:absolute+Number(main.durationUs);
   return {index,offset,main,other};
  });
 }
 function attach({ctx,app,late,ws}){
  const {tr,state,active,fsproField,scalarField,dcSelect,dcPanel,render,commitTransaction,pulsePort,timingTablePager,rangeChoices,renderArbTiming}=late;
  const {model,units,measurementRuntime,timingDrafts,controls4200,hardware}=app;
  const drafts=new Map(),pages=new Map();
  const noEdit=()=>{};
  // Fixed shared column policy: rows cannot change their tracks with measurement on/off,
  // and a wide window gives space to the preview rather than stretching form controls.
  const tracks=sizes=>({overflow:'scroll',gap:6,rowGap:4,items:sizes.map(min=>({min,preferred:min,max:min,fixed:true}))});
  const widths=[72,66,118,118,254],tableWidth=widths.reduce((a,b)=>a+b,0)+6*(widths.length-1)+14;
  const widthPolicy=tracks(widths);
  const notes=(host,text,variant='meta')=>units.note.create(host,{variant,text});
  const layout=(host,geometry={})=>units.layout.create(host,{variant:'identity',geometry});
  const field=(host,label,value,onCommit,disabled=false)=>scalarField(host,label,String(value??''),onCommit||noEdit,disabled,{'aria-label':label},!onCommit,false);
  const inlineField=(host,label,value,onCommit,disabled=false)=>scalarField(host,false,String(value??''),onCommit||noEdit,disabled,
   {'aria-label':label,title:label,...(disabled?{placeholder:'—'}:{})},!onCommit&&!disabled,false);
  const pair=(host,label,value,nextLabel,next,update,updateNext)=>{
   const box=units.layout.create(host,{variant:'content-row',widthPolicy:tracks([47,12,47])});
   inlineField(box,label,value,update);notes(layout(box,{alignSelf:'center'}),'→');inlineField(box,nextLabel,next,updateNext);
  };
  const textField=(host,label,value,onChange)=>fsproField(host,{kind:'input',label,value:String(value??''),
   onChange:event=>onChange(String(event.target.value).trim())});
  const options=(items)=>items.map(([value,label])=>({value:String(value),label}));
  const action=(host,id,label,onInvoke,variant='secondary')=>units.action.create(host,{id:'dkts-mixed-'+id,label,title:label,variant,direct:true,onInvoke});
  Object.assign(app,{renderMixedTiming});
  function renderMixedTiming(host,page){
   const view=model.mixedTimelineView(page);if(!view)return false;
   const saved=page.timing;
   let edit=drafts.get(page.id);
   const signature=JSON.stringify([page.template,saved,page.terminals]);
   if(!edit||edit.signature!==signature){
    edit={signature,read:{},scan:{},timingPatch:{},error:'',dirty:false};
    drafts.set(page.id,edit);
   }
   const display={...saved,...edit.timingPatch,
    arbPartner:edit.timingPatch.arbPartner?{...saved.arbPartner,...edit.timingPatch.arbPartner}:saved.arbPartner,
    sequenceDrainBias:{...saved.sequenceDrainBias,...edit.timingPatch.sequenceDrainBias}};
   const read={...view.read,...edit.read},scan=view.scan?{...view.scan,...edit.scan}:null;
   const main=display.terminal||'G',other=display.arbPartner?.terminal||'B';
   const route=(logical,config)=>logical==='D'?(page.terminals.find(row=>row.logical==='D')?.resource||'—'):
    pulsePort(page,{...display,...config,terminal:logical}).resource;
   const portName=(logical,config)=>logical+' · '+route(logical,config);
   const anchorLabel=value=>({
    'after-group':tr('整组完成后','After group'), 'after-point':tr('每点完成后','After each point'), during:tr('波形运行期间','During waveform')
   })[value]||'—';
   let pendingChip=null;
   const stage=(section,key,value)=>{edit[section][key]=value;edit.error='';edit.dirty=true;if(pendingChip)pendingChip.textContent=tr('修改未应用。','Unapplied changes.');};
   const patch=(key,value)=>stage('timingPatch',key,value);
   const nested=(path,key,value)=>patch(path,{...edit.timingPatch[path],[key]:value});
   const rerender=()=>render();
   const anchor=value=>{
    // These draft values belong to the in-waveform cadence only.
    if(value!=='during')for(const key of ['intervalMs','pairs','plc','graceMs'])delete edit.read[key];
    stage('read','anchor',value);rerender();
   };
   const dra=()=>{if(edit.dirty){drafts.delete(page.id);rerender();}};
   const apply=()=>{
    if(!edit.dirty)return;
    // Apply groups related settings in one real model transaction; intermediate
    // invalid inputs never write a different route into the project.
    commitTransaction(()=>{
     try{
      const current=active();
      if(current?.id!==page.id||JSON.stringify([current.template,current.timing,current.terminals])!==signature)
       throw new Error(tr('测试已变更，请重新编辑。','This test changed. Edit it again.'));
      const p={};
      for(const section of ['read','scan','timingPatch'])if(Object.keys(edit[section]).length)p[section]=edit[section];
      const next=model.editMixedTimeline(state(),p);
      drafts.delete(page.id);timingDrafts?.delete?.(page.id);
      return next;
     }catch(error){edit.error=String(error?.message||error);throw error;}
    });
   };
   const footer=target=>{
    if(edit.error)notes(target,edit.error,'warning');
    const bar=units.layout.create(target,{variant:'row-wrap'});
    action(bar,'apply',tr('应用时序修改','Apply timing changes'),apply,'primary');
    action(bar,'discard',tr('放弃未应用修改','Discard unapplied changes'),dra,'quiet');
    pendingChip=notes(bar,edit.dirty?tr('修改未应用。','Unapplied changes.'):'');
   };
   const chooseAnchor=target=>dcSelect(target,portName('D')+' · '+tr('采集起点','Read start'),read.anchor,
    options(WAVE_ANCHORS.map(item=>[item,anchorLabel(item)])),anchor,{key:'mixed-read-anchor',ariaLabel:tr('D 采集起点','D read starts')});
   const stagedNote=target=>{
    if(read.anchor!==view.read.anchor)notes(target,tr(
     '已选择新的采集起点。应用前仍保留原方案；如果当前时序无法无损转换，会提示调整，不会替换原方案。',
     'The selected read start is not applied yet. An unsupported conversion leaves the saved timing intact.'),'warning');
   };
   const row=(root,heading=false)=>{
    const className='dkts-bias-step-row'+(heading?' dkts-bias-step-header dkts-time-column-head':'');
    const value=units.layout.create(root,{variant:'content-row',className,widthPolicy});
    value?.setAttribute?.('role','row');
    value?.setAttribute?.('data-dkts-timing-row',heading?'header':'data');
    return ['start','duration','gate','body','acquisition'].map(col=>{
     const cell=layout(value,{minWidth:'0',...(heading?{width:'100%'}:{}),...(col==='start'?{alignSelf:'center'}:{})});
     cell?.setAttribute?.('role',heading?'columnheader':'cell');
     cell?.setAttribute?.('data-dkts-timing-col',col);
     return cell;
    });
   };
   const makeTable=(root)=>{
    const scroll=units.layout.create(root,{variant:'content-row',widthPolicy:tracks([tableWidth])});
    scroll?.setAttribute?.('data-dkts-timing-scroll','mixed');
    const clip=units.layout.create(scroll,{variant:'identity',className:'dkts-bias-step-table'});
    clip?.setAttribute?.('data-dkts-timing-table','mixed');
    clip?.setAttribute?.('role','table');
    clip?.setAttribute?.('aria-label',tr('PMU / SMU 时序表','PMU / SMU timing table'));
    const header=row(clip,true);
    [tr('起点 / 阶段','Start / phase'),tr('时长 (µs)','Duration (µs)'),portName(main,display)+' (V)',
     portName(other,display.arbPartner)+' (V)',tr('采集窗口 (µs)','Acquisition window (µs)')].forEach((title,j)=>{
     header[j]?.setAttribute?.('role','columnheader');notes(header[j],title);
    });
    return clip;
   };
   const scanField=(cell,key,zh,en)=>field(cell,tr(zh,en),scan?.[key],v=>stage('scan',key,v));
   const readField=(cell,key,zh,en)=>field(cell,tr(zh,en),read[key]??'',v=>stage('read',key,v));
   if(ws.editorSection==='sweep'){
    const hasPreview=!view.scan&&Boolean(saved.arb&&blocks(saved.arb).length);
    const work=hasPreview?units.layout.create(host,{variant:'identity',geometry:{display:'grid',
     gridTemplateColumns:'minmax(0,1fr)',minWidth:'0',gap:'8px',alignItems:'start'},
     responsiveGeometry:[{minWidth:1120,geometry:{gridTemplateColumns:'minmax(0,1.25fr) minmax(320px,.75fr)'}}]}):host;
    const tableBody=dcPanel(work,tr('PMU / SMU 时序表','PMU / SMU timing table'),'dkts-timing-panel dkts-time-panel');
    const anchorLine=units.layout.create(tableBody,{variant:'identity',geometry:{display:'flex',flexWrap:'wrap',gap:'8px',alignItems:'end'}});
    const mapping=[route(main,display),route(other,display.arbPartner),route('D')];
    const channels=mapping.slice(0,2).map(value=>/^PMU([1-9])-([12])$/.exec(value));
    if(!channels[0]||!channels[1]||channels[0][1]!==channels[1][1]||channels[0][2]===channels[1][2]||!/^SMU[1-9]$/.test(mapping[2]))
     notes(tableBody,tr('请在上方分配同一 PMU 卡的两路给 G/B，并给 D 分配独立 SMU。','Map G/B to the two channels of one PMU card and D to a separate SMU above.'),'warning');
    stagedNote(tableBody);
    const table=makeTable(tableBody);
    if(scan){
     const lane=row(table);
     notes(lane[0],tr('每点：沿 → 平台 → 恢复','Each point: edge → hold → recover'));
     scanField(lane[0],'steps','扫描点数','Sweep points');
     const duration=layout(lane[1],{display:'flex',flexWrap:'wrap',gap:'4px'});
     scanField(duration,'edgeUs','边沿 (µs)','Edge (µs)');
     scanField(duration,'holdUs','平台 (µs)','Plateau (µs)');
     scanField(duration,'recoveryUs','恢复 (µs)','Recover (µs)');
     for(const [cell,k] of [[lane[2],'gate'],[lane[3],'body']])pair(cell,
      tr('扫描起点','Sweep start'),scan[k+'StartV'],tr('扫描终点','Sweep stop'),scan[k+'StopV'],
      v=>stage('scan',k+'StartV',v),v=>stage('scan',k+'StopV',v));
     notes(lane[4],tr('平台采集窗口','Plateau acquisition window'));
     try{
      const points=model.interleavePlan({...display,interleave:scan});
      const showPlan=point=>[main+' '+point.gateV+' V',other+' '+point.bodyV+' V','D '+point.drainV+' V'].join(' / ');
      notes(tableBody,tr('计划首点','First planned point')+' · '+showPlan(points[0])+
       (points.length>1?'　'+tr('末点','Last point')+' · '+showPlan(points.at(-1)):''));
     }catch{}
    }else{
     const pmu=()=>copy(blocks(edit.timingPatch.arb||saved.arb));
     const partner=()=>copy(blocks(edit.timingPatch.arbPartner?.arb||saved.arbPartner?.arb));
     const mainBlocks=blocks(display.arb),peerBlocks=blocks(display.arbPartner?.arb);
     const cursor=pages.get(page.id)||{block:0,page:0};
     const selected=Math.max(0,Math.min(mainBlocks.length-1,cursor.block));
     const block=mainBlocks[selected],peer=peerBlocks[selected];
     const setBlocks=(a,b)=>{
      patch('arb',{blocks:a});
      nested('arbPartner','arb',{blocks:b});
     };
     const editSegment=(index,key,value,owner='shared')=>{
      const a=pmu(),b=partner(),g=a[selected]?.segments[index],p=b[selected]?.segments[index];
      if(!g||!p)return;
      if(owner!=='partner')g[key]=value;
      if(owner!=='primary')p[key]=value;
      setBlocks(a,b);
     };
     const editBlockLoops=value=>{
      const a=pmu(),b=partner();if(!a[selected]||!b[selected])return;
      a[selected].loops=value;b[selected].loops=value;setBlocks(a,b);
     };
     if(block){
      const group=layout(anchorLine,{display:'flex',flexWrap:'wrap',gap:'6px',alignItems:'end'});
      dcSelect(group,tr('波形组','Waveform group'),String(selected),
       options(mainBlocks.map((row,i)=>[i,tr('第 ','Group ')+(i+1)])),
       v=>{pages.set(page.id,{block:Number(v),page:0});rerender();},{key:'mixed-group'});
      field(group,tr('本组重复次数','Group repeats'),block.loops,editBlockLoops);
      const groupAction=(add)=>{
       const a=pmu(),b=partner();
       if(!a[selected]||!b[selected])return;
       if(add){a.splice(selected+1,0,copy(a[selected]));b.splice(selected+1,0,copy(b[selected]));}
       else{a.splice(selected,1);b.splice(selected,1);}
       setBlocks(a,b);pages.set(page.id,{block:add?selected+1:Math.max(0,selected-1),page:0});rerender();
      };
      if(read.anchor!=='during'){
       action(group,'duplicate-group',tr('复制波形组','Duplicate group'),()=>groupAction(true),'quiet');
       if(mainBlocks.length>1)action(group,'remove-group',tr('移除当前组','Remove selected group'),()=>groupAction(false),'quiet');
      }
     }
     const rows=segmentRows(block,peer),pageIndex=Math.max(0,Math.min(Math.ceil(rows.length/32)-1,cursor.page));
     const changeRow=(index,add)=>{
      const a=pmu(),b=partner();if(!a[selected]||!b[selected])return;
      for(const list of [a,b]){
       const parts=list[selected].segments;
       if(add){
        const end=parts[index].stopV,hold={...parts[index],startV:end,stopV:end,measure:false,measureStartUs:'0',measureStopUs:'0'};
        parts.splice(index+1,0,hold);
       }else{
        parts.splice(index,1);
        if(parts[index]&&parts[index-1])parts[index].startV=parts[index-1].stopV;
       }
      }
      setBlocks(a,b);rerender();
     };
     for(const {index,offset,main:segment,other:companion} of rows.slice(pageIndex*32,(pageIndex+1)*32)){
      const lane=row(table),prefix=tr('第 ','Segment ')+(index+1);
      notes(lane[0],(index+1)+' · '+show(offset)+' µs');
      inlineField(lane[1],prefix+' · '+tr('时长 (µs)','Duration (µs)'),segment.durationUs,v=>editSegment(index,'durationUs',v));
      for(const [cell,part,owner,port] of [[lane[2],segment,'primary',main],[lane[3],companion,'partner',other]]){
       if(!part){notes(cell,tr('此段未对齐','No matching segment'),'warning');continue;}
       const locked=owner==='partner'&&Boolean(display.arbPartner?.voltageFormula);
       pair(cell,port+' '+tr('起点 (V)','Start (V)'),part.startV,port+' '+tr('终点 (V)','End (V)'),part.stopV,
        locked?null:v=>editSegment(index,'startV',v,owner),locked?null:v=>editSegment(index,'stopV',v,owner));
      }
      const acquisition=units.layout.create(lane[4],{variant:'content-row',widthPolicy:tracks([76,49,49,62])});
      const select=layout(acquisition,{minWidth:'0'});
      dcSelect(select,false,segment.measure?'on':'off',options([['off',tr('不采集','Off')],['on',tr('开窗','Window')]]),v=>{
       if(v==='on'&&!segment.measure&&(!finite(segment.measureStopUs)||Number(segment.measureStopUs)<=Number(segment.measureStartUs))){
        editSegment(index,'measureStartUs','0');editSegment(index,'measureStopUs',segment.durationUs);
       }
       editSegment(index,'measure',v==='on');rerender();
      },{key:'mixed-acquire-'+index,ariaLabel:prefix+' '+tr('采集窗','Acquisition window'),size:'content',disabled:!companion});
      inlineField(acquisition,tr('窗起点 (µs)','Window start (µs)'),segment.measure?segment.measureStartUs:'',
       v=>editSegment(index,'measureStartUs',v),!segment.measure||!companion);
      inlineField(acquisition,tr('窗终点 (µs)','Window end (µs)'),segment.measure?segment.measureStopUs:'',
       v=>editSegment(index,'measureStopUs',v),!segment.measure||!companion);
      const buttons=layout(acquisition,{minWidth:'0'});
      buttons?.setAttribute?.('data-dkts-timing-actions','segment');
      if(companion)controls4200.rowActions(buttons,{id:'dkts-mixed-row-'+index,
       addTitle:tr('在后面加入保持段','Add hold after this segment'),removeTitle:tr('移除此段','Remove segment'),
       canAdd:rows.length<2048,canRemove:rows.length>1,onAdd:()=>changeRow(index,true),onRemove:()=>changeRow(index,false)});
     }
     timingTablePager(tableBody,{count:rows.length,page:pageIndex,onPage:value=>{pages.set(page.id,{block:selected,page:value});rerender();}});
    }
    const drain=layout(tableBody,{display:'flex',flexWrap:'wrap',gap:'8px',alignItems:'end'});
    chooseAnchor(drain);
    if(read.anchor==='during'){
     readField(drain,'offsetMs','首次延迟 (ms)','First read delay (ms)');
     readField(drain,'intervalMs','间隔 (ms)','Interval (ms)');
     readField(drain,'pairs','I/V 组数','I/V pairs');
    }else if(read.anchor==='after-point'){
     readField(drain,'offsetMs','稳定等待 (ms)','Settling wait (ms)');
    }else readField(drain,'offsetMs','结束后等待 (ms)','Wait after verified PMU completion (ms)');
    if(scan)pair(drain,tr('D 起始电压 (V)','D start (V)'),scan.drainStartV,tr('D 终止电压 (V)','D stop (V)'),scan.drainStopV,
     v=>stage('scan','drainStartV',v),v=>stage('scan','drainStopV',v));
    else field(drain,tr('D 偏置 (V)','D bias (V)'),display.sequenceDrainBias.voltageV,v=>nested('sequenceDrainBias','voltageV',v));
    if(read.anchor==='during')notes(tableBody,tr('间隔过短时可能漏读或只得到部分数据；以记录的时间戳为准。',
     'Short intervals can miss reads or return partial data; use the recorded timestamps.'));
    footer(tableBody);
    if(hasPreview){
     const preview=units.layout.create(work,{variant:'stack-compact',geometry:{alignSelf:'start'}});
     const panel=(zh,en,target=preview)=>dcPanel(target,tr(zh,en),'dkts-timing-panel');
     // Preview only the committed native PMU timing; do not draw fictitious SMU timestamps.
     renderArbTiming(preview,{...page,template:view.route},copy(saved),noEdit,panel,undefined,{previewOnly:true});
    }
   }else if(ws.editorSection==='target'){
    const acquisitions=dcPanel(host,tr('按端口采集','Acquisition by port'),'dkts-timing-panel');
    for(const [key,config] of [[main,display],[other,display.arbPartner]]){
     if(!config)continue;
     dcSelect(acquisitions,portName(key,config),config.mode,options([['spot',tr('窗口均值','Window mean')],['waveform',tr('窗口波形','Window waveform')]]),
      v=>key===main?patch('mode',v):nested('arbPartner','mode',v),{key:'mixed-acq-'+key});
    }
    field(acquisitions,tr('PMU 采样率 (点/秒)','PMU sample rate (samples/s)'),display.rateHz,v=>patch('rateHz',v));
    action(acquisitions,'auto-rate',tr('计算建议采样率','Calculate suggested rate'),()=>{
     try{
      const port=pulsePort(page,display),peer=pulsePort(page,{...display,...display.arbPartner});
      if(view.scan)throw Error(tr('逐点模式请填写所需的固定 PMU 采样率。','Set the desired fixed PMU sample rate for per-point timing.'));
      const rate=hardware.suggestArbSampleRate(model.resolveTimingVoltages(display),{withRpm:port.pmuVerified&&port.withRpm,partnerWithRpm:peer.pmuVerified&&peer.withRpm});
      patch('rateHz',String(rate));rerender();
     }catch(error){edit.error=String(error?.message||error);rerender();}
    });
    notes(acquisitions,tr('D 只读实际 Id / Vd，按物理端口独立保存；不合并时间轴。','D records actual Id / Vd separately by physical port; clocks are not merged.'));
    footer(acquisitions);
   }else{
    const ports=dcPanel(host,tr('端口与量程','Ports and ranges'),'dkts-timing-panel');
    for(const [key,config,isPeer] of [[main,display,false],[other,display.arbPartner,true]]){
     if(!config)continue;
     const lane=layout(ports,{display:'flex',alignItems:'start',flexWrap:'wrap',gap:'8px'});
     notes(lane,portName(key,config));
     const set=(name,v)=>isPeer?nested('arbPartner',name,v):patch(name,v);
     const pmu=pulsePort(page,{...display,...config});
     if(!isPeer&&key!=='G')dcSelect(lane,tr('主端子','Primary terminal'),key,options([['G','G'],[key,key]]),
      v=>{set('terminal',v);rerender();},{key:'mixed-correct-primary'});
     const physical=/^PMU[1-9]-([12])$/.exec(pmu.resource);
     dcSelect(lane,tr('卡内通道','Card channel'),physical?.[1]||String(config.channel??''),options([['1','CH1'],['2','CH2']]),
      v=>set('channel',v),{key:'mixed-pmu-channel-'+key,disabled:Boolean(physical)});
     dcSelect(lane,controls4200.label('voltageRange'),String(config.rangeV),controls4200.pmuVoltageRangeOptions(),
      v=>set('rangeV',v),{key:'mixed-pmu-v-range-'+key});
     dcSelect(lane,controls4200.label('currentRange'),String(config.currentRangeA),controls4200.pmuCurrentRangeOptions(config,pmu),
      v=>set('currentRangeA',v),{key:'mixed-pmu-i-range-'+key});
     controls4200.pmuLoad(lane,config.loadOhms,v=>set('loadOhms',v),rerender,(target,label)=>field(target,label,config.loadOhms,v=>set('loadOhms',v)),'mixed-input-'+key);
    }
    if(!view.scan){
     textField(ports,tr('B 端电压关系（可选）','B voltage relation (optional)'),display.arbPartner?.voltageFormula,
      v=>nested('arbPartner','voltageFormula',v));
     notes(ports,tr('可用 getx() 表示 G 电压；留空则独立设置 B。','Use getx() for the G voltage, or leave blank for independent B levels.'));
    }
    const drain=dcPanel(host,tr('D · SMU 读数与保护','D · SMU readout and protection'),'dkts-timing-panel');
    field(drain,tr('限流 (A)','Current limit (A)'),display.sequenceDrainBias.complianceA,v=>nested('sequenceDrainBias','complianceA',v));
    const value=String(display.sequenceDrainBias.currentRangeA??'auto');
    const ranges=rangeChoices(measurementRuntime.drainFixedCurrentRanges(route('D'),scan?.drainStartV??display.sequenceDrainBias.voltageV,
      display.sequenceDrainBias.complianceA),value);
    dcSelect(drain,tr('SMU 电流量程','SMU current range'),value,
     read.anchor==='during'?ranges.choices.filter(choice=>choice.value!=='auto'):ranges.choices,
     v=>nested('sequenceDrainBias','currentRangeA',v),{key:'mixed-drain-range',help:ranges.help});
    notes(drain,tr('波形期间读取需要固定 D 档。可先设量程与波形，再选择起点并一次应用。','Reads during the waveform require a fixed D range. Set the range and waveform, then apply the read start together.'));
    if(read.anchor==='during'){
     readField(drain,'plc','积分时间 (PLC)','Integration time (PLC)');
     readField(drain,'graceMs','允许启动迟到 (ms)','Allowed start lateness (ms)');
     notes(drain,tr('启动容差不是硬件同步精度。D 须为直连 SMU；G、B 须使用同一 PMU 卡的两路。','Start tolerance is not synchronization accuracy. D must use a direct SMU, and G/B must use two channels of one PMU card.'));
     if(view.read.anchor==='during')dcSelect(drain,tr('接线与独占仪器','Wiring and exclusive control'),measurementRuntime.corunTopologyConfirmed(page)?'yes':'no',
      options([['no',tr('未确认','Not confirmed')],['yes',tr('已确认','Confirmed')]]),v=>{
       if(v==='yes')measurementRuntime.confirmCorunTopology(page);else measurementRuntime.clearCorunTopology();rerender();
      },{key:'mixed-wiring'});
    }
    if(!view.scan){
     const edges=dcPanel(host,tr('边沿设置','Edge settings'),'dkts-timing-panel');
     const context=()=>{const a=pulsePort(page,display),b=pulsePort(page,{...display,...display.arbPartner});return {withRpm:a.pmuVerified&&a.withRpm,partnerWithRpm:b.pmuVerified&&b.withRpm};};
     textField(edges,tr('自动边沿比例 (%)','Automatic edge (%)'),display.arbEdgeRequest==='auto'?'':display.arbEdgeRequest??display.arbEdgePercent,value=>{edit.edgeRequest=value;stage('timingPatch','arbEdgeRequest',value||'auto');});
     action(edges,'fit-edges',tr('重新计算 PMU 边沿','Recalculate PMU edges'),()=>{
      try{
       const config=model.resolveTimingVoltages(display),requested=edit.edgeRequest??display.arbEdgeRequest;
       const fit=model.fitArbPulses(config,requested&&requested!=='auto'?requested:undefined,context());
       if(!fit.companion)throw new Error(tr('两路 PMU 波形需要对齐。','Align both PMU waveforms.'));
       if(display.arbPartner?.voltageFormula){
        const stored=blocks(display.arbPartner.arb);
        fit.companion.blocks.forEach((block,b)=>block.segments.forEach((segment,i)=>{
         segment.startV=stored[b].segments[i].startV;segment.stopV=stored[b].segments[i].stopV;
        }));
       }
       patch('arb',fit.arb);nested('arbPartner','arb',fit.companion);
       patch('arbEdgeRequest',requested||'auto');patch('arbEdgePercent',fit.percent);patch('arbEdgeMode','auto');rerender();
      }catch(error){edit.error=String(error?.message||error);rerender();}
     });
    }
    stagedNote(drain);footer(drain);
   }
   return true;
  }
 }
 window.DKDSPluginModules.define(ID,'mixedTimelinePanel',Object.freeze({attach,segmentRows}),{replace:true});
})();

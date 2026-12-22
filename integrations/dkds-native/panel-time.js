(()=>{
 'use strict';
 // Time scan parameters and preview.
 // Part of the 4200A workbench: see panel-context.js for "late", "app" and "ws".
 function attach({ctx,app,late,ws}){
  const {tr,t,scalarField,fsproField,isSmu,createPlanPlot,emptyPlanPlot,
   timeHelp,reciprocal,renderSamplingField,renderArbTiming,dcLayout,dcPanel,updateEditorPlan,
   dcInput,dcSelect,redrawDc,mountParameterIssue,timingTableHeader,timingTablePager}=late;
  const {model,units,timeDrafts,logicalNames}=app;
  Object.assign(app,{timeDraft,smuIntegrationPresets,terminalColor,renderTimeMode,renderTime});
  function timeDraft(p){
   const prior=timeDrafts.get(p.id),legacy=model.isLegacyNativeTime(p.timing);
   const listPulse=p.template==='smu-list-pulse';
   if(prior&&!legacy&&!model.isLegacyNativeTime(prior.settings)&&Boolean(prior.listPulse)===listPulse)return prior;
   const snapshot=JSON.stringify(p.timing);
   if(!prior||!legacy||prior.legacyBase!==snapshot)
    timeDrafts.set(p.id,{settings:JSON.parse(snapshot),listPulse,...(legacy?{legacyBase:snapshot,legacyRanges:{}}:{})});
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
  const timeOutputs=events=>[...new Set((Array.isArray(events)?events:[]).filter(event=>event&&typeof event.terminal==='string').map(event=>(event.quantity==='Voltage'?'V':'I')+event.terminal.toLowerCase()))].join(', ');
  const timePageOutputs=timing=>{
   if(timing.mode!==model.TIME_PMU_MODE)return timeOutputs(timing.events);
   if(!timing.pmu.biasSteps.segments.some(row=>row.measure))return '';
   const keep=model.pulseOutputQuantities(timing.pmu);
   // R-20261210-025: both PMU terminals are read.
   const terminals=[timing.pmu.terminal,timing.pmu.biasPartner?.terminal].filter(Boolean).map(terminal=>terminal.toLowerCase());
   return [...terminals.flatMap(terminal=>[...(keep.I?['I'+terminal]:[]),...(keep.V?['V'+terminal]:[])]),...(keep.N?['Index']:[])].join(', ');
  };
  function renderTimeMode(host,settings,label=tr('方式','Mode')){
   if(ws.editorPlan?.draft.listPulse){
    dcSelect(host,label,settings.listEngine,[
     {value:'native-list',label:tr('原生列表（主从步进）','Native list (master/follower steps)')},
     {value:'timed',label:tr('定时顺序（非同步）','Timed sequence (not synchronous)')}
    ],value=>{
     if(!['native-list','timed'].includes(value)||value===settings.listEngine)return;
     // Only the engine changes. Preserve levels, timed durations and native
     // settling separately; a stale/invalid setting must remain visible.
     settings.listEngine=value;
     const valid=updateEditorPlan('listEngine');
     if(valid===false)ctx.status.set(tr('模式已在草稿中切换；请修正方案校验的问题后再保存或运行。','Engine changed in the draft. Fix the plan issues before saving or running.'));
     redrawDc();
    },{key:'smu-list-pulse-type',path:'listEngine',size:'content',help:tr(
     '原生列表按公共等待步进。定时时序逐路更新与读出，不会自动切换。','The native list uses common settling. Timed scheduling updates and reads sequentially. No automatic switching.')});
    return;
   }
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
  // R-20261216-009: these controls use the existing draft map, table, plot,
  // selection and undo stack. The clock changes only after an explicit Apply.
  function legacyTimeActions(surface,page,draft){
   const {settings}=draft,form=ws.editorPlan;
   const bar=units.layout.create(surface,{variant:'row-wrap',className:'dkts-plan-summary'});
   const current=()=>ws.editorPlan===form&&timeDrafts.get(page.id)===draft&&app.state().activeId===page.id;
   const close=()=>{timeDrafts.delete(page.id);late.render();};
   const apply=()=>{
    if(!current()||!draft.legacyPending)return;
    try{
     const source=app.state(),saved=source.pages.find(item=>item.id===page.id);
     if(draft.legacyBase!==JSON.stringify(saved.timing))throw Error(tr('原时序已改变，请取消草稿后重试。','The saved schedule changed. Cancel and try again.'));
     if(app.measurementRuntime.status().run.running||ws.runConfirmationPending||ws.executionDialogOpen)
      throw Error(tr('请先结束测量或关闭执行窗口。','Finish the run or close the run dialog first.'));
     const number=app.numericDraftIssue?.(saved);
     if(number)throw Error(number.message);
     const next=model.applyLegacyTime(source,page.id,settings,draft.legacyRanges);
     const changed=next.pages.find(item=>item.id===page.id);
     app.checkedPlan(changed,changed.timing);
     app.measurementRuntimeModule.pageToSweepProgram(changed,model,next.smuIntegration);
     for(const [key,value] of Object.entries(draft.legacyRanges)){
      if(value==='auto')continue;
      const terminal=changed.terminals.find(t=>t.logical===key);
      const ranges=app.currentRanges({...terminal,sourceMode:'voltage'},settings.segments.map(row=>Number(row.bias[key])));
      if(!ranges?.includes(Number(value)))throw Error(tr('请重新核验当前端子的最低电流档。','Check the minimum current range again.'));
     }
     app.saveProject(next,{separate:true});close();
     ctx.status.set(tr('旧时序已应用，保留原生时钟和超限停止。','Legacy timing applied with native clock and stop on compliance.'));
    }catch(error){ctx.status.set(app.planMessage(error));}
   };
   units.action.create(bar,{id:'legacy-time-apply',label:tr('应用旧时序','Apply timing'),variant:'primary',direct:true,onInvoke:apply});
   units.action.create(bar,{id:'legacy-time-cancel',label:tr('取消修改','Cancel edits'),variant:'secondary',direct:true,
    onInvoke:()=>{if(current()){close();ctx.status.set(tr('已取消修改，保留原时序。','Edits cancelled. The saved timing is unchanged.'));}}});
   const switched=page.timing.mode!==settings.mode;
   units.note.create(bar,{variant:switched?'warning':'meta',text:switched?
    tr('切换后将使用另一种等待方式。请核对扫描和目标，再应用。','The waiting method changes. Check Sweep and Target before applying.'):
    tr('保留原生时钟，超限停止。应用后再保存工程。','Native clock · stop on compliance. Apply before saving the project.')});
   if(ws.editorSection==='sweep')units.note.create(bar,{variant:'meta',text:settings.mode==='native-fixed'?
    tr('在「目标」中独立设置各信号。等待为 0 仍需积分和读出。','Set each signal on Target. Even with zero wait, integration and readout take time.'):
    tr('每段按点数采集。等待为 0 不省略积分和读出。','Each segment uses a reading count. Zero wait does not skip integration or readout.')});
  }
  function legacyRange(parent,term,draft,updates){
   const key=term.logical,original=term.rangeMode==='auto'?'auto':term.rangeValue;
   const saved=draft.legacyRanges[key]??original;
   const options=()=>{
    const levels=draft.settings.segments.map(segment=>segment.bias[key]);
    const values=levels.every(value=>String(value).trim()&&Number.isFinite(Number(value)))?levels.map(Number):[];
    return app.rangeChoices(app.currentRanges({...term,sourceMode:'voltage'},values),saved);
   };
   const view=options();
   const field=dcSelect(parent,key+' · '+tr('最低电流档 (A)','Min. current range (A)'),saved,view.choices,value=>{
    if(value===original)delete draft.legacyRanges[key];else draft.legacyRanges[key]=value;
    redrawDc();
   },{key:'time-current-range',help:view.help});
   updates.push(()=>field.setOptions?.(options().choices,{value:saved}));
  }
  function renderListPulse(host,page,draft){
   const settings=draft.settings,native=settings.listEngine!=='timed';
   const surface=dcLayout(host,'dkts-dc-editor dkts-time-editor');
   surface?.setAttribute?.('data-dkts-time-editor',ws.editorSection);
   const connection=app.measurementRuntime?.status?.({summary:true})?.connection;
   const slots=connection?.phase==='connected'&&!connection.inventoryError&&connection.inventory?.slots;
   const detected=Array.isArray(slots)?new Set(slots.filter(slot=>slot.family==='SMU').map(slot=>'SMU'+slot.channel)):null;
   const network=page.terminals.filter(term=>isSmu(term)&&/^SMU[1-8]$/.test(term.resource)&&(!detected||detected.has(term.resource))&&
    page.terminals.filter(other=>other.resource===term.resource).length===1);
   const available=network.map(term=>term.logical),label=term=>term.logical+' · '+t(logicalNames[term.logical])+' / '+term.resource;
   let selected;
   try{selected=model.smuListPulseSelection(settings);}catch{selected={master:settings.listMaster,followers:settings.listFollowers||[]};}
   const {master,followers}=selected,keys=[master,...followers],visible=keys.map(key=>network.find(term=>term.logical===key)).filter(Boolean);
   const mapped=visible.length===keys.length&&available.length>=2;
   const update=(patch,path,redraw=true)=>{
    if(ws.editorPlan?.draft!==draft)return;
    Object.assign(settings,patch);
    updateEditorPlan(path);
    if(redraw)redrawDc();
   };
   const write=(parent,row,key,title,path,changed,inline=false)=>{
    const field=scalarField(parent,inline?false:title,row[key],value=>{
     if(ws.editorPlan?.draft!==draft)return;
     row[key]=value;updateEditorPlan(path);changed?.();
    },false,{'data-dkts-parameter-path':path,...(inline?{'aria-label':title,title}:{})},false,true);
    return inline?(app.fieldInlineSize?.(field,'fill')||field):field;
   };
   const layout=(parent,geometry={})=>units.layout.create(parent,{variant:'identity',geometry});
   const note=(parent,text,variant='meta')=>units.note.create(parent,{variant,text});
   const track=(parent,items,overflow='scroll',geometry={})=>units.layout.create(parent,{variant:'content-row',geometry,
    widthPolicy:{items,overflow,gap:6,rowGap:5}});
   const cell=parent=>layout(parent,{minWidth:'0'});
   const warning=native?
    tr('仪器主从同一步进；真实边沿偏差未标定。','Master and followers share an instrument list step; physical edge skew is uncalibrated.'):
    tr('定时模式：各端依次更新、依次读出；不是硬件同步。','Timed engine: terminals update and read sequentially; not hardware synchronized.');
   const editMembers=(nextMaster,nextFollowers)=>{
    const nextKeys=[nextMaster,...nextFollowers];
    if(nextFollowers.length<1||nextFollowers.length>2||new Set(nextKeys).size!==nextKeys.length||
     nextKeys.some(key=>!available.includes(key)))return;
    // Preserve retained channels. A removed or newly selected terminal must
    // not carry a hidden nonzero level from an earlier configuration.
    const touched=[...new Set([...keys,...nextKeys])].filter(key=>keys.includes(key)!==nextKeys.includes(key));
    const segments=settings.segments.map(row=>{
     const bias={...row.bias},currentBias={...row.currentBias};
     for(const key of touched){bias[key]='0';currentBias[key]='0';}
     return {...row,bias,currentBias};
    });
    const events=settings.events.filter(event=>nextKeys.includes(event.terminal));
    if(!events.length)events.push({terminal:nextMaster,quantity:'Current',startS:'0',intervalS:'0',averageS:'0',points:'1'});
    const biasRelations=Object.fromEntries(Object.entries(settings.biasRelations||{})
     .filter(([target,link])=>nextFollowers.includes(target)&&link?.source===nextMaster));
    update({listMaster:nextMaster,listFollowers:nextFollowers,segments,events,biasRelations},'listMaster');
   };
   if(ws.editorSection==='sweep'){
    const pane=dcPanel(surface,tr('通道与时序','Channels and timing'),'dkts-time-panel');
    const limits=visible.some(term=>settings.sourceModes[term.logical]==='current');
    const portTracks=[{min:46,preferred:57,fixed:true},{min:100,preferred:190,max:240,grow:2},
     {min:74,preferred:105,max:135,grow:1},...(limits?[{min:87,preferred:100,max:118,grow:1}]:[])];
    const minPortInline=portTracks.reduce((n,item)=>n+item.min,0)+6*(portTracks.length-1);
    const setup=track(pane,[{min:minPortInline,preferred:limits?500:420,max:limits?580:500,grow:2},
     {min:170,preferred:215,max:260,grow:1}],'reflow',{alignItems:'start'});
    const portScroll=track(setup,[{min:minPortInline,grow:1}]);
    const ports=layout(portScroll,{display:'grid',rowGap:'4px',minWidth:'0'});
    const portHead=track(ports,portTracks);
    for(const title of [tr('通道','Role'),tr('端口','Port'),tr('输出','Source'),...(limits?[tr('电压保护 (V)','Voltage limit (V)')]:[])])
     note(cell(portHead),title);
    const portRow=(logical,role)=>{
     const row=track(ports,portTracks);
     note(cell(row),role);
     const choose=cell(row),source=cell(row),limit=limits?cell(row):null;
     const term=network.find(entry=>entry.logical===logical);
     if(term){
      dcSelect(source,false,settings.sourceModes[logical],[
       {value:'voltage',label:tr('电压源','Voltage')},{value:'current',label:tr('电流源','Current')}
      ],value=>update({sourceModes:{...settings.sourceModes,[logical]:value}},'sourceModes.'+logical),
      {key:'smu-list-source-'+logical,path:'sourceModes.'+logical,ariaLabel:role+' · '+tr('输出模式','Source mode')});
      if(limit&&settings.sourceModes[logical]==='current')
       write(limit,settings.voltageLimitsV,logical,role+' · '+tr('电压保护 (V)','Voltage limit (V)'),
        'voltageLimitsV.'+logical,undefined,true);
     }else note(source,'—');
     return choose;
    };
    const masterRole=tr('主通道','Master');
    dcSelect(portRow(master,masterRole),false,available.includes(master)?master:'',[
     ...(!available.includes(master)?[{value:'',label:tr('请选择','Select')}]:[]),
     ...network.map(term=>({value:term.logical,label:label(term)}))
    ],value=>{
     if(!value||value===master)return;
     let rest=followers.map(key=>key===value?master:key).filter(key=>key!==value&&available.includes(key));
     // Keep the requested master when repairing an incomplete mapping.
     if(!rest.length){
      if(available.includes(master)&&master!==value)rest=[master];
      else {update({listMaster:value},'listMaster');return;}
     }
     editMembers(value,rest);
    },{key:'smu-list-master',path:'listMaster',ariaLabel:tr('主 SMU','Master SMU'),disabled:!network.length});
    for(let i=0;i<2;i++){
     const current=followers[i],other=followers[1-i];
     const choices=network.filter(term=>term.logical!==master&&(term.logical!==other||i===0&&!available.includes(current)));
     const none={value:'',label:i===0?tr('请选择','Select') :tr('不使用','Not used')};
     const role=tr('从通道 ','Follower ')+(i+1);
     dcSelect(portRow(current,role),false,choices.some(term=>term.logical===current)?current:'',
      [none,...choices.map(term=>({value:term.logical,label:label(term)}))],value=>{
       if(i===0&&!value)return;
       const rest=[...followers];rest[i]=value;
       editMembers(master,[...new Set(rest.filter(key=>available.includes(key)))]);
      },{key:'smu-list-follower-'+i,path:'listFollowers.'+i,ariaLabel:role+' · '+tr('端口','Port'),disabled:!choices.length});
    }
    const timing=track(setup,[{min:100,preferred:134,grow:1},{min:65,preferred:80,grow:1}],'reflow');
    if(native){
     const wait=write(cell(timing),settings,'listDelayMs',tr('每步等待 (ms)','Step wait (ms)'),'listDelayMs');
     timeHelp(wait.label,tr('不是脉宽','Not pulse width'),tr('每个列表步使用同一等待；实际时间还受稳定和读出影响。','Every list step uses the same settling delay. Settling and readout also affect the actual timing.'));
    }else write(cell(timing),settings,'sampleStepS',tr('采样间隔 (s)','Sample interval (s)'),'sampleStepS');
    write(cell(timing),settings,'cycles',tr('循环次数','Cycles'),'cycles');
    if(!mapped)note(pane,tr('请在工程端口栏为所选通道分配不同的 SMU。','Map the selected master and followers to distinct SMUs in the project port toolbar.'),'warning');
    note(pane,warning);
    const panels=dcLayout(surface,'dkts-time-workspace');
    const tableTitle=tr('脉冲 / 返回列表','Pulse / return list');
    const inputs=dcPanel(panels,tableTitle,'dkts-time-panel');
    const pairs=settings.segments.length/2;
    const pageIndex=Math.max(0,Math.min(Math.ceil(pairs/16)-1,draft.timeSegmentPage||0));
    const clone=row=>({...row,bias:{...row.bias},currentBias:{...row.currentBias}});
    const unit=key=>settings.sourceModes[key]==='current'?'A':'V';
    const shownUnits=[...new Set(visible.map(term=>unit(term.logical)))];
    const plotUnit=shownUnits.includes(draft.previewUnit)?draft.previewUnit:shownUnits[0]||'V';
    const keys=['phase',...(native?[]:['duration']),...visible.map(term=>term.logical),'actions'];
    const widths=keys.map((key,i)=>key==='phase'?{min:60,preferred:72,fixed:true}:
     key==='actions'?{min:70,preferred:70,fixed:true}:{min:68,grow:1,preferred:i===1?96:88});
    const scroll=track(inputs,[{min:widths.reduce((n,item)=>n+item.min,0)+6*(widths.length-1),grow:1}]);
    scroll?.setAttribute?.('data-dkts-timing-scroll','smu-list');
    const table=layout(scroll,{display:'grid',rowGap:'4px',minWidth:'0'});
    table?.setAttribute?.('data-dkts-timing-table','smu-list');
    table?.setAttribute?.('role','table');
    table?.setAttribute?.('aria-label',tableTitle);
    const timingRow=(header=false,index=null)=>{
     const row=track(table,widths);
     row?.setAttribute?.('data-dkts-timing-row',header?'header':'data');
     row?.setAttribute?.('role','row');
     if(index!==null)row?.setAttribute?.('data-dkts-time-segment',String(index+1));
     return Object.fromEntries(keys.map(key=>{
      const host=cell(row);
      host?.setAttribute?.('data-dkts-timing-col',key);
      host?.setAttribute?.('role',header?'columnheader':'cell');
      return [key,host];
     }));
    };
    const head=timingRow(true);
    const duration=tr('时长 (s)','Duration (s)');
    note(head.phase,tr('相位','Phase'));
    if(!native)note(head.duration,duration);
    for(const term of visible)note(head[term.logical],term.logical+' ('+unit(term.logical)+')');
    note(head.actions,tr('操作','Actions'));
    for(let pair=pageIndex*16;pair<Math.min((pageIndex+1)*16,pairs);pair++){
     for(let phase=0;phase<2;phase++){
      const index=pair*2+phase,segment=settings.segments[index],lane=timingRow(false,index);
      const phaseLabel=(pair+1)+' · '+(phase?tr('返回','Return'):tr('脉冲','Pulse'));
      note(lane.phase,phaseLabel);
      if(!native)write(lane.duration,segment,'durationS',phaseLabel+' · '+duration,'segments.'+index+'.durationS',undefined,true);
      for(const term of visible){
       const key=term.logical,bank=unit(key)==='A'?'currentBias':'bias';
       write(lane[key],segment[bank],key,phaseLabel+' · '+key+' ('+unit(key)+')','segments.'+index+'.'+bank+'.'+key,
        ()=>plot?.requestRender?.('list-pulse'),true);
      }
      if(phase)app.controls4200.rowActions(lane.actions,{id:'smu-list-pair-'+pair,
       removeTitle:tr('删除整组脉冲和返回','Remove pulse and return pair'),addTitle:tr('复制整组脉冲和返回','Duplicate pulse and return pair'),
       canRemove:pairs>1,canAdd:pairs<32,
       onRemove:pairs>1?()=>update({segments:settings.segments.filter((_,i)=>i!==index&&i!==index-1)},'segments'):undefined,
       onAdd:pairs<32?()=>{
        const before=settings.segments.slice(0,index+1);
        draft.timeSegmentPage=Math.floor((pair+1)/16);
        update({segments:[...before,clone(settings.segments[index-1]),clone(segment),...settings.segments.slice(index+1)]},'segments');
       }:undefined});
     }
    }
    timingTablePager(inputs,{count:settings.segments.length,page:pageIndex,onPage:value=>{draft.timeSegmentPage=value;redrawDc();}});
    const plan=()=>{
     const terms=visible.filter(term=>unit(term.logical)===plotUnit);
     const grid={starts:settings.segments.map((_,i)=>i+1),durationS:settings.segments.length+1,pointsAxis:true,readings:[]};
     return smuTimePlotData({...settings,events:[]},terms,grid);
    };
    const plot=createPlanPlot(panels,page,tr('设定值预览','Setpoint preview'),
     tr('列表步号','List step index'),plotUnit==='A'?tr('设定电流 (A)','Setpoint current (A)'):tr('设定电压 (V)','Setpoint voltage (V)'),plan,()=>[
      ...shownUnits.map(value=>({id:'smu-list-preview-'+value,label:(plotUnit===value?'✓ ':'')+value,
       onInvoke:()=>{draft.previewUnit=value;redrawDc();}}))
     ]);
   }else if(ws.editorSection==='target'){
    const signals=dcPanel(surface,tr('采集信号','Measured signals'),'dkts-time-panel');
    if(native)units.note.create(signals,{variant:'meta',text:tr('仅在所选列表端子读出；读出顺序不代表硬件同时采样。','Readout is limited to the selected list terminals; read order does not imply simultaneous sampling.')});
    const candidates=visible.flatMap(term=>['Current','Voltage'].map(quantity=>({terminal:term.logical,quantity})));
    const unique=(index,terminal,quantity)=>!settings.events.some((event,i)=>i!==index&&event.terminal===terminal&&event.quantity===quantity);
    settings.events.forEach((event,index)=>{
     const row=dcLayout(signals,'dkts-time-event dkts-time-signal');
     const put=patch=>update({events:settings.events.map((prev,i)=>i===index?{...prev,...patch}:prev)},'events.'+index);
     dcSelect(row,tr('端子','Terminal'),event.terminal,visible.filter(term=>unique(index,term.logical,event.quantity)).map(term=>({value:term.logical,label:label(term)})),
      terminal=>{if(visible.some(term=>term.logical===terminal)&&unique(index,terminal,event.quantity))put({terminal});},
      {key:'smu-list-event-terminal-'+index,path:'events.'+index+'.terminal'});
     dcSelect(row,tr('测量量','Quantity'),event.quantity,['Current','Voltage'].filter(value=>unique(index,event.terminal,value)).map(value=>({
      value,label:value==='Current'?tr('电流','Current'):tr('电压','Voltage')
     })),quantity=>{if(['Current','Voltage'].includes(quantity)&&unique(index,event.terminal,quantity))put({quantity});},
     {key:'smu-list-event-quantity-'+index,path:'events.'+index+'.quantity'});
     const unused=candidates.find(item=>unique(-1,item.terminal,item.quantity));
     app.controls4200.rowActions(row,{id:'smu-list-event-'+index,removeTitle:tr('删除采集信号','Remove measured signal'),
      addTitle:tr('新增采集信号','Add measured signal'),canAdd:Boolean(unused),canRemove:settings.events.length>1,
      onRemove:settings.events.length>1?()=>update({events:settings.events.filter((_,i)=>i!==index)},'events'):undefined,
      onAdd:unused?()=>update({events:[...settings.events,{...event,...unused}]},'events'):undefined});
    });
   }else{
    const strategy=dcPanel(surface,tr('测量策略','Measurement strategy'),'dkts-time-panel');
    dcSelect(strategy,tr('SMU 积分档','SMU integration preset'),settings.integrationPreset,[
     {value:'instrument',label:tr('跟随顶栏积分档','Use toolbar integration')},...smuIntegrationPresets()
    ],value=>update({integrationS:'',integrationPreset:value},'integrationPreset'),
    {key:'smu-list-integration',path:'integrationPreset'});
   }
  }
  function renderTime(host,p){
   const draft=ws.editorPlan.draft,settings=draft.settings,timed=settings.mode===model.SMU_TIMED_MODE;
   if(p.template==='smu-list-pulse'){renderListPulse(host,p,draft);return;}
   const legacy=model.isLegacyNativeTime(settings),fixed=settings.mode==='native-fixed',list=settings.mode==='native-list';
   const rangeUpdates=[];
   const surface=dcLayout(host,'dkts-dc-editor dkts-time-editor');
   surface?.setAttribute?.('data-dkts-time-editor',ws.editorSection);
   if(legacy){
    if(!model.legacyTimeShape(settings)){
     units.note.create(surface,{variant:'warning',text:tr('旧原生时序缺少必要字段。保留原记录，不以默认值覆盖。','Required fields are missing. The original schedule is preserved, not filled in.')});
     return;
    }
    surface.setAttribute('data-dkts-native-clock',settings.mode);
    legacyTimeActions(surface,p,draft);
   }
   if(settings.mode===model.TIME_PMU_MODE){
    const panel=(zh,en,target=surface,onHeader)=>dcLayout(dcPanel(target,tr(zh,en),'dkts-timing-panel',{onHeader}),'dkts-timing-fields');
    settings.pmu.rangeV='auto';
    renderArbTiming(surface,p,settings.pmu,(key,value)=>{
     settings.pmu[key]=value;
     updateEditorPlan('pmu.'+key);
    },panel,settings);
    return;
   }
   const smus=p.terminals.filter(term=>isSmu(term)&&(!legacy||term.logical!=='B'));
   const terminalKeys=smus.map(term=>term.logical);
   const detailed=Boolean(draft.timeSegmentDetails);
   const pageIndex=Math.max(0,Math.min(Math.ceil(settings.segments.length/32)-1,draft.timeSegmentPage||0));
   const displayCells=[];
   surface?.style?.setProperty?.('--dkts-time-segment-fields',String(2+smus.length+(detailed&&!legacy?1:0)));
   const wideColumns=(2+smus.length+(detailed&&!legacy?1:0))>4;
   if(wideColumns)surface?.setAttribute?.('data-dkts-time-wide','');else surface?.removeAttribute?.('data-dkts-time-wide');
   let plot=null,plotData=emptyPlanPlot(),displayTerminals=[],status=null,segmentCount=null,samplePoints=null;
   const timeValue=value=>Number.isFinite(value)?String(Number(value.toPrecision(12))):'—';
   function refreshPlan(){
    let plan=null,grid=null;
    let output=null,context;
    try{
     if(legacy&&model.legacyPlanIssue({...p,timing:settings}))throw Error('legacy');
     output=model.resolveTimeBias(settings,terminalKeys);
     context=timed?model.smuTimedContext({...p,timing:settings},resource=>app.measurementRuntime?.smuPreamp?.(resource)??null):undefined;
     grid=model.timeGrid(output,context);
     plan=model.timedSummary('time',output,context);
    }catch{}
    for(const {cell,index,bank,key} of displayCells){
     const row=grid?.smuTimed?.segments[index];
     cell.value=key?output?.segments[index]?.[bank]?.[key]??'—':timed?String(row?.readings??'—'):
      grid?timeValue(Number(settings.segments[index].durationS)/Number(settings.switchStepS)):'—';
    }
    if(legacy){
     refreshLegacyStarts?.(grid);
     for(const update of rangeUpdates)update();
    }
    const mapped=settings.events.every(event=>smus.some(term=>term.logical===event.terminal));
    if(segmentCount)segmentCount.value=String(grid?.segmentCount??'—');
    if(samplePoints)samplePoints.value=String(grid?.samplePoints??'—');
    if(status){
     const timing=plan?.smuTimed;
     status.textContent=plan&&mapped?tr('单循环 ','Per cycle ')+timeValue(plan.durationS)+' s · '+(timing?timing.plc+' PLC · '+(timing.delayFactor<1?tr('快速稳定 · ','Short settling · '):''):'')+plan.cycles+
      tr(' 循环 · ',' cycles · ')+plan.points+tr(' 次计划读数',' planned event readings'):'';
     if(legacy&&plan&&mapped){
      const native=model.legacyTimePlan(settings);
      const schedule=fixed?tr('首读等待 ','First wait ')+native.startS+' s · '+tr('公共等待 ','Common wait ')+native.intervalS+' s':
       tr('每点稳定等待 ','Settling wait ')+native.settlingDelayS+' s';
      status.textContent=schedule+tr(' · 每循环 ',' · Per cycle ')+native.pointsPerCycle+tr(' 点 · 合计 ',' reads · Total ')+native.points+tr(' 点',' reads');
     }
     status.setAttribute('data-dkts-time-valid',String(Boolean(plan&&mapped)));
     status.hidden=!(plan&&mapped);
    }
    let previewGrid=null;
    try{previewGrid=output?model.timePreviewGrid(output,draft.previewAxis,context):null;}catch{}
    plotData=smuTimePlotData(output||settings,displayTerminals,plan?previewGrid:null);
    plot?.requestRender?.('timing-plan');
   }
   let refreshLegacyStarts=null;
   const plannedText=(parent,row,key,zh,en,path=key,changed)=>{
    const write=value=>{
     row[key]=value;
     changed?.();
     updateEditorPlan(path);
     refreshPlan();
    };
    return scalarField(parent,tr(zh,en),row[key],write,false,{'data-dkts-timing-field':key,'data-dkts-parameter-path':path},false,true,legacy?write:undefined);
   };
   const action=(parent,id,label,title,enabled,onInvoke)=>units.action.create(parent,{id,label,title,variant:'quiet',enabled,onInvoke});
   if(ws.editorSection==='sweep'){
    const input=dcLayout(surface,'dkts-time-setup');
    const oneCycle=dcPanel(input,tr('输入设置','Input settings'),'dkts-time-panel dkts-time-settings');
    const controls=dcLayout(oneCycle,'dkts-time-grid-fields');
    if(fixed){
     const event=settings.events[0];
     plannedText(controls,event,'startS','首读等待 (s)','First wait (s)','events.0.startS');
     plannedText(controls,event,'intervalS','读后等待 (s)','Read wait (s)','events.0.intervalS');
     plannedText(controls,event,'points','首路点数','First signal points','events.0.points');
    }else if(list){
     plannedText(controls,settings,'listDelayS','每点稳定等待 (s)','Settling wait per point (s)');
    }else if(timed){
     renderSamplingField(controls,draft,[
      [tr('采样间隔 (s)','Sampling interval (s)'),'sampleStepS'],
      [tr('采样率 (采样点/秒)','Sample rate (samples/s)'),'sampleStepS']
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
      [tr('计划采样间隔 (s)','Planned interval (s)'),'sampleStepS'],
      [tr('计划采样率 (采样点/秒)','Planned rate (samples/s)'),'sampleStepS']
     ],showRate=>showRate?reciprocal(settings.sampleStepS,1):settings.sampleStepS,(showRate,value)=>{
      settings.sampleStepS=showRate?reciprocal(value,1):value;
      updateEditorPlan('sampleStepS');
      refreshPlan();
     },{scientificRate:true});
    }
    samplePoints=dcInput(controls,tr('单周期总采样点','Total Time Points'),'—',null,{readOnly:true,key:'time-points'}).control;
    const unitFor=key=>settings.sourceModes[key]==='current'?'A':'V';
    const relations=dcLayout(oneCycle,'dkts-time-relations');
    const links=settings.biasRelations||{};
    for(const {logical:key} of smus){
     const row=dcLayout(relations,'dkts-time-terminal');
     // R-20261213-007: 「D · 输出模式」 pairs with 「D · 偏置关系」 and leaves room for one row on a tablet.
     dcSelect(row,key+' · '+tr('输出模式','Source mode'),settings.sourceModes[key],[
      {value:'voltage',label:tr('电压源','Voltage source')},{value:'current',label:tr('电流源','Current source')}
     ],value=>{
      if(value===settings.sourceModes[key])return;
      settings.sourceModes[key]=value;
      if(legacy)delete draft.legacyRanges[key];
      if(!legacy)for(const [target,link] of Object.entries(links))if(target===key||link.source===key)link.formula='';
      redrawDc();
     },{key:'time-source-'+key,path:'sourceModes.'+key});
     if(legacy){
      if(settings.sourceModes[key]==='voltage')legacyRange(row,smus.find(term=>term.logical===key),draft,rangeUpdates);
      continue;
     }
     const link=links[key],usedAsSource=Object.values(links).some(item=>item.source===key);
     const sources=usedAsSource?[]:terminalKeys.filter(source=>source!==key&&!links[source]);
     const label=key+' · '+tr('偏置关系','Bias relation')+' ('+unitFor(key)+')';
     const put=value=>{
      const next={...links};
      if(value)next[key]=value;else delete next[key];
      settings.biasRelations=next;redrawDc();
     };
     dcSelect(row,label,link?.source??'',[{value:'',label:tr('独立设定','Independent')},...sources.map(source=>({
      value:source,label:key+' = f('+source+' · '+unitFor(source)+')'
     }))],value=>put(value?{source:value,formula:unitFor(value)===unitFor(key)?'getx()':''}:null),
     {key:'time-relation-'+key,path:'biasRelations.'+key+'.source',disabled:!link&&!sources.length});
     if(link){
      const formula=fsproField(row,{kind:'input',label:tr('函数','Function'),value:link.formula,
       attributes:{'data-dkts-parameter-path':'biasRelations.'+key+'.formula',placeholder:tr('填写函数','Enter function')},
       onChange:event=>put({...link,formula:event.target.value.trim()})});
      timeHelp(formula.label,label,tr('getx() 取 '+link.source+' 端设定值（'+unitFor(link.source)+'），结果作为 '+key+' 端设定值（'+unitFor(key)+'）。',
       'getx() takes the '+link.source+' setpoint ('+unitFor(link.source)+'). The result is the '+key+' setpoint ('+unitFor(key)+').'),true);
     }
    }
    const repeat=dcPanel(input,tr('重复','Repeat'),'dkts-time-panel dkts-time-repeat');
    plannedText(dcLayout(repeat,'dkts-time-grid-fields'),settings,'cycles',...app.controls4200.LABELS.cycles);
    const panels=dcLayout(surface,'dkts-time-workspace');
    const inputs=dcPanel(panels,tr('时序表','Timing table'),'dkts-time-panel dkts-time-inputs',{onHeader:actions=>
     timingTableHeader(actions,{showDetails:detailed,onToggle:()=>{draft.timeSegmentDetails=!detailed;redrawDc();}})});
    if((timed||legacy)&&smus.some(term=>settings.sourceModes[term.logical]==='current')){
     const sourceSettings=dcLayout(inputs,'dkts-time-source-modes');
     for(const term of smus.filter(term=>settings.sourceModes[term.logical]==='current'))plannedText(sourceSettings,settings.voltageLimitsV,term.logical,term.logical+' · '+tr('电压保护 (V)','Voltage compliance (V)'),term.logical+' · Voltage compliance (V)','voltageLimitsV.'+term.logical);
    }
    const table=dcLayout(inputs,'dkts-time-table');
    if(!smus.length)ctx.status.set(tr('请在工程顶栏分配 SMU 端子。','Assign an SMU terminal in the project toolbar.'));
    const head=dcLayout(table,'dkts-time-segment dkts-time-column-head');
    const firstLabel=legacy?tr('起始点号','First index'):tr('起始 (s)','Start (s)');
    const amountLabel=legacy?tr('点数','Readings'):tr('时长 (s)','Duration (s)');
    const detailLabel=timed?tr('读数点数','Read count'):tr('切换步数','Switching steps');
    for(const label of [tr('段','Index'),firstLabel,amountLabel,
     ...(detailed&&!legacy?[detailLabel]:[]),...smus.map(term=>
     term.logical+' · '+t(logicalNames[term.logical])+' ('+unitFor(term.logical)+')')]){
     units.note.create(head,{variant:'meta',text:label});
    }
    const starts=[],counts=[];
    if(legacy)refreshLegacyStarts=grid=>{
     for(const [index,field] of starts.entries())if(field){
      field.value=grid?String(grid.starts[index]+1):'—';
      if(counts[index])counts[index].value=grid?String(fixed?grid.samplePoints:settings.segments[index].listPoints):'—';
     }
    };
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
     app.fieldColumnLabels(line,wideColumns?420:300);
     line?.setAttribute?.('data-dkts-time-segment',String(index+1));
     units.note.create(line,{variant:'meta',text:String(index+1)});
     starts[index]=dcInput(line,firstLabel,'0',null,{readOnly:true,key:'time-start'}).control;
     if(fixed||list&&detailed)counts[index]=dcInput(line,amountLabel,'—',null,{readOnly:true}).control;
     else if(list)plannedText(line,segment,'listPoints','点数','Readings','segments.'+index+'.listPoints');
     else if(detailed){
      dcInput(line,tr('时长 (s)','Duration (s)'),segment.durationS,null,{readOnly:true});
      displayCells.push({cell:dcInput(line,detailLabel,'—',null,{readOnly:true}).control,index});
     }else plannedText(line,segment,'durationS','时长 (s)','Duration (s)','segments.'+index+'.durationS',refreshStarts);
     for(const terminal of smus){
      const key=terminal.logical,unit=unitFor(key),bank=unit==='A'?'currentBias':'bias';
      const label=key+' · '+t(logicalNames[key])+' ('+unit+')';
      if(detailed||settings.biasRelations?.[key]){
       const path=settings.biasRelations?.[key]?'biasRelations.'+key+'.formula':undefined;
       displayCells.push({cell:dcInput(line,label,'—',null,{readOnly:true,path}).control,index,bank,key});
      }else plannedText(line,segment[bank],key,label,label,'segments.'+index+'.'+bank+'.'+key);
     }
     // R-20261216-006: rowActions disables each button when its edit callback is absent.
     // R-20261212-008: the row ends with the DC − / +; + copies this segment in after it.
     app.controls4200.rowActions(line,{id:'time-segment-'+index,
      removeTitle:tr('删除时间段 ','Remove time segment ')+(index+1),addTitle:tr('在时间段 ','Insert a time segment after segment ')+(index+1)+tr(' 后插入一段',''),
      canRemove:!fixed&&settings.segments.length>1,canAdd:!fixed&&settings.segments.length<64,
      onRemove:detailed||fixed?undefined:()=>{settings.segments.splice(index,1);redrawDc();},
      onAdd:detailed||fixed?undefined:()=>{
       settings.segments.splice(index+1,0,{...segment,bias:{...segment.bias},currentBias:{...segment.currentBias}});
       draft.timeSegmentPage=Math.floor((index+1)/32);
       redrawDc();
       late.focusParameter('segments.'+(index+1)+(list?'.listPoints':'.durationS'));
      }});
    }
    if(!legacy)refreshStarts();
    timingTablePager(inputs,{count:settings.segments.length,page:pageIndex,onPage:value=>{draft.timeSegmentPage=value;redrawDc();}});
    const unitsUsed=[...new Set(smus.map(term=>unitFor(term.logical)))];
    const displayUnit=unitsUsed.includes(draft.previewUnit)?draft.previewUnit:unitsUsed[0]||'V';
    displayTerminals=smus.filter(term=>unitFor(term.logical)===displayUnit);
    const axisTitle=legacy?tr('读数点号','Reading index'):tr('时间 (s)','Time (s)');
    plot=createPlanPlot(panels,p,tr('时序预览','Timing preview'),
     axisTitle,displayUnit==='A'?tr('计划偏置 (A)','Planned bias (A)'):tr('计划偏置 (V)','Planned bias (V)'),()=>plotData,()=>[
      ...unitsUsed.map(unit=>({id:'dkts-plan-unit-'+unit,label:(displayUnit===unit?'✓ ':'')+(unit==='A'?tr('电流 (A)','Current (A)'):tr('电压 (V)','Voltage (V)')),
       onInvoke:()=>{draft.previewUnit=unit;redrawDc();}}))
     ]);
   }else if(ws.editorSection==='target'){
    const bySignal=timed||legacy;
    const target=dcPanel(surface,bySignal?tr('采集信号','Measured signals'):tr('测量事件','Measure Event'),'dkts-time-panel');
    for(const [index,event] of settings.events.entries()){
     const row=dcLayout(target,bySignal&&!fixed?'dkts-time-event dkts-time-signal':'dkts-time-event');
     row?.setAttribute?.('data-dkts-time-event',String(index+1));
     const path=key=>'events.'+index+'.'+key;
     dcSelect(row,tr('端子','Terminal'),event.terminal,smus.map(term=>({value:term.logical,label:term.logical+' · '+t(logicalNames[term.logical])})),
      value=>{event.terminal=value;refreshPlan();},{key:'time-terminal',path:path('terminal')});
     dcSelect(row,tr('测量量','Quantity'),event.quantity,[{value:'Current',label:tr('电流','Current')},
      {value:'Voltage',label:tr('电压','Voltage')}],value=>{event.quantity=value;refreshPlan();},
      {key:'time-quantity',path:path('quantity')});
     if(!bySignal||fixed){
      plannedText(row,event,'startS','起始时间 (s)','Start Time (s)',path('startS'));
      plannedText(row,event,'intervalS','事件间隔 (s)','Interval Time (s)',path('intervalS'));
      if(fixed)dcInput(row,tr('共用窗口 (s)','Shared window (s)'),event.averageS,null,{readOnly:true});
      else plannedText(row,event,'averageS','平均窗口 (s)','Average Time (s)',path('averageS'));
      plannedText(row,event,'points','点数','Points',path('points'));
     }
     // R-20261212-008: the row ends with the DC − / +; + inserts the next unused signal (or a copy of this event) after it.
     const candidates=smus.flatMap(term=>['Current','Voltage'].map(quantity=>({terminal:term.logical,quantity})));
     const unused=candidates.find(c=>!settings.events.some(e=>e.terminal===c.terminal&&e.quantity===c.quantity));
     app.controls4200.rowActions(row,{id:'time-event-'+index,
      removeTitle:bySignal?tr('删除采集信号','Remove measured signal'):tr('删除测量事件','Remove measure event'),
      addTitle:bySignal?tr('新增采集信号','Add signal'):tr('新增测量事件','Add measure event'),
      canRemove:settings.events.length>1,
      canAdd:bySignal?Boolean(unused)&&settings.events.length<Math.min(6,smus.length*2):settings.events.length<16,
      onRemove:()=>{settings.events.splice(index,1);redrawDc();},
      onAdd:()=>{
       if(bySignal){if(!unused)return;settings.events.splice(index+1,0,{...event,...unused});}
       else settings.events.splice(index+1,0,{...event});
       redrawDc();
      }});
    }
   }else{
    const strategy=dcPanel(surface,tr('测量策略','Measurement strategy'),'dkts-time-panel');
    const controls=dcLayout(strategy,'dkts-dc-strategy-fields');
    if(fixed)plannedText(controls,settings.events[0],'averageS','共用平均窗口 (s)','Shared averaging window (s)','events.0.averageS',()=>{
     for(const event of settings.events)event.averageS=settings.events[0].averageS;
    });
    const presets=[{value:'instrument',label:legacy?tr('跟随顶栏积分档','Use toolbar integration'):timed?tr('自动（按段时长）','Auto (fits the segments)'):tr('计划默认','Planning default')},...smuIntegrationPresets()];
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
   status=units.note.create(app.planSummary()||surface,{variant:'meta',className:'dkts-time-status',text:''});
   status?.setAttribute?.('aria-live','polite');
   refreshPlan();
  }

  Object.assign(app,{timePageOutputs});
 }
 window.DKDSPluginModules.define('com.dkts.keithley-4200','timePanel',Object.freeze({attach}),{replace:true});
})();

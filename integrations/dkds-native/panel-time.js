(()=>{
 'use strict';
 // Time scan parameters and preview.
 // Part of the 4200A workbench: see panel-context.js for "late", "app" and "ws".
 function attach({ctx,app,late,ws}){
  const {tr,t,scalarField,fsproField,isSmu,createPlanPlot,emptyPlanPlot,
   timeHelp,reciprocal,renderSamplingField,renderArbTiming,dcLayout,dcPanel,updateEditorPlan,
   dcInput,dcSelect,redrawDc,mountParameterIssue,timingTableHeader,timingTablePager,stepTable,timingWorkspace,timeUnits,keepTablePlace,saveProject,state}=late;
  const {model,units,timeDrafts,logicalNames}=app;
  Object.assign(app,{timeDraft,smuIntegrationPresets,terminalColor,renderTimeMode,renderTime});
  function timeDraft(p){
   const prior=timeDrafts.get(p.id),legacy=model.isLegacyNativeTime(p.timing);
   const listPulse=p.template==='smu-list-pulse',turn=p.timeline?.turn||0;
   if(prior&&!legacy&&!model.isLegacyNativeTime(prior.settings)&&Boolean(prior.listPulse)===listPulse&&(prior.turn||0)===turn)return prior;
   const snapshot=JSON.stringify(p.timing);
   if(!prior||!legacy||prior.legacyBase!==snapshot)
    timeDrafts.set(p.id,{settings:JSON.parse(snapshot),listPulse,turn,...(legacy?{legacyBase:snapshot,legacyRanges:{}}:{})});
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
     axis:grid.pointsAxis?'point':grid.estimated?'estimated_s':grid.readings.length&&!grid.smuTimed&&grid.estimated===undefined?'estimated_wait_s':'planned_s',start:grid.starts[i],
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
  // The shared table runs only the terminals that have an SMU, so the header lists only what will be read.
  const timePageOutputs=(timing,page)=>{
   if(timing.mode!==model.TIME_PMU_MODE)return timeOutputs(model.smuListTiming({...page,timing}).events);
   if(!timing.pmu.biasSteps.segments.some(row=>row.measure))return '';
   const keep=model.pulseOutputQuantities(timing.pmu);
   // R-20261210-025: both PMU terminals are read.
   const terminals=[timing.pmu.terminal,timing.pmu.biasPartner?.terminal].filter(Boolean).map(terminal=>terminal.toLowerCase());
   return [...terminals.flatMap(terminal=>[...(keep.I?['I'+terminal]:[]),...(keep.V?['V'+terminal]:[])]),...(keep.N?['Index']:[])].join(', ');
  };
  function renderTimeMode(host,settings,label=tr('方式','Mode')){
   if(ws.editorPlan?.draft.listPulse){
    // R-20261222-002: how the outputs change is chosen on the page itself; here the type is only named.
    dcSelect(host,label,'smu-list-pulse',[{value:'smu-list-pulse',label:tr('脉冲时序','Pulse sequence')}],null,
     {key:'smu-list-pulse-type',disabled:true,size:'content'});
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
  // R-20261222-003: the same ordinary timing table as the PMU + SMU test. Each step has a duration, one level per
  // mapped SMU and the signals to read. Terminals follow the port mapping; nothing about instrument modes is asked here.
  function renderListPulse(host,page,draft){
   const settings=draft.settings,native=settings.listEngine==='native-list',ONCE_S=3600;
   const surface=dcLayout(host,'dkts-dc-editor dkts-time-editor');
   surface?.setAttribute?.('data-dkts-time-editor',ws.editorSection);
   const resource=key=>{const port=page.terminals.find(term=>term.logical===key)?.resource;return port&&port!=='None'?port:tr('未分配','not mapped');};
   const mapped=model.smuListMembers(page);
   // An older page keeps the terminals it was saved with until the user lets all mapped ones join.
   const members=settings.listTable===true?mapped:[settings.listMaster,...(settings.listFollowers||[])];
   const current=key=>settings.sourceModes[key]==='current',bank=key=>current(key)?'currentBias':'bias',sourceUnit=key=>current(key)?'A':'V';
   const readOf=row=>model.readSignals(model.smuListRead(settings,row),members);
   const ticked=(row,key)=>readOf(row).some(name=>name[1]===key.toLowerCase());
   const layout=(parent,geometry={})=>units.layout.create(parent,{variant:'identity',geometry});
   const note=(parent,text,variant='meta')=>units.note.create(parent,{variant,text});
   const owns=()=>ws.editorPlan?.draft===draft;
   let refresh=null;
   const update=(patch,path)=>{
    if(!owns())return;
    Object.assign(settings,patch);updateEditorPlan(path);keepTablePlace(redrawDc);
   };
   // A typed value or a chosen signal is stored at once; only what follows from it is redrawn, so the cursor stays.
   const type=(patch,path)=>{Object.assign(settings,patch);updateEditorPlan(path);refresh?.();};
   const field=(parent,label,value,change,path,inline=false)=>scalarField(parent,inline?false:label,String(value??''),next=>{if(owns())change(next);},false,
    {'data-dkts-parameter-path':path,...(inline?{'aria-label':label,title:label}:{})},false,true);
   // Which signals exist follows from the steps; a page without any keeps one so that it stays editable.
   const eventsFor=segments=>{
    const wanted=model.smuListSignals({...settings,segments},members);
    return (wanted.length?wanted:model.readChoices(members).slice(0,1)).map(name=>model.smuListEvent(settings,name));
   };
   const plan=()=>{
    try{
     if(native)return {timed:null};
     const grid=model.timeGrid(model.resolveTimeBias(model.smuListTiming({...page,timing:settings}),members),
      model.smuTimedContext({...page,timing:settings},port=>app.measurementRuntime?.smuPreamp?.(port)??null));
     const timed=grid?.smuTimed;
     return {timed,readings:(timed?.segments||[]).flatMap((row,segment)=>Array.from({length:row.readings},(_,i)=>
      ({at:(row.startMs+row.firstReadMs+i*timed.stepMs)/1000,segment})))};
    }catch(error){return {error};}
   };
   const PLC=model.SMU_INTEGRATION_PLC,preset=settings.integrationPreset==='instrument'?app.state?.()?.smuIntegration||'medium':settings.integrationPreset;
   // The instrument list has no programmed width: wait + one reading (7.4 ms + 59.9 ms per PLC, measured) per signal.
   const nativeStep=()=>Number(settings.listDelayMs)/1000+settings.events.length*(7.4+59.9*(PLC[preset]||1))/1000;
   const times=()=>{
    const lengths=settings.segments.map(row=>native?nativeStep():Number(row.durationS)||0);
    let at=0;const starts=lengths.map(length=>{const start=at;at+=length;return start;});
    return {starts,lengths,durationS:at};
   };
   if(ws.editorSection==='sweep')renderTable();
   else if(ws.editorSection==='target')renderReads();
   else renderStrategy();

   function mappingNotes(pane){
    const missing=members.filter(key=>!mapped.includes(key));
    if(!mapped.length)note(pane,tr('请在上方给要用的端各分配一个 SMU。','Above, map an SMU to every terminal you want to use.'),'warning');
    else if(missing.length||mapped.length!==members.length){
     note(pane,missing.length?tr('请在上方给 ','Above, map ')+missing.join('、')+tr(' 分配 SMU，或只用已分配的端。',' to SMUs, or use the mapped terminals only.'):
      tr('这个旧测试只用 ','This older test only uses ')+members.join('、')+tr('。','.'),missing.length?'warning':'meta');
     units.action.create(layout(pane,{display:'flex'}),{id:'smu-list-use-mapped',direct:true,variant:'secondary',
      label:tr('使用已分配的端：','Use the mapped terminals: ')+mapped.join('、'),onInvoke:()=>update({listTable:true},'listTable')});
    }
    else{
     const wiring=model.timelineIssue(page);
     if(wiring)note(pane,wiring.message,'warning');
     const idle=page.terminals.filter(term=>!mapped.includes(term.logical)&&term.resource!=='GNDU'&&
      settings.segments.some(row=>model.readsTerminal(model.smuListRead(settings,row),term.logical))).map(term=>term.logical).join('、');
     if(idle&&!wiring)note(pane,tr(idle+' 没有分配端口，本测试不给它加偏置，也不采集它。要用它，请在上方分配。',
      idle+' has no port, so this test neither biases nor reads it. To use it, map a port to it above.'));
    }
    const connection=app.measurementRuntime?.status?.({summary:true})?.connection;
    const slots=connection?.phase==='connected'&&!connection.inventoryError&&connection.inventory?.slots;
    const absent=Array.isArray(slots)?members.filter(key=>!slots.some(slot=>slot.family==='SMU'&&'SMU'+slot.channel===resource(key))):[];
    if(absent.length&&!missing.length)note(pane,tr('仪器上没有 ','The instrument has no ')+absent.map(resource).join('、')+tr('，请改分配。','; map another SMU.'),'warning');
   }

   function renderTable(){
    // R-20261223-002: as on the time bias page, settings of the whole run sit in their own card above the table.
    const setup=layout(dcPanel(surface,tr('输入设置','Input settings'),'dkts-time-panel'),{display:'flex',flexWrap:'wrap',gap:'8px',alignItems:'end'});
    const panels=timingWorkspace(surface),pane=dcPanel(panels,tr('时序表','Timing table'),'dkts-time-panel');
    mappingNotes(pane);
    let base=times();
    draft.timeUnit??=base.durationS<10?'ms':'s';
    const unit=timeUnits(1,draft.timeUnit),ms=timeUnits(1,'ms');
    field(setup,tr('循环次数','Cycles'),settings.cycles,value=>type({cycles:value},'cycles'),'cycles');
    if(native)field(setup,tr('每步等待 (ms)','Step wait (ms)'),settings.listDelayMs,value=>type({listDelayMs:value},'listDelayMs'),'listDelayMs');
    else field(setup,tr('采样间隔 (ms)','Sample interval (ms)'),Number(settings.sampleStepS)>=ONCE_S?'':ms.show(settings.sampleStepS),
     value=>type({sampleStepS:String(value).trim()?ms.store(value):String(ONCE_S)},'sampleStepS'),'sampleStepS')
     ?.control?.setAttribute?.('placeholder',tr('每步一次','Once a step'));
    dcSelect(setup,tr('时间单位','Time unit'),unit.name,unit.options.filter(item=>item.value!=='µs'),value=>{draft.timeUnit=value;keepTablePlace(redrawDc);},{key:'smu-list-unit',size:'content'});
    const rows=settings.segments,pageIndex=Math.max(0,Math.min(Math.ceil(rows.length/32)-1,draft.timeSegmentPage||0));
    const shown=value=>Number.isFinite(value)?unit.show(Number(value.toPrecision(native?3:12))):'—',startText=()=>base.starts.map(value=>(native?'≈ ':'')+shown(value));
    const withEvents=segments=>({segments,events:eventsFor(segments)});
    const starts=startText();
    const table=members.length?stepTable(pane,{id:'smu-list',label:tr('时序表','Timing table'),unit,page:pageIndex,maxRows:64,
     field:(parent,label,value,change,path)=>field(parent,label,value,change,path,true),
     signals:model.readChoices(members),columns:members.map(key=>({key,label:key+' · '+resource(key)+' ('+sourceUnit(key)+')'})),
     rows:rows.map((row,i)=>({start:starts[i],duration:native?'≈ '+shown(base.lengths[i]):unit.show(row.durationS),durationFixed:native,
      durationPath:'segments.'+i+'.durationS',levels:Object.fromEntries(members.map(key=>[key,row[bank(key)][key]])),
      levelPaths:Object.fromEntries(members.map(key=>[key,'segments.'+i+'.'+bank(key)+'.'+key])),
      read:readOf(row).join(', '),readPath:'segments.'+i+'.read'})),
     onDuration:(i,value)=>{settings.segments[i].durationS=unit.store(value);type({},'segments.'+i+'.durationS');},
     onLevel:(i,key,value)=>{settings.segments[i][bank(key)][key]=value;type({},'segments.'+i+'.'+bank(key)+'.'+key);},
     onRead:(i,read)=>{
      // The instrument list reads every step alike.
      const next=withEvents(settings.segments.map((row,j)=>({...row,read:native||j===i?read:readOf(row).join(', ')})));
      type(next,'segments');
      if(native)table.setReads(settings.segments.map(row=>readOf(row).join(', ')));
     },
     onAdd:i=>{draft.timeSegmentPage=Math.floor((i+1)/32);update(withEvents([...settings.segments.slice(0,i+1),JSON.parse(JSON.stringify(settings.segments[i])),...settings.segments.slice(i+1)]),'segments');},
     onRemove:i=>update(withEvents(settings.segments.filter((_,j)=>j!==i)),'segments')}):null;
    timingTablePager(pane,{count:rows.length,page:pageIndex,onPage:value=>{draft.timeSegmentPage=value;redrawDc();}});
    let now=plan();
    const plot=renderPreview(panels,()=>({base,now}));
    const explain=explainer(pane,planLines);
    refresh=()=>{base=times();now=plan();table?.refresh(startText());explain(now);plot?.requestRender?.('list-pulse');};
    explain(now);
   }
   function explainer(pane,lines=()=>[]){
    const host=layout(pane,{display:'grid',gap:'4px'});
    return now=>{
     host?.replaceChildren?.();
     if(now.error&&mapped.length)note(host,stepMessage(now.error),'warning');
     for(const line of lines(now))note(host,line);
    };
   }
   function stepMessage(error){
    const at=/^segments\.(\d+)\./.exec(error?.field||''),text=app.planMessage?.(error)||String(error?.message||error);
    const short=page.timeline&&/must be at least/.test(String(error?.message))?tr('要更短的脉冲，请在上方把 G 接到 PMU。',' For a shorter pulse, map G to a PMU above.'):'';
    return (at?tr('第 '+(Number(at[1])+1)+' 步：','Step '+(Number(at[1])+1)+': '):'')+text+short;
   }
   // Read-only: what the instrument will do with this table.
   function planLines({timed}){
    if(native)return [tr('各端在仪器的同一步里切换。时长由等待和读数决定，带 ≈ 的是估算。每一步都会读。','All outputs move in one instrument step. The length follows the wait and the readout; ≈ marks estimates. Every step is read.')];
    if(!timed)return [];
    const span=timed.readMs*timed.signals,edge=Math.max(...timed.segments.map(row=>row.edgeMs)),lines=[];
    lines.push(tr((members.length>1?'各端由同一个仪器定时器依次切换，最多用 ':'每步切换最多用 ')+edge+' ms；读一组约 '+span+' ms，在每步末尾读。',
     (members.length>1?'One instrument timer moves the outputs in turn, within ':'Each change takes up to ')+edge+' ms; one set of readings takes about '+span+' ms, at the end of the step.'));
    const all=model.smuListSignals(settings,members).length;
    if(settings.segments.some(row=>readOf(row).length&&readOf(row).length<all))lines.push(tr('要读的步里，表中选过的信号会一起读，多出的读数也会存下来。','In a step that is read, every signal chosen anywhere in the table is read, and those extra readings are saved too.'));
    return lines;
   }
   function renderPreview(panels,latest){
    const shownUnits=[...new Set(members.map(sourceUnit))],plotUnit=shownUnits.includes(draft.previewUnit)?draft.previewUnit:shownUnits[0]||'V';
    const visible=page.terminals.filter(term=>members.includes(term.logical)&&sourceUnit(term.logical)===plotUnit).map(term=>({...term,resource:resource(term.logical)}));
    const data=()=>{
     const {base,now}=latest(),readings=native?base.starts.map((start,segment)=>({at:start+nativeStep()*.95,segment})):now.readings||[];
     const made=smuTimePlotData(readings.length?settings:{...settings,events:[]},visible,{starts:base.starts,durationS:base.durationS,readings,estimated:native});
     // A terminal that is not ticked in a read step carries no dot; the extra readings are stated in words.
     made.markers=made.markers.filter(marker=>{const at=base.starts.findLastIndex(start=>start<=marker.x+1e-9);return at<0||ticked(settings.segments[at],marker.curveId);});
     // One test, one legend: named and ordered as in the table, whichever ports it uses.
     if(page.timeline)made.curves=['G','B','D'].flatMap(key=>made.curves.filter(curve=>curve.id===key)).concat(made.curves.filter(curve=>!['G','B','D'].includes(curve.id)))
      .map(curve=>({...curve,label:curve.id,strokeWidth:curve.id==='G'?3:2}));
     return made;
    };
    return createPlanPlot(panels,page,native?tr('时序预览（估算）','Timing preview (estimated)'):tr('时序预览','Timing preview'),
     tr('时间 (s)','Time (s)'),plotUnit==='A'?tr('设定电流 (A)','Setpoint current (A)'):page.timeline?tr('计划偏置 (V)','Planned bias (V)'):tr('设定电压 (V)','Setpoint voltage (V)'),data,()=>
      shownUnits.map(value=>({id:'smu-list-preview-'+value,label:(plotUnit===value?'✓ ':'')+value,onInvoke:()=>{draft.previewUnit=value;redrawDc();}})));
   }

   function renderReads(){
    const pane=dcPanel(surface,tr('采集方式','How to read'),'dkts-time-panel');
    dcSelect(pane,tr('SMU 积分档','SMU integration preset'),settings.integrationPreset,[
     {value:'instrument',label:native?tr('跟随顶栏积分档','Use toolbar integration'):tr('自动（按步长选择）','Automatic (fits the steps)')},...smuIntegrationPresets()
    ],value=>update({integrationS:'',integrationPreset:value},'integrationPreset'),{key:'smu-list-integration',path:'integrationPreset'});
    note(pane,tr('在时序表的「采集」里选每一步要采的信号。','Choose the signals of each step in the Read column of the timing table.'));
    const explain=explainer(pane,planLines);
    refresh=()=>explain(plan());refresh();
   }
   // The limit belongs to the terminal of this test, so it is the same whichever port D gets.
   function limitCurrent(key,value){
    try{saveProject(model.edit(state(),key,{compliance:String(value).trim(),complianceMode:'custom'}));}
    catch(error){ctx.status.set(app.planMessage?.(error)||String(error?.message||error));return;}
    page=state().pages.find(row=>row.id===page.id)||page;refresh?.();
   }
   function renderStrategy(){
    const sources=dcPanel(surface,tr('各端输出','Outputs'),'dkts-time-panel');
    mappingNotes(sources);
    const lanes=layout(sources,{display:'flex',flexWrap:'wrap',gap:'8px',alignItems:'end'});
    for(const key of members){
     const lane=layout(lanes,{display:'flex',flexWrap:'wrap',gap:'8px',alignItems:'end'});
     dcSelect(lane,key+' · '+resource(key),settings.sourceModes[key]||'voltage',[{value:'voltage',label:tr('电压源','Voltage')},{value:'current',label:tr('电流源','Current')}],
      value=>update({sourceModes:{...settings.sourceModes,[key]:value}},'sourceModes.'+key),{key:'smu-list-source-'+key,path:'sourceModes.'+key,ariaLabel:key+' · '+tr('输出模式','Source mode'),size:'content'});
     if(current(key))field(lane,key+' · '+tr('电压保护 (V)','Voltage limit (V)'),settings.voltageLimitsV[key],
      value=>type({voltageLimitsV:{...settings.voltageLimitsV,[key]:value}},'voltageLimitsV.'+key),'voltageLimitsV.'+key);
     else if(page.timeline)field(lane,key+' · '+tr('限流 (A)','Current limit (A)'),page.terminals.find(term=>term.logical===key)?.compliance,
      value=>limitCurrent(key,value),key+'.compliance');
    }
    const strategy=dcPanel(surface,tr('执行','Execution'),'dkts-time-panel');
    dcSelect(strategy,tr('执行方式','Execution'),settings.listEngine,[
     {value:'timed',label:tr('自动：按表中的时长','Automatic: durations as in the table')},
     {value:'native-list',label:tr('各端同一步切换，时长不可设','Outputs move together; no set durations')}
    ],value=>update({listEngine:value},'listEngine'),{key:'smu-list-engine',path:'listEngine'});
    if(native&&members.length>1)dcSelect(strategy,tr('主端（步进由它带动）','Master (drives the steps)'),settings.listMaster,members.map(key=>({value:key,label:key+' · '+resource(key)})),
     value=>update({listMaster:value,listFollowers:members.filter(key=>key!==value)},'listMaster'),{key:'smu-list-master',path:'listMaster'});
    const explain=explainer(strategy);
    refresh=()=>explain(plan());refresh();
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

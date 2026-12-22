(()=>{
 'use strict';
 // DC, transfer and output parameters.
 // Part of the 4200A workbench: see panel-context.js for "late", "app" and "ws".
 // The present PMU recording policy saves a quantity on both acquired
 // channels. Represent that honestly as one linked choice, not two toggles.
 function linkedPulseOutputs(primary,partner){
  if(!/^[dgsb]$/.test(primary)||!/^[dgsb]$/.test(partner)||primary===partner)return null;
  const labels={I:'I'+primary+' / I'+partner,V:'V'+primary+' / V'+partner,Index:'Index'};
  const tokens=new Map(Object.entries({['i'+primary]:'I',['i'+partner]:'I',['v'+primary]:'V',['v'+partner]:'V',index:'Index'}));
  const allowed=['I','V','Index'];
  return Object.freeze({allowed,labels,
   parse:text=>{const found=new Set(String(text||'').split(/[\s,，;；]+/).map(token=>tokens.get(token.toLowerCase())));return allowed.filter(x=>found.has(x));},
   format:list=>allowed.filter(name=>list.includes(name)).flatMap(name=>name==='Index'?[name]:[name+primary,name+partner]).join(', '),
   measured:list=>list.includes('I')||list.includes('V')});
 }
 // Linked I/V labels are for two measured routes on the same PMU card.
 // A fixed sweep companion drives bias only (compilePulsePair sets skipRead).
 function measuredPulsePartner(settings,resolve){
  const secondary=settings.testMode==='sequence'?settings.arbPartner:
   settings.testMode==='sweep'&&settings.secondary?.role!=='condition'?settings.secondary:null;
  if(!secondary||!['D','G','S','B'].includes(secondary.terminal)||secondary.terminal===settings.terminal)return null;
  const primary=/^PMU([1-9])-(1|2)$/.exec(resolve(settings));
  const companion=/^PMU([1-9])-(1|2)$/.exec(resolve({...settings,...secondary}));
  return primary&&companion&&primary[1]===companion[1]&&primary[2]!==companion[2]?secondary.terminal.toLowerCase():null;
 }
 function attach({ctx,app,late,ws}){
  const {pulsePort,tr,t,testTypeLabel,fsproField,numberField,state,commitTransaction,openNumericPad,currentRanges,rangeChoices,
   terminalInputRow,dualSweepBox,timeHelp,sweepSegmentActions,segmentStepFor,nextSweepSegment,insertSweepSegment,focusParameter,dcLayout,dcPanel,updateEditorPlan,timePageOutputs,renderVariablesPanel,
   render}=late;
  const {popoverWithBody,model,units,timingDrafts,dcDrafts,stressDrafts,hardware,measurementRuntime,touchNumeric}=app;
  Object.assign(app,{dcInput,dcSelect,dcDraft,redrawDc,renderParameterControls,renderDcLimitTable,renderDc});
  function dcInput(host,label,value,change,{key,terminal,path,disabled=false,kind='input',readOnly=false,help,placeholder,size}={}){
   // R-20261213-003: a stored 1e-6 reads 1E-6, as everywhere else.
   if(kind==='input'&&/^\s*[-+]?(?:\d+\.?\d*|\.\d+)e[-+]?\d+\s*$/.test(String(value??'')))value=String(value).replace('e','E');
   const attributes={...(key?{'data-dkts-dc-field':key}:{}),...(placeholder?{placeholder}:{}),...(terminal?{'aria-label':terminal+(label?' '+label:'')}:{}),
    ...(path?{'data-dkts-parameter-path':path}:{}),...(help?{'data-dkds-tooltip':help}:{})};
   const commit=change?(next,input)=>{
    change(next);
    if(path==='referenceV')for(const linked of ws.editorRegion?.querySelectorAll?.('[data-dkts-parameter-path="referenceV"]')||[])
     if(linked!==input)linked.value=next;
    if(path)updateEditorPlan(path);
   }:undefined;
   const numeric=['start','stop','step','points','value','referenceV','hold','delay','ratio','offset'].includes(key)||/^(limits|strategy)\./.test(path||'')||key==='limitI'||key==='limitV';
   const onInput=commit?event=>commit(event.target.value,event.target):undefined;
   // Numeric controls use the Core Field; expression-capable DC values remain unfiltered.
   if(numeric&&commit&&!readOnly&&!disabled&&kind==='input')
    return numberField(host,{label,value,attributes,size,onInput,numbersOnly:false});
   const widthPolicy=key==='outputs'?{mode:'content',min:'10ch'}:undefined;
   return fsproField(host,{kind,label,value,disabled,readOnly,attributes,size,...(widthPolicy?{widthPolicy}:{}),
    ...(numeric&&commit&&!readOnly&&!disabled?{inputMode:touchNumeric?'none':'decimal',
     onFocus:event=>{const input=event.target;openNumericPad(input,label||attributes['aria-label'],next=>{input.value=next;commit(next,input);});}}:{}),
    onInput:commit?event=>commit(event.target.value,event.target):undefined});
  }
  function terminalReference(field){
   app.fieldContainerFit(field?.element,{kind:'accessory',maxEditorWidthPx:440,basisPx:118});
   return app.fieldInlineSize(field,'unbounded');
  }
  function dcSelect(host,label,value,options,change,{key,terminal,ariaLabel,path,disabled=false,help,className,size}={}){
   const values=options.map(option=>typeof option==='string'?{value:option,label:option}:option);
   if(!values.some(option=>option.value===value))
    values.push({value,label:value+' · '+tr('待调整','Review')});
   const reference=host?.classList?.contains?.('dkts-dc-terminal-id')?terminalReference:field=>field;
   return reference(fsproField(host,{kind:'select',label,value,options:values,disabled,className,size,
    attributes:{...(key?{'data-dkts-dc-field':key}:{}),...(path?{'data-dkts-parameter-path':path}:{}),
     ...(ariaLabel||terminal?{'aria-label':ariaLabel||terminal+' '+label}:{}),
     ...(help?{'data-dkds-tooltip':help}:{})},
    onChange:change?event=>{
     const form=ws.editorPlan;
     if(path&&form)form.draft.issuePath=path;
     change(event.target.value);
     if(path&&form===ws.editorPlan)updateEditorPlan(path);
    }:undefined}));
  }
  function dcDraft(p){
   if(!dcDrafts.has(p.id))dcDrafts.set(p.id,{settings:JSON.parse(JSON.stringify(p.dc))});
   return dcDrafts.get(p.id);
  }
  function redrawDc(){
   updateEditorPlan();
   const offset=ws.parameters.scrollTop;
   render();
   ws.parameters.scrollTop=offset;
  }
  // R-20261212-006: a test with one execution family shows its parent family in the same 类型 select, fixed.
  function fixedType(host,p){
   const label=t(model.parentLabel(p)||testTypeLabel(p.testType));
   dcSelect(host,tr('类型','Type'),'fixed',[{value:'fixed',label}],null,{key:'test-type',disabled:true,size:'content'});
  }
  function renderIvType(host,p){
   const dc=p.kind==='dc',settings=ws.editorPlan.draft.settings;
   const explicitSmu=settings.testMode==='smu-sweep'&&settings.autoRoutePulse!==true;
   const value=dc?settings.preset:settings.testMode==='sequence'?'pulse-sequence':explicitSmu?'pulse-smu':'pulse';
   const options=[
    {value:'optimized',label:tr('DC（优化加速）','DC Optimized Timing')},
    {value:'point-by-point',label:tr('DC（逐点）','DC Point By Point')},
    {value:'pulse',label:'Pulse I–V'},
    {value:'pulse-smu',label:tr('SMU 脉冲 I–V','SMU Pulse I–V')},
    {value:'pulse-sequence',label:tr('任意波形 · PMU','Arbitrary waveform · PMU')}
   ];
   // R-20261211-019: types the test cannot run are listed but not selectable, with the reason.
   const support=model.ivTypeSupport(p),blocked=method=>support.blocked.includes(method==='pulse-smu'?'pulse':method);
   const reason=support.reason||(p.template==='dualgate-sync'&&support.terminal?tr('双栅同步使用任意波形。G、B 各接一路 PMU，D 由独立 SMU 提供固定偏置。',
    'Synchronous dual-gate scans use Segment ARB on G and B, with fixed bias on a separate drain SMU.'):support.terminal?tr('该测试扫描第三个端子（'+support.terminal+'），脉冲测试只能驱动栅、漏两路 PMU，其他端子只能固定偏置',
    'This test sweeps a third terminal ('+support.terminal+'). A pulse test drives only gate and drain on the PMU; other terminals take a fixed bias'):'');
   for(const option of options)if(blocked(option.value)){option.label+=' · '+tr('不支持','Not supported');option.disabled=true;}
   const field=dcSelect(host,tr('类型','Type'),value,options,next=>{
    if(next===value||blocked(next))return;
    commitTransaction(()=>{
     const updated=model.setIvType(state(),next);
     dcDrafts.delete(p.id);
     timingDrafts.delete(p.id);
     ws.editorSection='sweep';
     return updated;
    });
   },{key:'preset',size:'content',...(reason?{help:reason}:{})});
   for(const option of [...(field?.control?.options||[])])
    if(blocked(option.value))option.disabled=true;
  }
  function renderIvControls(host,p){
   const row=dcLayout(host,'dkts-dc-reference dkts-page-reference');
   row?.setAttribute?.('data-dkts-iv-controls','true');
   const type=dcLayout(row,'dkts-dc-preset');
   if(['pmu-smu-hybrid','pmu-smu-interleave'].includes(p.template))dcSelect(type,tr('类型','Type'),'fixed',
    [{value:'fixed',label:p.template==='pmu-smu-interleave'?tr('PMU / SMU 交错扫描','PMU / SMU interleaved scan'):
     tr('PMU + SMU 混合测试','PMU + SMU hybrid')}],null,{key:'test-type',disabled:true,size:'content'});
   else renderIvType(type,p);
   const refs=dcLayout(row,'dkts-dc-reference-fields'),settings=ws.editorPlan.draft.settings;
   if(p.kind==='pulse'){
    const ground=p.terminals.find(term=>term.resource==='GNDU')?.logical||'GND';
    const active=measurementRuntime.pulseSweepPlan(p,settings).settings;
    const signal=active.testMode==='smu-sweep'?'d':active.terminal.toLowerCase();
    dcSelect(refs,'Ref Node',ground,[ground],null,{key:'reference',size:'content',help:tr('脉冲参考为仪器地。','Pulse measurements use instrument ground.')});
    dcInput(refs,'Ref (V)','0',null,{readOnly:true,key:'referenceV',size:'content'});
    const partner=measuredPulsePartner(active,settings=>pulsePort(p,settings).resource);
    ws.parameterOutputs=pulseOutputsField(refs,settings,signal,partner);
    return;
   }
   const dc=settings,terminals=model.dcTerminals(p);
   const isGround=key=>key==='GND'||terminals.find(term=>term.logical===key)?.resource==='GNDU';
   const references=terminals.filter(term=>term.resource==='GNDU'||
    (dc.terminals[term.logical].mode==='voltage'&&dc.terminals[term.logical].role==='CONDITION'));
   dcSelect(refs,'Ref Node',dc.reference,['GND',...references.map(term=>term.logical)],value=>{
    dc.reference=value;
    if(value!=='GND')dc.terminals[value].ref='GND';
    // R-20261211-001: Ref Node is copied one way to every voltage terminal's 参考 (not the node itself, not
    // GNDU); a terminal changed afterwards keeps its own choice.
    for(const term of terminals)if(term.logical!==value&&term.resource!=='GNDU'&&dc.terminals[term.logical]?.mode==='voltage')
     dc.terminals[term.logical].ref=value;
    if(isGround(value))dc.referenceV='0';
    redrawDc();
   },{key:'reference',path:'reference',size:'content'});
   dcInput(refs,'Ref (V)',isGround(dc.reference)?'0':dc.referenceV,
    value=>{dc.referenceV=value;},{key:'referenceV',path:'referenceV',readOnly:isGround(dc.reference),size:'content'});
   const outputs=dcInput(refs,'Outputs',dc.outputs,value=>{dc.outputs=value;},{key:'outputs',path:'outputs',
    help:tr('点选下方信号或直接输入，只采集这里列出的信号','Pick signals below or type them; only these signals are acquired')});
   outputsPicker(outputs,model.dcOutputs(p,dc),value=>{dc.outputs=value;updateEditorPlan('outputs');});
  }
  // R-20261209-013: pulse Outputs pick which measured quantities are saved; the instrument still
  // measures V and I together. Tokens follow the current pulse terminal.
  function pulseOutputsText(settings,signal){
   const keep=model.pulseOutputQuantities(settings);
   return [...(keep.I?['I'+signal]:[]),...(keep.V?['V'+signal]:[]),...(keep.N?['Index']:[])].join(', ');
  }
  function pulseOutputsField(refs,settings,signal,partner){
   const linked=linkedPulseOutputs(signal,partner);
   if(linked){
    const keep=model.pulseOutputQuantities(settings);
    const initial=linked.format([...(keep.I?['I']:[]),...(keep.V?['V']:[]),...(keep.N?['Index']:[])]);
    const apply=text=>{const picked=linked.parse(text);if(linked.measured(picked))settings.outputs=linked.format(picked);};
    const field=dcInput(refs,'Outputs',initial,apply,{key:'outputs',path:'outputs',
     help:tr('两个 PMU 通道一起采样。电流或电压按两路一组保存；独立 SMU 不属于这个波形。','Both PMU channels acquire together. Save current or voltage for both as a group; an independent SMU is not part of this waveform.')});
    outputsPicker(field,linked.allowed,value=>{apply(value);updateEditorPlan('outputs');},linked.measured,linked);
    return field;
   }
   const allowed=['I'+signal,'V'+signal,'Index'];
   const measured=list=>list.some(name=>name!=='Index');
   const apply=value=>{
    const list=String(value).split(/[\s,，;；]+/).map(token=>allowed.find(a=>a.toLowerCase()===token.toLowerCase())).filter(Boolean);
    if(measured(list))settings.outputs=list.join(', ');
   };
   const field=dcInput(refs,'Outputs',pulseOutputsText(settings,signal),apply,{key:'outputs',path:'outputs',
    help:tr('仪器每个脉冲同时测 V 和 I；这里决定保存哪些，Index 为脉冲序号','The instrument measures V and I in each pulse; choose what is saved. Index is the pulse number')});
   outputsPicker(field,allowed,value=>{apply(value);updateEditorPlan('outputs');},measured);
   return field;
  }
  // R-20261209-012: Outputs lists the allowed signals; a click adds or removes one and the field
  // is rewritten as "Id, Vg" (canonical case, no duplicates). Typing stays possible.
  function outputsPicker(field,allowed,commit,valid=list=>list.length>0,linked=null){
   const input=field?.control;
   if(!input||!allowed.length)return;
   // R-20261211-003: on a touch screen Outputs is filled from the signal picker, never the system keyboard.
   if(touchNumeric)input.inputMode='none';
   const canonical=new Map(allowed.map(name=>[name.toLowerCase(),name]));
   const parse=linked?.parse||(text=>[...new Set(String(text||'').split(/[\s,，;；]+/).filter(Boolean).map(name=>canonical.get(name.toLowerCase())||name))]);
   const write=list=>{if(linked&&!valid(list))list=linked.parse(ws.editorPlan?.draft?.settings?.outputs);
    const next=linked?linked.format(valid(list)?list:['I','V']):list.join(', ');if(input.value!==next){input.value=next;commit(next);}};
   let pop=null,buttons=[];
   const sync=()=>{const list=parse(input.value);for(const [name,button] of buttons)button?.setAttribute?.('aria-pressed',String(list.includes(name)));};
   const open=()=>{
    if(pop||input.readOnly||input.disabled)return;
    const title=tr('可采集信号','Signals');
    pop=popoverWithBody(null,{variant:'picker',title,className:'dkts-axis-picker dkts-outputs-picker',role:'dialog',ariaLabel:title,
     anchor:input,placement:'bottom-start',offset:4,dismissOnOutside:true,onClose:()=>{pop=null;buttons=[];}},{display:'grid',gap:'0px'},{stack:'foreground-picker',compactBody:true});
    const grid=units.layout.create(pop.body,{variant:'identity',className:'dkts-axis-column dkts-outputs-grid'});
    buttons=allowed.map(name=>[name,app.actionPresentation(units.action.create(grid,{id:'outputs-'+name,label:linked?.labels[name]||name,variant:'quiet',direct:true,onInvoke:()=>{
     const list=parse(input.value),index=list.indexOf(name);
     if(index>=0)list.splice(index,1);else list.push(name);
     if(!valid(list))return; // keep at least one measured signal
     write(list);sync();
    }}),'choice-center').element]);
    sync();pop.reposition?.();
   };
   input.setAttribute('aria-haspopup','dialog');
   input.addEventListener?.('focus',open);
   input.addEventListener?.('click',open);
   input.addEventListener?.('input',sync);
   input.addEventListener?.('blur',()=>write(parse(input.value)));
   input.addEventListener?.('keydown',event=>{if(event.key==='Escape')pop?.close();});
  }
  function renderParameterControls(host,p){
   if(p.kind==='dc'||p.kind==='pulse'){renderIvControls(host,p);return;}
   const row=dcLayout(host,'dkts-dc-reference dkts-page-reference');
   row?.setAttribute?.('data-dkts-parameter-controls','true');
   const type=dcLayout(row,'dkts-dc-preset');
   const timing=ws.editorPlan?.draft.settings;
   // R-20261210-029: a time sweep's 类型 picks its method (SMU bias / PMU segments / plan); no separate 方式 control.
   const legacyTime=p.kind==='time'&&model.isLegacyNativeTime(timing);
   if(legacyTime){
    const fixed=timing.mode==='native-fixed';
    const canSwitch=()=>model.legacyTimeShape(timing)&&timing.segments.length===1&&
     timing.events.every(event=>['startS','intervalS','points','averageS'].every(key=>Number(event[key])===Number(timing.events[0][key])));
    dcSelect(type,tr('类型','Type'),timing.mode,[
     {value:'native-fixed',label:tr('旧版固定偏置','Legacy fixed bias')},
     {value:'native-list',label:tr('旧版偏置列表','Legacy bias list')}
    ],value=>{
     if(value===timing.mode||!model.isLegacyNativeTime({mode:value}))return;
     if(!canSwitch()||model.legacyPlanIssue({...p,timing})){redrawDc();return;}
     // Never collapse independent events or discard a second segment.
     // One deliberate clock switch preserves the number of readings.
     if(fixed)timing.segments[0].listPoints=timing.events[0].points;
     else for(const e of timing.events)e.points=timing.segments[0].listPoints;
     timing.mode=value;
     redrawDc();
    },{key:'time-mode',path:'mode',size:'content',disabled:!canSwitch(),help:tr(
     '切换原生模式须只有一段且各信号的等待和点数相同。请核对切换后的等待，再应用。',
     'Switch with one segment and matching signal schedules. Check the new waits before applying.')});
   }
   else if(p.kind==='time')late.renderTimeMode(type,timing,tr('类型','Type'));
   else if(p.kind==='retention'){
    const options=[{value:'scheduled',label:tr('定时读出','Scheduled reads')},{value:'timeline',label:tr('时间测试','Time test')}];
    if(timing.readType==='legacy')options.push({value:'legacy',label:tr('旧版单点读出','Legacy spot read')});
    dcSelect(type,tr('类型','Type'),timing.readType,options,value=>{
     timing.readType=value;
     updateEditorPlan('readType');render();
    },{key:'retention-type',path:'readType',size:'content'});
   }
   else fixedType(type,p);
   const refs=dcLayout(row,'dkts-dc-reference-fields');
   const ground=p.terminals.find(term=>term.resource==='GNDU');
   if(legacyTime){
    dcSelect(refs,'Ref Node',model.timeReference(p,timing),model.timeGroundNodes(p),value=>{timing.reference=value;},
     {key:'reference',path:'reference',size:'content',disabled:!model.legacyTimeShape(timing)});
    dcInput(refs,'Ref (V)','0',null,{readOnly:true,key:'referenceV',size:'content'});
    ws.parameterOutputs=dcInput(refs,'Outputs',timePageOutputs(timing),null,{readOnly:true,key:'outputs',
     help:tr('在「目标」页逐个编辑信号和采集事件。','Edit each signal and schedule on Target.')});
    return;
   }
   if(p.kind==='time'&&timing.mode!==model.TIME_PMU_MODE){
    // R-20261213-007: Ref Node names the terminal only (as on DC pages); the port bar already shows it is on GNDU.
    const options=model.timeGroundNodes(p).map(node=>({value:node,label:node}));
    dcSelect(refs,'Ref Node',model.timeReference(p,timing),options,value=>{timing.reference=value;},
     {key:'reference',path:'reference',size:'content',help:tr('时间扫描以 0 V 为参考，可选 GND 或接到 GNDU 的端子。','Time sweeps use a 0 V reference. Select GND or a terminal mapped to GNDU.')});
   }else{
    dcInput(refs,'Ref Node',ground?ground.logical:'GND',null,{readOnly:true,key:'reference',size:'content'});
   }
   dcInput(refs,'Ref (V)','0',null,{readOnly:true,key:'referenceV',size:'content'});
   const outputs=p.kind==='time'?timePageOutputs(timing):
    p.kind==='retention'?'Vd, Id, R':p.kind==='cv'?'C (F)':p.targets.map(target=>target.name).join(', ');
   if(p.kind==='time'&&timing.mode!==model.TIME_PMU_MODE){
    // R-20261209-012: Outputs and the Target tab edit the same measured signals.
    const allowed=model.visible(p).filter(term=>/^SMU/i.test(term.resource)).flatMap(term=>['I','V'].map(q=>q+term.logical.toLowerCase()));
    const apply=value=>{
     const sig=event=>(event.quantity==='Voltage'?'V':'I')+event.terminal.toLowerCase();
     const list=String(value).split(/[\s,，;；]+/).map(name=>allowed.find(a=>a.toLowerCase()===name.toLowerCase())).filter(Boolean);
     if(!list.length)return;
     const kept=timing.events.filter(event=>list.includes(sig(event)));
     const added=list.filter(name=>!kept.some(event=>sig(event)===name)).map(name=>({...timing.events[0],
      terminal:name.slice(1).toUpperCase(),quantity:name[0]==='V'?'Voltage':'Current'}));
     timing.events=[...kept,...added];
    };
    ws.parameterOutputs=dcInput(refs,'Outputs',outputs,apply,{key:'outputs',path:'events',
     help:tr('点选下方信号或直接输入，只采集这里列出的信号','Pick signals below or type them; only these signals are acquired')});
    outputsPicker(ws.parameterOutputs,allowed,value=>{apply(value);updateEditorPlan('events');});
    return;
   }
   if(p.kind==='time'&&timing.pmu?.biasSteps?.segments?.some(row=>row.measure)){
    ws.parameterOutputs=pulseOutputsField(refs,timing.pmu,timing.pmu.terminal.toLowerCase());
    return;
   }
   ws.parameterOutputs=dcInput(refs,'Outputs',outputs,null,{readOnly:true,key:'outputs',
    help:p.kind==='cv'?tr('仅离线合成电容，未连接 CVU。','Synthetic capacitance only. No CVU connection.'):
     p.kind==='time'?tr('没有测量段时不采集。','Nothing is measured without a measuring segment.'):
     tr('由测试类型的目标决定。','Set by the test type targets.')});
  }
  function dcMeasurementRanges(term,row,segments,terminals,variables,dc){
   if(row.mode==='voltage'){
    if(row.ref!=='GND'&&!terminals.some(t=>t.logical===row.ref&&t.resource==='GNDU'))return null;
    try{
     const vars=Object.fromEntries(variables.map(variable=>[variable.name,Number(variable.value)]));
     const level=value=>model.dcExpression(value,vars,dc.polarity);
     const ends=segment=>segment.method==='constant'?[segment.value]:
      segment.method==='list'?segment.list.split(/[,\n]/):[segment.start,segment.stop];
     // R-20261211-012: a Generator follows k × X + b, so its levels are the X ends through that line.
     const xRow=Object.values(dc.terminals).find(other=>other.role==='X');
     const values=segments.flatMap(segment=>{
      if(segment.method!=='generator')return ends(segment).map(level);
      // A function form (sin(), pow()...) can peak between the X ends: sample it across the X span.
      const xs=(xRow?.segments??[]).flatMap(ends).map(level);
      const lo=Math.min(...xs),hi=Math.max(...xs);
      const evaluate=model.generatorEvaluator(segment.formula,vars,dc.polarity,false);
      return Array.from({length:201},(_,i)=>evaluate(lo+(hi-lo)*i/200,0));
     });
     return currentRanges(term,values);
    }catch{return [];}
   }
   const connection=measurementRuntime.status().connection;
   if(connection.phase!=='connected'||connection.inventoryError)return null;
   const slot=connection.inventory?.slots?.find(item=>item.family==='SMU'&&item.channel===Number(term.resource.slice(3)));
   if(!slot?.physicalIdentityVerified||!slot.ratingsVerified)return null;
   return hardware.getModuleCapability(slot.physicalType)?.electrical?.voltageRanges.map(range=>range.nominalV)??null;
  }
  // R-20261211-012: a Generator terminal follows the X terminal point by point: level = k × X + b.
  // Two boxes, ratio k and offset b, write the expression k*getx()+b. An expression that is not of that form
  // (Psweep getp(), page variables in a product...) keeps its expression box.
  function generatorFormula(ratio,offset){
   const tidy=v=>String(Number(Number(v).toPrecision(12)));
   const b=Number(offset);
   return tidy(ratio)+'*getx()'+(b===0?'':(b<0?'-':'+')+tidy(Math.abs(b)));
  }
  // R-20261211-019: two forms. 线性 writes k*getx()+b from two boxes; 函数 is a free expression of getx()
  // (sin(), exp(), pow()... as in Target), for curves such as 0.5*sin(getx()). An expression that is not a
  // straight line always shows as 函数.
  function generatorFields(fields,segment,{key,index,dc,variables,field,updateRanges,redraw}){
   const vars=Object.fromEntries((variables||[]).map(variable=>[variable.name,Number(variable.value)]));
   const xKey=Object.entries(dc.terminals).find(([,row])=>row.role==='X')?.[0]||'X';
   let affine=null;
   const text=String(segment.formula||'').trim();
   // Only numbers and getx(): variables, scale() and getp() stay in the expression box.
   if(!/[A-Za-z_]/.test(text.replace(/getx\s*\(\s*\)/g,'')))
    try{affine=text?model.dcAffine(text,vars,dc.polarity):{ratio:1,offset:0};}catch{}
   const form=affine&&segment.generatorForm!=='function'?'linear':'function';
   const path=key+'.segments.'+index+'.formula';
   dcSelect(fields,tr('形式','Form'),form,[
    {value:'linear',label:tr('线性 k·X + b','Linear k·X + b')},
    {value:'function',label:tr('函数 f(getx())','Function f(getx())')}],value=>{
     if(value==='linear'){
      // Back to a line: keep the expression if it is one, otherwise start from X itself.
      if(!affine)segment.formula='getx()';
      delete segment.generatorForm;
     }else segment.generatorForm='function';
     updateRanges();redraw?.();
    },{key:'generator-form',path,terminal:key,
     help:tr('线性：'+key+' = k × V('+xKey+') + b。函数：任意含 getx() 的表达式，例如 0.5*sin(getx())、pow(getx(),2)、exp(getx())。',
      'Linear: '+key+' = k × V('+xKey+') + b. Function: any expression of getx(), e.g. 0.5*sin(getx()), pow(getx(),2), exp(getx()).')});
   if(form==='function'){
    field('formula',tr('表达式','Expression'));
    return;
   }
   const help=tr('每个点：'+key+' = k × V('+xKey+') + b。k=1、b=0 与 '+xKey+' 相同；k=−1 反相；k=0.5、b=1 是一半再加 1 V。|k| ≤ 10，|b| ≤ 210 V。',
    'At each point: '+key+' = k × V('+xKey+') + b. k=1, b=0 equals '+xKey+'; k=−1 inverts; k=0.5, b=1 is half plus 1 V. |k| ≤ 10, |b| ≤ 210 V.');
   const write=(name,value)=>{
    const number=Number(value);
    if(String(value).trim()===''||!Number.isFinite(number))return;
    affine={...affine,[name]:number};
    segment.formula=generatorFormula(affine.ratio,affine.offset);
    updateRanges();
   };
   dcInput(fields,tr('比例 k','Ratio k')+' (× '+xKey+')',String(affine.ratio),value=>write('ratio',value),{key:'ratio',path,terminal:key,help});
   dcInput(fields,tr('偏置 b','Offset b')+' (V)',String(affine.offset),value=>write('offset',value),{key:'offset',path,terminal:key,help});
  }
  function renderDcSweep(host,p,s,dc,redraw){
   const terminals=model.dcTerminals(p),smus=terminals.filter(term=>term.resource!=='GNDU');
   const panel=dcPanel(host,tr('输入设置','Input settings'),'dkts-dc-input-panel',{bodyGeometry:{display:'grid'},headerGeometry:{position:'relative'}});
   const rangeUpdates=[];
   const updateRanges=()=>rangeUpdates.forEach(update=>update());
   const affected=p.terminals.filter(term=>term.logical!=='B'&&term.resource!=='None'&&!terminals.includes(term));
   if(affected.length)ctx.status.set(
    affected.map(term=>term.logical+' · '+term.resource).join(' / ')+
    tr('：DC 偏置需使用 SMU 或 GNDU。',': DC bias requires SMU or GNDU.'));
   if(!terminals.length)units.emptyState.create(panel,{message:tr('请先分配 DC 端子。','Assign DC terminals first.')});
   for(const term of terminals){
    const key=term.logical,row=dc.terminals[key],ground=term.resource==='GNDU',root=dc.reference===key;
    const mode=ground?'common':root?'voltage':row.mode;
    const role=root||ground?'CONDITION':row.role;
    const {band,identity,settings,modeFields,segments}=terminalInputRow(panel,key,term.resource);
    band?.setAttribute?.('data-dkts-dc-terminal',key);
    const segmentList=root||ground?[{method:'constant',value:ground?'0':dc.referenceV}]:row.segments;
    const unit=mode==='current'?'A':'V';
    const methods=model.dcMethods(role).map(value=>({value,label:model.DC_METHODS[value]}));
    const availableRefs=mode==='current'||root||ground?[]:terminals.filter(other=>
     other.logical!==key&&(other.resource==='GNDU'||dc.terminals[other.logical].mode==='voltage'));
    dcSelect(identity,tr('参考','Ref'),ground||root?'GND':row.ref,['GND',...availableRefs.map(term=>term.logical)],
     value=>{row.ref=value;},{key:'ref',path:key+'.ref',terminal:key,disabled:ground||root||mode==='current'});
    dcSelect(modeFields,tr('模式','Mode'),mode,ground?[{value:'common',label:'Common'}]:
     [{value:'voltage',label:'Voltage'},{value:'current',label:'Current'}],value=>{
      if(row.mode!==value)for(const segment of row.segments)segment.range='auto';
      row.mode=value;
      if(value==='current')row.ref='GND';
      redraw();
     },{key:'mode',path:key+'.mode',terminal:key,disabled:ground||root});
    const roles=[{value:'CONDITION',label:'Condition'},{value:'X',label:'Xsweep'},{value:'P',label:'Psweep'}];
    dcSelect(modeFields,false,role,roles.filter(option=>option.value===role||
     (option.value==='CONDITION'?row.segments.length===1:
      !smus.some(other=>other.logical!==key&&dc.terminals[other.logical].role===option.value))),
     value=>{
      row.role=value;
      for(const segment of row.segments)
       if(!model.dcMethods(value).includes(segment.method))segment.method=value==='CONDITION'?'constant':'step';
      redraw();
     },{key:'role',path:key+'.role',ariaLabel:key+' '+tr('扫描角色','Scan role'),disabled:ground||root});
    const firstMethod=segmentList[0].method;
    const mixed=segmentList.some(segment=>segment.method!==firstMethod);
    const sharedMethod=mixed?'mixed':firstMethod;
    if(mixed)methods.unshift({value:'mixed',label:tr('请选择统一方法','Choose a shared method')});
    dcSelect(settings,tr('方法','Method'),sharedMethod,methods,value=>{
     if(value==='mixed')return;
     for(const segment of row.segments)segment.method=value;
     redraw();
    },{key:'method',path:key+'.method',terminal:key,disabled:ground||root});
    // R-20261209-004/006: one segment in, the return sweep is generated (KXCI has no dual-sweep flag),
    // for the Xsweep and the Psweep alike.
    if((role==='X'||role==='P')&&!ground&&!root){
     const key=role==='X'?'direction':'directionP';
     // R-20261209-027: dual sweep only for a single segment; with more segments it is greyed out and ignored.
     const multi=row.segments.length>1;
     dualSweepBox(settings,{value:dc.strategy[key],path:key,disabled:multi,
      blockedTip:multi?tr('多段扫描不做双向扫描或正负循环；只有单段扫描可以选择。','Multi-segment sweeps do not turn back; only a single segment can.'):'',
      onChange:next=>{dc.strategy[key]=next;redraw();}});
    }
    const segmentInputs=[];
    for(const [index,segment] of segmentList.entries()){
     const inputs=segmentInputs[index]={};
     const line=dcLayout(segments,'dkts-dc-primary');
     line?.setAttribute?.('data-dkts-dc-primary',String(index+1));
     if(mixed)line?.setAttribute?.('data-dkds-tooltip',tr('第 ','Segment ')+(index+1)+' · '+model.DC_METHODS[segment.method]);
     const fields=dcLayout(line,'dkts-dc-segment-fields');
     // R-20261209-004: Step follows the Start→Stop direction; the next segment starts where this one stops.
     const orient=(target,targetInputs)=>{
      if(target.method!=='step')return;
      const step=segmentStepFor(target.start,target.stop,target.step);
      if(step===null)return;
      target.step=step;
      if(targetInputs?.step)targetInputs.step.value=step;
     };
     const field=(name,label)=>{const made=dcInput(fields,label,segment[name],value=>{
      if(root&&name==='value')dc.referenceV=value;
      else{
       const before=segment[name];
       segment[name]=value;
       if(name==='start'||name==='stop')orient(segment,inputs);
       const next=row.segments[index+1];
       if(name==='stop'&&next&&next.start===before&&!root&&!ground){
        next.start=value;
        if(segmentInputs[index+1]?.start)segmentInputs[index+1].start.value=value;
        orient(next,segmentInputs[index+1]);
       }
      }
      updateRanges();
     },{key:name,path:root&&!ground?'referenceV':key+'.segments.'+index+'.'+name,terminal:key,readOnly:ground,help:name==='formula'?
      tr('支持页面变量、scale()、getx() 及有 Psweep 时的 getp()。',
       'Supports Page Var, scale(), getx(), and getp() when a Psweep exists.'):undefined});inputs[name]=made?.control;return made;};
     if(segment.method==='constant')field('value',tr('设定值','Value')+' ('+unit+')');
     else if(segment.method==='list')field('list','List ('+unit+')');
     else if(segment.method==='generator')generatorFields(fields,segment,{key,index,dc,variables:p.variables,field,updateRanges,redraw});
     else{
      field('start','Start ('+unit+')');
      field('stop','Stop ('+unit+')');
      if(segment.method==='step')field('step','Step ('+unit+')');
      else field('points','Points');
     }
     // R-20261211-012: in point by point every read terminal picks its range here, a fixed level or Generator too.
     // Optimized sets the lowest range of each terminal in the Limits table.
     if(dc.preset==='point-by-point'&&!ground&&!root){
      const options=()=>rangeChoices(dcMeasurementRanges({...term,sourceMode:mode},row,[segment],terminals,p.variables,dc),segment.range,{unit:measurementUnit});
      const measurementUnit=mode==='voltage'?'A':'V';
      const field=dcSelect(fields,tr('测量量程','Meas. range')+' ('+measurementUnit+')',segment.range,options().choices,
       value=>{segment.range=value;redraw();},{key:'range',path:key+'.segments.'+index+'.range',terminal:key,
        help:tr('仪器读数用的档位。Auto 由仪器按读数换档；固定档读数更稳但能读到的最大值就是档位满量程。限流在下方 Limits 设置；固定档段的限流按本段量程自动取较小值。',
         'Range used for readings. Auto lets the instrument change range; a fixed range reads steadier but cannot exceed its full scale. Set the compliance in Limits below; a fixed-range segment uses the smaller of the compliance and its range.')+' '+options().help});
      rangeUpdates.push(()=>field.setOptions(options().choices,{value:segment.range}));
     }
     if(role!=='CONDITION')sweepSegmentActions(line,{removeId:'dc-remove-'+key+'-'+index,addId:'dc-add-'+key,index,rows:row.segments.length,editable:!mixed,
      remove:()=>{row.segments.splice(index,1);redraw();},
      add:()=>{
       row.segments=insertSweepSegment(row.segments,index);
       redraw();
       focusParameter(key+'.segments.'+(index+1)+'.stop');
      }});
    }
   }
   const bottom=dcLayout(host,'dkts-dc-bottom');
   const limitColumns=[[tr('限流 I (A)','Limit I (A)'),'limitI'],[tr('限压 V (V)','Limit V (V)'),'limitV']];
   if(dc.preset==='optimized')limitColumns.push([tr('最低电流量程 (A)','Min. current range (A)'),'minimumRangeA',tr(
    '仪器自动换档，这里只限定最低降到哪一档。Auto 为仪器默认：有前置放大器 1 nA，无前置放大器 100 nA。测 pA 级电流：设为 1p–100p（需前置放大器），档越低越慢；或改用逐点模式，在扫描段量程选固定档。',
    'The instrument autoranges; this only sets the lowest range it may use. Auto is the instrument default: 1 nA with a preamplifier, 100 nA without. For pA currents set 1p–100p (needs a preamplifier); lower ranges are slower. Or use Point By Point with a fixed segment range.')]);
   renderDcLimitTable(bottom,terminals,limitColumns,(line,term,[label,key])=>{
    const {logical,resource}=term,row=dc.terminals[logical],ground=resource==='GNDU';
    if(key==='minimumRangeA'){
     if(ground||row.mode!=='voltage'){
      units.note.create(line,{variant:'meta',text:'—'});
      return;
     }
     const settings=()=>rangeChoices(dcMeasurementRanges({...term,sourceMode:'voltage'},row,
      row.segments,terminals,p.variables,dc),row.minimumRangeA||'auto');
     const view=settings(),help=tr('仪器在该档及以上自动选择电流量程。','The instrument autoranges at or above this current range.');
     const control=dcSelect(line,false,row.minimumRangeA||'auto',view.choices,value=>{row.minimumRangeA=value;},
      {key,path:logical+'.'+key,ariaLabel:logical+' '+label,help:help+' '+view.help});
     rangeUpdates.push(()=>control.setOptions(settings().choices,{value:row.minimumRangeA||'auto'}));
     return;
    }
    // A voltage source is limited by current and a current source by voltage; the other value has no effect.
    const unused=ground||(key==='limitV'?row.mode==='voltage':row.mode==='current');
    if(unused&&!ground){units.note.create(line,{variant:'meta',className:'dkts-dc-limit-unused',text:'—'})
     ?.setAttribute?.('data-dkds-tooltip',row.mode==='voltage'?tr('电压源只需限流 I。','A voltage source only needs Limit I.'):tr('电流源只需限压 V。','A current source only needs Limit V.'));return;}
    dcInput(line,false,ground?'':row[key],value=>{row[key]=value;},
     {key,path:logical+'.'+key,terminal:logical+' '+label,readOnly:ground,placeholder:ground?'—':undefined,
      help:key==='limitI'?tr('Compliance：SMU 输出电流到这个值就不再增大（电压会被压低），读数标 C。','Compliance: the SMU stops the current from rising past this value (its voltage is lowered); readings are flagged C.'):
       tr('Compliance：电流源两端电压到这个值就不再增大。','Compliance: the current source stops its voltage from rising past this value.')});
   });
   renderVariablesPanel(bottom,p,'fill',{padding:'8px 10px'});
   renderDcSpecs(bottom,p,s.specs.filter(spec=>spec.deviceId===s.activeDeviceId));
  }
  function renderDcLimitTable(host,terminals,columns,renderCell,bodyGeometry={}){
   const limits=dcPanel(host,t('Limits'),'dkts-dc-limits',{sizing:'fill',bodyGeometry:{alignContent:'start',padding:'8px 10px',...bodyGeometry}});
   limits.classList?.toggle('dkts-dc-limit-single',columns.length===1);
   limits.classList?.toggle('dkts-dc-limit-with-range',columns.length===3);
   const head=dcLayout(limits,'dkts-dc-limit-row');
   units.note.create(head,{variant:'meta',text:'Node'});
   for(const [label,,help] of columns){
    const note=units.note.create(head,{variant:'meta',text:label});
    if(help)timeHelp(note,label.replace(/ \(A\)$/,''),help);
   }
   for(const terminal of terminals){
    const line=dcLayout(limits,'dkts-dc-limit-row');
    units.note.create(line,{variant:'meta',text:terminal.logical});
    for(const column of columns)renderCell(line,terminal,column);
   }
   return limits;
  }
  function renderDcSpecs(host,p,available){
   const panel=dcPanel(host,t('Associate Spec'),'dkts-dc-specs',{sizing:'fill',bodyGeometry:{alignContent:'start',padding:'8px 10px'},actions:[{
    id:'dc-add-spec',label:'＋',title:t('新建并关联规格'),variant:'quiet',
    onInvoke:()=>commitTransaction(()=>model.addSpec(state()))
   }]});
   const associated=p.dc.specIds;
   const unselected=available.filter(spec=>!associated.includes(spec.id));
   if(unselected.length)dcSelect(panel,tr('添加已有规格','Add existing spec'),'',[
    {value:'',label:tr('选择规格','Select spec')},...unselected.map(spec=>({value:spec.id,label:spec.name}))
   ],value=>{if(value)commitTransaction(()=>model.associateSpec(state(),value));},{key:'associateSpec'});
   if(!associated.length)units.emptyState.create(panel,{message:tr('尚未关联规格。','No associated specs.')});
   for(const id of associated){
    const row=dcLayout(panel,'dkts-dc-spec-row');
    units.note.create(row,{variant:'meta',text:available.find(spec=>spec.id===id)?.name||id});
    units.action.create(row,{id:'dc-remove-'+id,label:'−',title:tr('解除关联','Remove association'),
     variant:'quiet',onInvoke:()=>commitTransaction(()=>model.removeDcSpec(state(),id))});
   }
  }
  function renderDcTarget(host,p,dc){
   const formula=dcPanel(host,tr('公式','Formula'),'dkts-dc-target',{bodyGeometry:{padding:'8px 10px'}});
   dcInput(formula,tr('目标公式','Target formula'),dc.target.formula,value=>{dc.target.formula=value;},
    {key:'formula',path:'target.formula',kind:'textarea'});
   const bottom=dcLayout(host,'dkts-dc-bottom');
   const plot=dcPanel(bottom,tr('绘图','Plot'),'dkts-dc-plot',{bodyGeometry:{alignContent:'start',padding:'8px 10px'}});
   for(const key of ['x','y'])dcInput(plot,key.toUpperCase(),dc.target[key],value=>{dc.target[key]=value;},{key:'plot-'+key,path:'target.'+key});
   for(const key of ['h','p'])dcInput(plot,key.toUpperCase(),dc.target[key],value=>{dc.target[key]=value;},{key:'plot-'+key,path:'target.'+key,help:key==='p'?tr('Psweep 设定值，以逗号分隔','Comma-separated Psweep source levels'):tr('第二输出表达式，在独立 Target H 图窗显示','Secondary expression shown in a Target H plot frame')});
   renderVariablesPanel(bottom,p,'content',{padding:'8px 10px'});
   const quoted=dcPanel(bottom,'Quote Var','dkts-dc-quote',{bodyGeometry:{alignContent:'start',padding:'8px 10px'}});
   for(const signal of dc.outputs.trim().split(/[\s,]+/).filter(Boolean))
    units.note.create(quoted,{variant:'meta',text:signal+' · '+tr('输出','Output')});
   for(const {logical} of model.dcTerminals(p)){
    const {role}=dc.terminals[logical];
    units.note.create(quoted,{variant:'meta',text:logical+' · '+({X:'Xsweep',P:'Psweep',CONDITION:'Condition'}[role])});
   }
  }
  function renderDcStrategy(host,dc,redraw){
   const panel=dcPanel(host,tr('测量策略','Measurement strategy'),'dkts-dc-strategy',{bodyGeometry:{padding:'8px 10px'}});
   const row=dcLayout(panel,'dkts-dc-strategy-fields'),settings=dc.strategy;
   dcSelect(row,tr('设置','Setting'),settings.mode,[{value:'global',label:'Global Setting'},
    {value:'local',label:'Local Setting'}],value=>{settings.mode=value;redraw();},{key:'strategy'});
   if(settings.mode==='local'){
    const speeds=[{value:'fast',label:tr('快速','Fast')},{value:'normal',label:tr('标准','Normal')},{value:'quiet',label:tr('低噪声','Quiet')}];
    if(settings.integrationPreset==='legacy')speeds.push({value:'legacy',label:tr('旧积分设置 · ','Legacy integration · ')+settings.integration+' s'});
    dcSelect(row,tr('测量速度','Measurement speed'),settings.integrationPreset||'normal',speeds,
     value=>{settings.integrationPreset=value;if(value!=='legacy')settings.integration='';redraw();},{key:'integration',path:'integration'});
    dcInput(row,tr('延迟时间 (s)','Delay time (s)'),settings.delay,
     value=>{settings.delay=value;},{key:'delay',path:'delay'});
   }
   if(dc.preset==='optimized'||dc.preset==='point-by-point'){
    dcInput(row,tr('首点保持 (s)','Hold time (s)'),settings.hold,value=>{settings.hold=value;},
     {key:'hold',path:'hold'});
   }
   {
    dcSelect(row,tr('超限处理','On limit'),settings.onLimit,[
     {value:'skip',label:tr('继续（默认）','Continue (default)')},
     {value:'stop',label:tr('停止本测试','Stop this test')}
    ],value=>{settings.onLimit=value;settings.limitPolicy=3;},{key:'onLimit',path:'onLimit',help:tr('继续：每个点照设置加电压，SMU 自己把电流钳在限流值，数据如实记录读到的值。停止：碰到限流就结束本测试。','Continue: every level is applied as set; the SMU clamps current at the limit and the readings are recorded as measured. Stop: the test ends at compliance.')});
    // R-20261209-006: compliance points are not flagged unless asked for.
    dcSelect(row,tr('限流点标记','Compliance flag'),settings.markCompliance?'mark':'off',[
     {value:'off',label:tr('不标记（默认）','Off (default)')},
     {value:'mark',label:tr('标记为 C','Flag as C')}
    ],value=>{settings.markCompliance=value==='mark';},{key:'markCompliance',path:'markCompliance',help:tr('标记为 C：数据表加「触及限流标记」和各端口状态列，限流点另读一次实际电压，结束时报告限流点数。','Flag as C: the table gains the compliance flag and per-port status columns, compliance points get an extra voltage read, and the run reports how many points hit compliance.')});
   }
  }
  // R-20261212-010: the stress of a stress–measure test. The measurement is the DC sweep on the Sweep tab; here
  // are the bias held between measurements and the cumulative stress times at which it measures.
  function stressDraft(p){
   if(!stressDrafts.has(p.id))stressDrafts.set(p.id,JSON.parse(JSON.stringify(p.stress)));
   return stressDrafts.get(p.id);
  }
  function commitStress(p,draft){
   const s=state(),page=s.pages.find(row=>row.id===p.id);
   if(!page?.stress)return;
   try{
    model.stressCheck(page,draft);
    if(JSON.stringify(page.stress)!==JSON.stringify(draft))late.saveProject(model.editStress(s,p.id,draft));
   }catch{}
   late.refreshParameterIssue(page);
  }
  function renderDcStress(host,p){
   const draft=stressDraft(p),change=(apply,redraw=false)=>value=>{
    apply(value);commitStress(p,draft);
    if(redraw){const offset=ws.parameters.scrollTop;render();ws.parameters.scrollTop=offset;}
   };
   const smus=model.dcTerminals(p).filter(term=>/^SMU[1-8]$/.test(term.resource)&&term.logical!=='B').map(term=>term.logical);
   const bias=dcPanel(host,tr('应力偏置','Stress bias'),'dkts-dc-strategy dkts-stress-bias',{bodyGeometry:{padding:'8px 10px'}});
   const biasRow=dcLayout(bias,'dkts-dc-strategy-fields');
   for(const key of ['G','D','S'])
    // R-20261213-007: the stress bias labels read like the time-table columns (G · 栅极 (V)).
    dcInput(biasRow,key+' · '+t(app.logicalNames[key])+' (V)',draft.bias[key],change(value=>{draft.bias[key]=value;}),
     {key:'value',path:'stress.bias.'+key,terminal:key,readOnly:!smus.includes(key)&&Number(draft.bias[key])===0});
   dcInput(biasRow,tr('限流 (A)','Compliance (A)'),draft.limitA,change(value=>{draft.limitA=value;}),{key:'limitI',path:'stress.limitA'});
   dcSelect(biasRow,tr('监测','Monitor'),draft.monitor,smus.map(key=>({value:key,label:'I'+key.toLowerCase()})),
    change(value=>{draft.monitor=value;}),{key:'monitor',path:'stress.monitor'});
   dcInput(biasRow,tr('每段监测点数','Readings per stress'),draft.monitorPoints,change(value=>{draft.monitorPoints=value;}),
    {key:'points',path:'stress.monitorPoints'});
   const times=dcPanel(host,tr('测量时刻','Measure at'),'dkts-dc-strategy dkts-stress-times',{bodyGeometry:{padding:'8px 10px'}});
   const timeRow=dcLayout(times,'dkts-dc-strategy-fields');
   dcSelect(timeRow,tr('初始测量','Initial measurement'),draft.initial,[{value:'on',label:tr('应力前测一次','Before stress')},{value:'off',label:tr('不测','Off')}],
    change(value=>{draft.initial=value;}),{key:'initial',path:'stress.initial'});
   dcInput(timeRow,tr('首次累计应力 (s)','First stress (s)'),draft.firstS,change(value=>{draft.firstS=value;}),{key:'start',path:'stress.firstS'});
   dcInput(timeRow,tr('末次累计应力 (s)','Last stress (s)'),draft.lastS,change(value=>{draft.lastS=value;}),{key:'stop',path:'stress.lastS'});
   dcInput(timeRow,tr('测量次数','Measurements'),draft.points,change(value=>{draft.points=value;}),{key:'points',path:'stress.points',
    help:tr('每次应力结束先关闭输出再测量，应力与测量之间有毫秒到秒级的间隙。','Outputs close after each stress before the measurement, leaving a gap of milliseconds to seconds.')});
   dcSelect(timeRow,tr('间隔','Spacing'),draft.spacing,[{value:'log',label:tr('对数','Log')},{value:'linear',label:tr('线性','Linear')}],
    change(value=>{draft.spacing=value;}),{key:'spacing',path:'stress.spacing'});
  }
  function renderDc(host,p,s){
   const dc=ws.editorPlan.draft.settings;
   const surface=dcLayout(host,'dkts-dc-editor');
   surface?.setAttribute?.('data-dkts-dc-editor',ws.editorSection);
   if(ws.editorSection==='sweep')renderDcSweep(surface,p,s,dc,redrawDc);
   else if(ws.editorSection==='stress'&&p.stress)renderDcStress(surface,p);
   else if(ws.editorSection==='target')renderDcTarget(surface,p,dc);
   else renderDcStrategy(surface,dc,redrawDc);
  }

 }
 window.DKDSPluginModules.define('com.dkts.keithley-4200','dcPanel',Object.freeze({attach,linkedPulseOutputs,measuredPulsePartner}),{replace:true});
})();

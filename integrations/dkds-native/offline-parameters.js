// Typed offline projection of the same page models as the 4200 editor.
// Not a second executor. Stored decimal text is returned verbatim alongside
// the typed edit value. Only the project transaction writes a validated page.
(()=>{
 'use strict';
 const OWNER='com.dkts.keithley-4200';
 const capabilities=()=>window.DKDSPluginModules.require(OWNER,'dkts-capabilities');
 const copy=v=>JSON.parse(JSON.stringify(v));
 const read=(obj,path)=>path.split('.').reduce((o,k)=>o?.[k],obj);
 const get=(path,...choices)=>choices.length===1?{path,equals:choices[0]}:{path,oneOf:choices};
 const not=(path,equals)=>({path,not:equals});
 const and=(...all)=>({all:all.filter(Boolean)});
 const active=(page,rule)=>{
  if(!rule)return true;
  if(rule.all)return rule.all.every(r=>active(page,r));
  const value=read(page,rule.path);
  if(rule.oneOf)return rule.oneOf.includes(value);
  if('not' in rule)return value!==rule.not;
  return value===rule.equals;
 };
 const issue=(code,path,reason,suggestion='请按 dkts_offline_page_get 的当前类型、单位、依赖和范围修改')=>({code,path,reason,suggestion});
 const reject=(code,path,reason)=>{throw Object.assign(Error(reason),{issue:issue(code,path,reason)});};
 const UNITS=['V','A','s','ms','µs','Hz','Ω','µm²','nm','%','count'];
 const bound=(min,max)=>({min,max});
 const modes=['voltage','current'],signal=['Current','Voltage'],roles=['CONDITION','X','P'];
 const onOff=['off','on'],spacing=['log','linear'],automatic={allow:['auto']};
 const optional={allow:['']},positive={exclusiveMin:true};
 const available=page=>page.terminals.filter(t=>/^SMU[1-9]$/.test(t.resource)).map(t=>t.logical);
 const storage=(f,value)=>f.storageType==='string'?String(value):value;
 function typed(f,value){
  if(f.allow?.includes(value)||f.type==='string'||f.type==='boolean')return value;
  const n=Number(value);
  return String(value).trim()!==''&&Number.isFinite(n)?n:value;
 }
 // Only paths produced below can reach a setter, never a caller-supplied
 // path. Structural controls have no corresponding writable array/object.
 function fieldsFor(model,page){
  const template=model.templateOf(page);
  const timeline=model.isMixedTimelineTemplate(template);
  if(!timeline&&!model.KINDS.some(k=>k.id===template&&k.id!=='iv'))return null;
  // Every form of the pulse timing test starts from the same pulse settings.
  const defaults=model.add(model.initial(),timeline&&page.kind==='pulse'?'pmu-smu-hybrid':template).pages.at(-1),fields=new Map();
  const emit=(path,type,unit,options={})=>{
   const {fallback='',initial=read(defaults,path)??fallback,value=read(page,path)??fallback,...properties}=options;
   const f={path,type,unit,min:null,max:null,enum:null,dependency:null,default:initial,value,
    storageType:type==='boolean'?'boolean':'string',...properties};
   f.inputValue=typed(f,value);
   f.active=active(page,f.dependency);
   if(path.startsWith('timing.arb.')&&(page.timing?.peLoop||page.timing?.pund)){
    f.derived=true;
    f.rule=[f.rule,'Custom table override. Edit separately from preset fields.'].filter(Boolean).join(' ');
   }
   fields.set(path,f);
  };
  const num=(path,unit,min=null,max=null,options)=>emit(path,'number',unit,{...bound(min,max),...options});
  const int=(path,unit,min,max,options)=>emit(path,'integer',unit,{...bound(min,max),...options});
  const count=(path,min,max,options)=>int(path,'count',min,max,options);
  const text=(path,maxLength,options)=>emit(path,'string',null,{maxLength,...options});
  const select=(path,choices,options)=>emit(path,'string',null,{enum:choices,...options});
  const flag=(path,options)=>emit(path,'boolean',null,{enum:[true,false],...options});
  const range=(path,unit,max,options)=>num(path,unit,0,max,{...positive,...automatic,fallback:'auto',...options});
  const length=(path,min,max,options)=>count(path+'.length',min,max,{structural:true,storageType:'number',
   fallback:0,rule:'Resize the editor rows; indexed fields can be supplied in the same edit.',...options});
  const toggle=(path,options)=>flag(path+'.enabled',{structural:true,value:!!read(page,path),initial:!!read(defaults,path),...options});
  const api={model,page,template,defaults,num,int,count,text,select,flag,range,length,toggle};
  if(page.dc)dcFields(api);
  if(page.stress)stressFields(api);
  if(page.kind==='cv')scanFields(api);
  if(page.kind==='time')timeFields(api);
  if(page.kind==='retention')retentionFields(api);
  if(page.kind==='pulse')pulseFields(api);
  // Page variables are inputs to the native expression interpreter; their
  // names/units, unlike IDs and resources, belong to the page itself.
  length('variables',0,32);
  for(const [i,row] of page.variables.entries()){
   const p='variables.'+i+'.';
   text(p+'name',32,{rule:'Unique identifier [A-Za-z][A-Za-z0-9_]*'});
   text(p+'unit',12);
   num(p+'value',row.unit||null);
  }
  return fields;
 }
 function dcFields({model,page,num,count,text,select,range,length,flag}){
  const dc=page.dc,terms=model.dcTerminals(page),smus=terms.filter(t=>t.resource!=='GNDU').map(t=>t.logical);
  const refs=['GND',...terms.filter(t=>t.resource==='GNDU'||dc.terminals[t.logical].mode==='voltage').map(t=>t.logical)];
  const local=get('dc.strategy.mode','local'),point=get('dc.preset','point-by-point');
  select('dc.preset',model.DC_PRESETS,{rule:'Swaps the two independent saved settings, as in the editor.'});
  count('sweep.loops',1,10000,{rule:'Page cycles, separate from the enclosing routine loops.'});
  select('dc.polarity',['NMOS','PMOS','Other']);
  text('dc.group',64);
  select('dc.reference',refs.filter(k=>!smus.includes(k)||dc.terminals[k].role==='CONDITION'));
  num('dc.referenceV','V',-210,210,{dependency:get('dc.reference',...smus),expression:true});
  text('dc.outputs',128,{choices:model.dcOutputs(page),rule:'Comma-separated, distinct signals from mapped SMUs.'});
  for(const key of ['formula','x','y','h','p'])text('dc.target.'+key,key==='formula'?4096:256);
  select('dc.strategy.mode',['global','local']);
  select('dc.strategy.integrationPreset',dc.strategy.integrationPreset==='legacy'?['fast','normal','quiet','legacy']:['fast','normal','quiet'],{dependency:local});
  num('dc.strategy.delay','s',0,6.553,{dependency:local,...optional});
  num('dc.strategy.hold','s',0,655.3,optional);
  select('dc.strategy.onLimit',['skip','stop']);
  flag('dc.strategy.markCompliance');
  for(const k of smus){
   const row=dc.terminals[k],p='dc.terminals.'+k+'.',current=row.mode==='current';
   const unit=current?'A':'V',abs=current?1.05:210;
   const free=not('dc.reference',k),voltage=get(p+'mode','voltage'),condition=get(p+'role','CONDITION');
   const swept=get(p+'role','X','P');
   select(p+'mode',modes,{dependency:free});
   select(p+'role',roles,{dependency:free,rule:'Exactly one X and at most one P. Change the pair in one transaction.'});
   select(p+'ref',refs.filter(ref=>ref!==k),{dependency:and(free,voltage)});
   num(p+'limitI','A',0,1.05,{...positive,dependency:voltage,rule:'|V| > 21 V requires limitI ≤ 0.105 A'});
   num(p+'limitV','V',0,210,{...positive,dependency:get(p+'mode','current'),rule:'|I| > 0.105 A requires limitV ≤ 21 V'});
   range(p+'minimumRangeA','A',1.05,{dependency:and(voltage,get('dc.preset','optimized'))});
   length(p+'segments',1,16,{dependency:and(free,swept)});
   if(row.role!=='CONDITION')select('dc.strategy.direction'+(row.role==='P'?'P':''),model.SWEEP_DIRECTIONS,
    {dependency:get(p+'segments.length',1)});
   for(const [i] of row.segments.entries()){
    const seg=p+'segments.'+i+'.',method=seg+'method';
    select(method,model.dcMethods(row.role),{dependency:free,rule:'One method shared by all segments of this terminal.'});
    const level=(key,dep,options)=>num(seg+key,unit,-abs,abs,{expression:true,dependency:and(free,dep),...options});
    level('value',and(condition,get(method,'constant')));
    text(seg+'formula',256,{dependency:and(free,get(method,'generator')),rule:'Native generator expression: getx(), getp() if P is enabled.'});
    text(seg+'list',2048,{dependency:and(free,get(method,'list')),unit,rule:'Comma-separated or newline-separated source levels or variable expressions.'});
    for(const key of ['start','stop'])level(key,get(method,'step','points','log'));
    num(seg+'step',unit,-2*abs,2*abs,{expression:true,dependency:get(method,'step'),rule:'Signed step toward Stop; at most 4096 points.'});
    const byPoints=row.segments[i].method==='log'?'log':'points';
    count(seg+'points',2,4096,{expression:true,dependency:get(method,byPoints)});
    range(seg+'range',current?'V':'A',current?200:1,{dependency:point});
   }
  }
 }
 function stressFields({page,num,count,select}){
  const keys=available(page).filter(k=>k!=='B');
  for(const k of keys)num('stress.bias.'+k,'V',-210,210);
  num('stress.limitA','A',0,0.1,positive);
  num('stress.firstS','s',0.01,230400);
  num('stress.lastS','s',0.01,230400,{rule:'At least firstS; cumulative stress at most 64 h.'});
  count('stress.points',1,64);
  select('stress.spacing',spacing);
  select('stress.initial',onOff);
  select('stress.monitor',keys);
  count('stress.monitorPoints',1,4096);
 }
 function terminalFields({page,num,select},index,mode,withAxis=true){
  const p='terminals.'+index+'.',unit=mode==='current'?'V':'A',max=unit==='V'?210:1.05;
  if(withAxis){
   select(p+'sourceMode',modes);
   select(p+'role',roles);
   num(p+'bias',unit==='V'?'A':'V',-(unit==='V'?1.05:210),unit==='V'?1.05:210,{dependency:get(p+'role','CONDITION')});
  }
  select(p+'complianceMode',['follow-range','custom']);
  num(p+'compliance',unit,0,max,{...positive,dependency:get(p+'complianceMode','custom')});
  select(p+'rangeMode',mode==='voltage'?['auto','minimum','limited-auto','fixed']:['auto','fixed']);
  num(p+'rangeValue',unit,0,max,{...positive,dependency:not(p+'rangeMode','auto')});
 }
 function scanFields(api){
  const {page,num,select,text,count,length,range,flag}=api;
  const speeds=['Fast','Normal','Quiet'],outer=get('sweep.pEnabled',true);
  select('sweep.mode',['linear','bidirectional','hysteresis'],{rule:'Mode is metadata. Add an explicit reverse segment for a return sweep.'});
  select('sweep.speed',speeds);
  num('sweep.pointDelay','ms',0,6553);
  count('sweep.loops',1,10000);
  count('sweep.xRepeats',1,10000);
  flag('sweep.pEnabled');
  count('sweep.pRepeats',1,10000,{dependency:outer});
  const keys=available(page);
  page.terminals.forEach((t,i)=>{if(keys.includes(t.logical))terminalFields(api,i,t.sourceMode);});
  for(const axis of ['X','P']){
   const p=axis==='X'?'sweep.xSegments':'sweep.pSegments',dependency=axis==='P'?outer:null;
   const current=page.terminals.find(t=>t.role===axis&&keys.includes(t.logical))?.sourceMode==='current';
   const abs=current?1.05:210,unit=current?'A':'V';
   length(p,1,64,{dependency});
   page.sweep[axis==='X'?'xSegments':'pSegments'].forEach((s,i)=>{
    const prefix=p+'.'+i+'.';
    for(const k of i?['stop','step']:['start','stop','step'])num(prefix+k,unit,k==='step'?-2*abs:-abs,k==='step'?2*abs:abs,{dependency});
    num(prefix+'delayMs','ms',0,6553,{dependency});
    select(prefix+'speed',speeds,{dependency});
    range(prefix+'range',current?'V':'A',current?210:1.05,{dependency});
   });
  }
  length('targets',1,16);
  for(const [i,t] of page.targets.entries()){
   const p='targets.'+i+'.';
   text(p+'name',32);
   select(p+'logical',keys);
   select(p+'quantity',signal);
   range(p+'range',t.quantity==='Current'?'A':'V',t.quantity==='Current'?1.05:210);
  }
 }

 function timeFields(api){
  const {model,page,num,select,text,length,count,range}=api,t=page.timing;
  if(page.template==='smu-list-pulse'){
   const native=t.listEngine!=='timed',mapped=available(page),selected=t.listTable===true?model.smuListMembers(page):[t.listMaster,...(t.listFollowers||[])];
   const keys=selected.filter(k=>mapped.includes(k)&&page.terminals.some(term=>term.logical===k&&/^SMU[1-8]$/.test(term.resource)));
   count('timing.cycles',1,10000);
   select('timing.integrationPreset',Object.keys(model.SMU_INTEGRATION_PLC));
   if(native)num('timing.listDelayMs','ms',0,6553,{rule:'Common instrument settling per list step. Not a physical pulse width.'});
   else num('timing.sampleStepS','s',0.001,3600,{rule:'Outputs change and are read one after another. 3600 reads once a step.'});
   // Terminals follow the port mapping of the project.
   if(t.listTable===true)length('timing.segments',1,64,{rule:'One row per step. New rows repeat the last one.'});
   for(const k of keys){
    const mode='timing.sourceModes.'+k;
    if(t.sourceModes[k]==='current')num('timing.voltageLimitsV.'+k,'V',0,210,{...positive});
    for(const [i] of t.segments.entries()){
     const prefix='timing.segments.'+i+'.';
     if(!native&&k===keys[0])num(prefix+'durationS','s',0.001,3600,{rule:'Whole milliseconds; includes the output change and the readings.'});
     if(k===keys[0]&&t.segments[i].read!==undefined)text(prefix+'read',64,{rule:'Signals to read in this step, comma-separated: '+model.readChoices(keys).join(', ')+'. Empty only holds the level.'});
     num(prefix+'bias.'+k,'V',-210,210,{dependency:get(mode,'voltage')});
     num(prefix+'currentBias.'+k,'A',-1.05,1.05,{dependency:get(mode,'current')});
    }
   }
   return;
  }
  const legacy=model.isLegacyNativeTime(t),timed=t.mode===model.SMU_TIMED_MODE;
  const plan=t.mode==='linear-step',list=t.mode==='native-list';
  const keys=available(page).filter(k=>!legacy||k!=='B');
  if(legacy)select('timing.mode',['native-fixed','native-list'],{rule:'Switch only one-segment plans with identical event schedules. Preserves the number of readings.'});
  else select('timing.mode',[model.SMU_TIMED_MODE,'linear-step',model.TIME_PMU_MODE],
   {rule:'Changes the active settings bank; other modes retain their own values.'});
  if(t.mode===model.TIME_PMU_MODE){biasFields(api);return;}
  select('timing.reference',['',...model.timeGroundNodes(page)]);
  count('timing.cycles',1,10000);
  select('timing.integrationPreset',Object.keys(model.SMU_INTEGRATION_PLC));
  if(!legacy)num('timing.sampleStepS','s',timed?0.001:0,timed?3600:null,
   timed?{rule:'Whole milliseconds. Effective interval may be longer.'}:positive);
  if(list)num('timing.listDelayS','s',0,6.553);
  if(plan)num('timing.switchStepS','s',0,null,positive);
  for(const k of keys){
   const p='timing.biasRelations.'+k+'.';
   select('timing.sourceModes.'+k,modes);
   if(!plan)num('timing.voltageLimitsV.'+k,'V',0,210,{...positive,dependency:get('timing.sourceModes.'+k,'current')});
   if(!legacy){
    select(p+'source',['',...keys.filter(x=>x!==k)],{structural:true,rule:'Empty clears a relation. Source must be independent.'});
    if(t.biasRelations?.[k])text(p+'formula',256,{rule:'getx() uses the source terminal, output in the destination source unit.'});
   }
   const i=page.terminals.findIndex(row=>row.logical===k);
   if(legacy)range('terminals.'+i+'.minimumRangeA','A',1.05,{dependency:get('timing.sourceModes.'+k,'voltage'),
    structural:true,value:page.terminals[i].rangeMode==='auto'?'auto':page.terminals[i].rangeValue});
   else if(t.sourceModes[k]==='voltage')terminalFields(api,i,'voltage',false);
  }
  if(t.mode!=='native-fixed')length('timing.segments',1,64);
  for(const [i] of t.segments.entries()){
   const prefix='timing.segments.'+i+'.';
   if(list)count(prefix+'listPoints',1,4096);
   if(!legacy)num(prefix+'durationS','s',timed?0.001:0,timed?3600:null,timed?{rule:'Whole milliseconds; includes the edge and read window.'}:positive);
   for(const k of keys){
    const mode='timing.sourceModes.'+k;
    if(t.biasRelations?.[k])continue;
    num(prefix+'bias.'+k,'V',-210,210,{dependency:get(mode,'voltage')});
    num(prefix+'currentBias.'+k,'A',-1.05,1.05,{dependency:get(mode,'current')});
   }
  }
  length('timing.events',1,plan?16:6);
  for(const [i] of t.events.entries()){
   const p='timing.events.'+i+'.';
   select(p+'terminal',keys);
   select(p+'quantity',signal);
   if(plan||t.mode==='native-fixed'){
    num(p+'startS','s',0,plan?null:100);
    num(p+'intervalS','s',0,plan?null:10);
    count(p+'points',1,plan?65536:4096);
    if(plan||!i)num(p+'averageS','s',0,null,plan?positive:{rule:'Shared across all fixed-mode signals.'});
   }
  }
 }
 function retentionFields({page,num,int,count,text,select,range,length,flag}){
  const t=page.timing,legacy=t.readType==='legacy';
  const p='timing.',smu=get(p+'instrument','smu'),pmu=get(p+'instrument','pmu');
  const scheduled=get(p+'readType','scheduled','legacy'),timeline=get(p+'readType','timeline');
  const voltage=get(p+'sourceMode','voltage'),current=get(p+'sourceMode','current');
  const cleared=t.terminal==='D'&&['conditionV','conditionS','holdV'].every(key=>Number(t[key])===0);
  flag(p+'legacyBiasCleared',{structural:true,enum:[true],value:cleared,initial:true,
   rule:'Only clear a legacy initial / holding bias. Readout uses D; this cannot enable an old bias.'});
  select(p+'readType',legacy?['legacy','scheduled','timeline']:['scheduled','timeline']);
  select(p+'spacing',spacing,{dependency:scheduled});
  select(p+'hold',onOff,{dependency:scheduled});
  num(p+'firstS','s',0,null,{dependency:scheduled,rule:'Log spacing requires a positive first time.'});
  num(p+'lastS','s',0,null,{dependency:scheduled,rule:'Equal to firstS for one window; otherwise later.'});
  count(p+'points',1,4096,{dependency:scheduled});
  num(p+'readSettleS','s',0,100);
  num(p+'readV','V',-21,21,{dependency:legacy||t.instrument==='pmu'?null:voltage});
  num(p+'complianceA','A',1e-10,1.05,{dependency:legacy?null:and(smu,voltage)});
  if(legacy)return;
  select(p+'instrument',['smu','pmu']);
  select(p+'sourceMode',modes,{dependency:smu});
  num(p+'readA','A',-0.1,0.1,{dependency:and(smu,current)});
  num(p+'complianceV','V',0.001,21,{dependency:and(smu,current)});
  num(p+'rateHz','Hz',0.001,1000,{dependency:smu});
  int(p+'pmuRateHz','Hz',1000,200000000,{dependency:pmu});
  range(p+'smuRangeA','A',1.05,{dependency:smu,rule:'An explicit range must cover the SMU source current.'});
  num(p+'rangeV','V',10,40,{enum:[10,40],dependency:pmu});
  num(p+'loadOhms','Ω',1,1000000,{...automatic,dependency:pmu});
  num(p+'currentRangeA','A',0,null,{...positive,...optional,dependency:pmu});
  num(p+'windowS','s',1e-8,null,{dependency:scheduled,rule:'Nonoverlapping intervals; each must contain a sample.'});
  select(p+'resultMode',['mean','raw']);
  const mean=get(p+'resultMode','mean');
  num(p+'averageStartS','s',0,null,{dependency:mean});
  num(p+'averageEndS','s',0,null,{dependency:mean,...optional,rule:'Empty uses the shortest window.'});
  length(p+'timeline',1,64,{dependency:timeline});
  for(const [i] of t.timeline.entries()){
   const prefix=p+'timeline.'+i+'.';
   select(prefix+'kind',['off','bias','read'],{dependency:timeline});
   num(prefix+'durationS','s',0,null,{...positive,dependency:timeline});
  }
 }
 function pmuInputs(api,p,v,{bias=false,shared=true,sweep=false}={}){
  const {num,int,text,select}=api;
  select(p+'terminal',sweep?['D','G','S']:['D','G','S','B']);
  select(p+'channel',['1','2']);
  if(!bias)num(p+'rangeV','V',10,40,{enum:[10,40]});
  num(p+'loadOhms','Ω',1,1000000,{allow:['','auto']});
  num(p+'currentRangeA','A',0,null,{...positive,...optional});
  select(p+'llec',onOff,{fallback:'off'});
  if(sweep)select(p+'rangePolicy',['fixed','limited-auto'],{fallback:'fixed'});
  if(!sweep||shared)select(p+'mode',['spot','waveform']);
  if(!shared)return;
  text(p+'outputs',128,{rule:'Measured I/V signal(s), optional Index. Empty uses both quantities.'});
  int(p+'rateHz','Hz',1000,200000000,{rule:'Actual sample budget and shortest measurement window are checked together.'});
  if(bias)num(p+'sampleStepUs','µs',0.005,1000,{...optional,rule:'Empty uses rateHz. Setting a rate clears this interval.'});
 }
 function windowFields({flag,num},p,bias=false){
  flag(p+'measure');
  const enabled=get(p+'measure',true);
  num(p+'measureStartUs','µs',0,null,{dependency:enabled});
  num(p+'measureStopUs','µs',0,null,{...positive,...(bias?optional:{}),dependency:enabled,rule:'After start, at most the segment duration.'});
 }
 function biasFields(api){
  const {page,select,num,text,count,length,toggle}=api;
  const t=page.timing.pmu,p='timing.pmu.',steps=p+'biasSteps.';
  pmuInputs(api,p,t,{bias:true});
  toggle(p+'biasPartner');
  if(t.biasPartner){
   pmuInputs(api,p+'biasPartner.',t.biasPartner,{bias:true,shared:false});
   text(p+'biasPartner.voltageFormula',256);
  }
  count(steps+'loops',1,1e12);
  select(steps+'edgeMode',['auto','manual']);
  num(steps+'edgeRequest','%',0,100,{dependency:get(steps+'edgeMode','auto'),...positive,exclusiveMax:true,...automatic,
   initial:'auto',value:t.biasSteps.edgeRequest||t.biasSteps.edgePercent||'auto',rule:'Automatic edge fitting; model reports effective ratio separately.'});
  const manual=get(steps+'edgeMode','manual');
  num(steps+'returnEdgeUs','µs',0,null,{dependency:manual,...positive,...optional});
  length(steps+'segments',1,2048);
  for(const [i] of t.biasSteps.segments.entries()){
   const row=steps+'segments.'+i+'.';
   num(row+'durationUs','µs',0,null,positive);
   num(row+'biasV','V',-40,40);
   num(row+'edgeUs','µs',0,null,{dependency:manual,...positive,...optional,rule:'Transition into this bias; empty uses the native minimum.'});
   if(t.biasPartner&&!t.biasPartner.voltageFormula)num(row+'partnerBiasV','V',-40,40,{fallback:'0'});
   windowFields(api,row,true);
  }
 }
 function pulseFields(api){
  const {model,page,select,num,text,int,count,length,toggle}=api,t=page.timing,p='timing.';
  if(t.testMode==='sequence'){sequenceFields(api);return;}
  select(p+'testMode',['sweep','smu-sweep'],{rule:'Switch SMU/PMU parameter banks, preserving their own timings.'});
  const isSmu=t.testMode==='smu-sweep',start=p+'smu.';
  // Existing SMU-compatible pulse pages store amplitude in the shared bank,
  // and only materialize SMU timing when it first changes.
  const smu=model.pulseSweepSettings(t,'smu-sweep').smu;
  const smuOnly=isSmu||!model.pmuSweepRequirement(t);
  if(smuOnly){
   for(const key of ['onMs','offMs'])int(start+key,'ms',5,20000,{value:smu[key],initial:model.SMU_PULSE_DEFAULTS[key]});
   num(start+'drainLimitA','A',0,1,{...positive,value:smu.drainLimitA,initial:model.SMU_PULSE_DEFAULTS.drainLimitA});
  }
  if(isSmu){
   text(p+'outputs',128,{rule:'Measured I/V signal(s). Empty follows the native output selection.'});
   select(start+'gateRole',['off','condition']);
   const condition=get(start+'gateRole','condition');
   num(start+'gateV','V',-21,21,{dependency:condition});
   num(start+'gateLimitA','A',0,1,{...positive,dependency:condition});
   select(start+'direction',model.SWEEP_DIRECTIONS,{dependency:get(start+'segments.length',0)});
   length(start+'segments',0,15);
   for(const i of [-1,...smu.segments.keys()]){
    const prefix=i<0?start:start+'segments.'+i+'.';
    for(const key of ['start','stop','step'])num(prefix+key,'V',key==='step'?-42:-21,key==='step'?42:21);
   }
   return;
  }
  pmuInputs(api,p,t,{sweep:true});
  count(p+'pulseCount',1,65536);
  for(const key of ['widthUs','periodUs','riseUs','fallUs'])num(p+key,'µs',0,null,positive);
  num(p+'delayUs','µs',0,null);
  for(const key of ['holdUs','baseDelayUs'])num(p+key,'µs',0,0,{rule:'Legacy delay: only clearing is supported. Set delayUs instead.'});
  select(p+'spotWindows',['high','both'],{dependency:get(p+'mode','spot'),fallback:'high'});
  num(p+'windowStartUs','µs',0,null,optional);
  num(p+'windowTimeUs','µs',0,null,{...optional,...positive});
  for(const key of ['prePercent','postPercent'])num(p+key,null,0,1,{dependency:get(p+'mode','waveform'),rule:'Fraction, 0–1.'});
  toggle(p+'secondary');
  function axis(prefix,v,extra,outer){
   const sweep=outer?get(prefix+'role','psweep'):null;
   if(outer){
    pmuInputs(api,prefix,v,{shared:false,sweep:true});
    select(prefix+'role',['condition','psweep'],{fallback:'psweep'});
    num(prefix+'conditionV','V',-40,40,{dependency:get(prefix+'role','condition')});
   }
   select(prefix+'sweep',['amplitude','base'],{dependency:sweep});
   select(prefix+'direction',model.SWEEP_DIRECTIONS,{fallback:'forward',dependency:and(sweep,...(v[extra]?[get(prefix+extra+'.length',0)]:[]))});
   length(prefix+extra,0,15,{dependency:sweep});
   for(const i of [-1,...(v[extra]||[]).keys()]){
    const row=i<0?prefix:prefix+extra+'.'+i+'.';
    for(const key of ['start','stop','step'])num(row+key,'V',key==='step'?-80:-40,key==='step'?80:40,{dependency:sweep});
    num(row+'fixedV','V',-40,40,{dependency:and(sweep,get(prefix+'sweep','amplitude'))});
    num(row+'basePeakV','V',-40,40,{...optional,dependency:and(sweep,get(prefix+'sweep','base'))});
   }
  }
  axis(p,t,'xSegments',false);
  if(t.secondary)axis(p+'secondary.',t.secondary,'segments',true);
  for(const [i,term] of page.terminals.entries()){
   if(/^SMU[1-9]$/.test(term.resource)&&![t.terminal,t.secondary?.terminal].includes(term.logical)){
    num('terminals.'+i+'.bias','V',-21,21);
    num('terminals.'+i+'.compliance','A',0,1.05,positive);
   }
  }
 }

 // R-20261222-003: the PMU + SMU test is one ordinary table. Its waveforms, windows and read route follow from the
 // rows, so only the table is offered.
 function stepFields({model,page,num,select,count,length,range,text}){
  const t=page.timing,p='timing.steps.',keys=model.stepColumns(page),drain=Boolean(t.sequenceDrainBias)&&(!page.timeline||model.timelineRoute(page).route==='pmu-smu');
  length(p+'rows',1,256,{rule:'One row per step. New rows repeat the last one.'});
  for(const [i] of t.steps.rows.entries()){
   const row=p+'rows.'+i+'.';
   num(row+'durationUs','µs',0,null,{...positive,rule:'Step duration, edge included.'});
   for(const k of keys)num(row+k,'V',k==='D'&&drain?-21:-40,k==='D'&&drain?21:40);
   text(row+'read',64,{rule:'Signals to read in this step, comma-separated: '+model.readChoices(keys).join(', ')+'. Empty reads nothing.'+(drain?' Id or Vd on a step with G or B not at 0 V is read during the pulse, otherwise after it.':'')});
  }
  count(p+'loops',1,1e6);
  if(drain){
   select(p+'readLoops',['all','last'],{rule:'Read D in every cycle or in the last one only.'});
   num(p+'sampleMs','ms',0,null,{...optional,rule:'D sample interval inside a step. Empty reads once a step.'});
  }
  num(p+'edgeUs','µs',0,null,{...optional,rule:'Empty selects the edge automatically.'});
  num(p+'rateHz','Hz',1000,2e8,{...optional,rule:'PMU sample rate. Empty selects it automatically.'});
  select(p+'acquire',['auto','waveform','spot']);
  if(drain)num(p+'plc',null,0.01,10,{rule:'D integration during a pulse, in power line cycles.'});
  select(p+'rangeV',['auto','10','40']);
  if(t.arbPartner&&keys.length-(drain?1:0)>1)select(p+'bodyRangeV',['auto','10','40']);
  if(!drain)return;
  range(p+'drainRangeA','A',0.1);
  num('timing.sequenceDrainBias.complianceA','A',0,0.1,positive);
 }
 function sequenceFields(api){
  const {model,page,template,num,int,select,text,count,toggle,length,range,flag}=api,t=page.timing;
  if(t.steps){stepFields(api);return;}
  pmuInputs(api,'timing.',t);
  toggle('timing.arbPartner');
  const partner=t.arbPartner,standalone={...t,arbPartner:null};
  const preset=t.pund?'pund':t.endurance?'endurance':t.peLoop?'peLoop':null;
  const generated=preset&&({pund:model.pundMatches,endurance:model.enduranceMatches,peLoop:model.peMatches})[preset](standalone);
  if(partner){
   pmuInputs(api,'timing.arbPartner.',partner,{shared:false});
   text('timing.arbPartner.voltageFormula',256);
  }
  const interleaved=template==='pmu-smu-interleave';
  if(interleaved&&t.interleave&&partner&&t.sequenceDrainBias){
   const p='timing.interleave.';
   count(p+'steps',1,128,{rule:'For one point all three axes must have equal endpoints.'});
   for(const [axis,limit] of [['gate',Number(t.rangeV)],['body',Number(partner.rangeV)],['drain',21]])
    for(const end of ['StartV','StopV'])num(p+axis+end,'V',-limit,limit);
   num(p+'edgeUs','µs',0.1,1e6);
   num(p+'holdUs','µs',1,1e6);
   num(p+'recoveryUs','µs',0.1,1e6);
   int(p+'settleMs','ms',0,60000);
  }
  if(t.sequenceDrainBias){
   const p='timing.sequenceDrainBias.';
   if(!interleaved)num(p+'voltageV','V',-21,21);
   num(p+'complianceA','A',0,0.1,positive);
   range(p+'currentRangeA','A',0.1,{rule:'An explicit range must also pass the detected SMU model, preamp, voltage and compliance checks before a run.'});
   if(template==='pmu-smu-hybrid')
    int(p+'postBurstDelayMs','ms',0,60000,{fallback:'0',rule:'Wait after the complete PMU burst, before reapplying D read bias.'});
   else if(!interleaved)
    flag(p+'preTriggerSnapshot',{fallback:false,rule:'One read before triggering; requires |D| ≤ 1 V and compliance ≤ 10 mA. Not concurrent.'});
  }
  if(preset){
   const p='timing.'+preset+'.',raw=t[preset];
   const us=key=>num(p+key,'µs',0,null,positive);
   const area=()=>num(p+'areaUm2','µm²',0,null,{...positive,...optional});
   if(preset!=='peLoop'||raw.method==='pulse-read'){
    num(p+'edgeRequest','%',0,100,{...positive,exclusiveMax:true,...automatic,initial:'auto',value:raw.edgeRequest||raw.edgePercent||'auto',
     rule:'Requested ratio or auto. The effective edge and waveform are regenerated from the model.'});
    if(!raw.totalPulseWidths&&!raw.edgePercent&&preset!=='peLoop')us('riseUs');
   }
   if(preset==='pund'){
    num(p+'vp','V',0,40,positive);
    us('widthUs');us('delayUs');area();
   }
   if(preset==='endurance'){
    const pair=raw.purpose==='prog-erase',resist=pair?null:get(p+'readType','resistance');
    num(p+'vPlus','V',0,40,positive);
    num(p+'vMinus','V',-40,0,{exclusiveMax:true});
    us('widthUs');us('gapUs');
    num(p+'widthMinusUs','µs',0,null,{...positive,...optional,rule:'Empty uses widthUs.'});
    count(p+'cycles',1,pair?200:1e10);
    num(p+'vRead','V',-10,10,{dependency:resist,rule:'Nonzero read bias.'});
    num(p+'readWidthUs','µs',0,null,{...positive,dependency:resist});
    if(!pair){
     select(p+'readType',['resistance','pund']);
     select(p+'readMode',['pulse','continuous']);
     if(raw.readCount==null&&raw.perDecade!=null)count(p+'perDecade',1,10);
     else{
      select(p+'readSpacing',spacing);
      count(p+'readCount',1,200);
     }
     num(p+'areaUm2','µm²',0,null,{...positive,...optional,dependency:get(p+'readType','pund')});
    }
    if(partner&&!partner.voltageFormula){
     for(const k of ['vPlus','vMinus','vRead'])num('timing.arbPartner.enduranceBias.'+k,'V',-40,40,{fallback:'0',dependency:k==='vRead'?resist:null});
    }
    length(p+'extraStages',0,64);
    for(const [i] of (raw.extraStages||[]).entries()){
     const row=p+'extraStages.'+i+'.';
     num(row+'widthUs','µs',0,1e6,positive);
     num(row+'voltageV','V',-40,40);
     if(partner&&!partner.voltageFormula)num(row+'companionV','V',-40,40);
     count(row+'loops',1,1e9);
    }
   }
   if(preset==='peLoop'){
    const write=get(p+'method','pulse-read'),triangle=get(p+'method','dhm','triangle');
    select(p+'method',['dhm','triangle','pulse-read']);
    num(p+'vMax','V',0,40,positive);
    num(p+'freqHz','Hz',1,1e5,{dependency:triangle});
    num(p+'delayUs','µs',0,null,{...positive,dependency:triangle});
    count(p+'wakeCycles',0,1e6,{dependency:triangle});
    num(p+'areaUm2','µm²',0,null,{...positive,dependency:triangle});
    num(p+'thicknessNm','nm',0,null,{...positive,dependency:triangle});
    num(p+'stepV','V',0,40,{...positive,dependency:write,rule:'Must divide vMax exactly.'});
    num(p+'vRead','V',-10,10,{dependency:write,rule:'Nonzero read bias.'});
    for(const k of ['writeUs','readUs','gapUs'])num(p+k,'µs',0.1,1e6,{dependency:write});
    select(p+'direction',['positive','negative'],{dependency:write});
   }
   // Only continuous cycle-series tables are locked in the native editor.
   // PUND/PE advanced editing can deliberately detach the generated table.
   if(generated&&preset==='endurance')return;
  }
  const blocks=t.arb.blocks||[t.arb];
  if(t.arb.blocks)length('timing.arb.blocks',1,512);
  if(!generated&&model.arbPulseParts(t.arb,partner?.arb).some(part=>part.own.some(i=>i!==null)))num('timing.arbEdgeRequest','%',0,100,
   {...positive,exclusiveMax:true,...automatic,fallback:'auto',allow:['auto','']});
  for(const [i,b] of blocks.entries()){
   const p='timing.arb.'+(t.arb.blocks?'blocks.'+i+'.':'');
   count(p+'loops',1,1e12,{rule:'Editing the segment table detaches preset labels. Editing a preset regenerates its table.'});
   length(p+'segments',3,2048);
   for(const [j] of b.segments.entries()){
    const path=p+'segments.'+j+'.';
    for(const edge of ['startV','stopV']){
     num(path+edge,'V',-40,40,{rule:'Shared edge: the adjacent segment endpoint follows.'});
     if(partner&&!partner.voltageFormula)num('timing.arbPartner.arb.blocks.'+i+'.segments.'+j+'.'+edge,'V',-40,40);
    }
    num(path+'durationUs','µs',0,j<128?4e7:1e6,{...positive,rule:'0.01 µs ticks. Full-window reads follow duration.'});
    windowFields(api,path);
   }
  }
 }
 function check(f,{path,unit,value}){
  if((unit??null)!==f.unit)reject('UNIT',path,'单位须为 '+(f.unit||'无'));
  if(f.allow?.includes(value))return;
  if(f.enum&&!f.enum.includes(value))reject('RANGE',path,'请选择当前模型所列选项');
  const text=typeof value==='string'&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value);
  if(f.type==='string'){
   if(!text||value.length>f.maxLength)reject('RANGE',path,'须提供合法文本'+(f.maxLength?'，最多 '+f.maxLength+' 字符':''));
   return;
  }
  if(f.type==='boolean'){
   if(typeof value!=='boolean')reject('RANGE',path,'请使用布尔值 true 或 false');
   return;
  }
  // DC expressions are model syntax, not a loophole for stringified numbers.
  if(f.expression&&text&&value.length<=256&&/[A-Za-z]/.test(value)&&!Number.isFinite(Number(value)))return;
  if(!Number.isFinite(value)||f.type==='integer'&&!Number.isSafeInteger(value)||
    f.min!=null&&(value<f.min||f.exclusiveMin&&value===f.min)||
    f.max!=null&&(value>f.max||f.exclusiveMax&&value===f.max))
   reject('RANGE',path,'类型、选项或数值超出当前离线模型范围');
 }
 function resize(array,n,make){
  if(array.length>n)array.length=n;
  while(array.length<n)array.push(make(array.length,array.at(-1)));
 }
 function write(page,path,value){
  const keys=path.split('.'),leaf=keys.pop();
  const parent=keys.reduce((o,key)=>o[key],page);
  parent[leaf]=value;
 }
 const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 // Changing modes and adding rows changes the set of valid field paths.
 // Process these selectors before values, regardless of input order.
 function reshape(model,base,page,edits,state){
  const edit=key=>edits.get(key)?.value,changed=key=>edits.has(key)&&edit(key)!==read(base,key);
  const select=path=>{
   const f=fieldsFor(model,page)?.get(path);
   if(!f)reject('FIELD',path,'此设置不适用于当前页面');
   check(f,edits.get(path));
   return edit(path);
  };
  if(page.dc&&changed('dc.preset')){
   const next=model.setIvType(model.select(state,page.id),select('dc.preset'));
   page=next.pages.find(p=>p.id===page.id);
  }
  if(page.kind==='time'&&changed('timing.mode')){
   const mode=select('timing.mode'),t=page.timing;
   if(!model.isLegacyNativeTime(t))page.timing=model.switchTimeMode(t,mode);
   else{
    if(!model.legacyTimeShape(t)||model.legacyPlanIssue(page)||t.segments.length!==1||
     !t.events.every(row=>['startS','intervalS','points','averageS'].every(k=>Number(row[k])===Number(t.events[0][k]))))
     reject('DEPENDENCY','timing.mode','旧版模式只能在单段且全部信号等待与点数相同时切换');
    if(t.mode==='native-fixed')t.segments[0].listPoints=t.events[0].points;
    else for(const event of t.events)event.points=t.segments[0].listPoints;
    t.mode=mode;
   }
  }
  if(page.kind==='time'&&page.timing.mode===model.TIME_PMU_MODE&&edits.has('timing.pmu.biasSteps.edgeMode')){
   const pmu=page.timing.pmu,plan=pmu.biasSteps,mode=select('timing.pmu.biasSteps.edgeMode');
   if(plan.edgeMode!==mode){
    const layout=capabilities().pmuBiasTiming(model.resolveTimingVoltages(pmu));
    for(const [i,row] of plan.segments.entries()){
     const hold=Number(layout.holds[i].durationUs),total=hold+(mode==='auto'?layout.owned[i]:0);
     row.durationUs=String(Number(total.toFixed(8)));
     row.edgeUs=String(layout.edges[i]?.durationUs??'');
    }
    plan.edgeMode=mode;
    plan.returnEdgeUs=String(layout.edges.at(-1)?.durationUs??'');
   }
  }
  if(page.kind==='pulse'&&edits.has('timing.testMode')){
   const mode=select('timing.testMode');
   page.timing={...model.pulseSweepSettings(page.timing,mode),autoRoutePulse:mode==='sweep'};
  }
  if(page.timing?.peLoop&&changed('timing.peLoop.method')){
   const method=select('timing.peLoop.method'),raw=page.timing.peLoop;
   if(method==='pulse-read')Object.assign(raw,model.PE_PULSE_READ);
   else if(raw.method==='pulse-read')raw.vMax=model.PE_DEFAULTS.vMax;
   raw.method=method;
  }
  const t=page.timing;
  if(page.kind==='retention'&&changed('timing.readType'))t.readType=select('timing.readType');
  if(page.kind==='retention'&&edits.has('timing.legacyBiasCleared')&&select('timing.legacyBiasCleared')){
   if(t.terminal!=='D'||['conditionV','conditionS','holdV'].some(k=>Number(t[k])!==0))
    Object.assign(t,{terminal:'D',conditionV:'0',conditionS:'0',holdV:'0'});
  }
  if(page.kind==='pulse'&&[...edits.keys()].some(path=>path.startsWith('timing.smu.'))&&!t.smu)
   t.smu=copy(model.pulseSweepSettings(t,'smu-sweep').smu);
  // Companion toggles use the same initial rows as the native editor.
  for(const [prefix,kind] of [['timing.','secondary'],['timing.','arbPartner'],['timing.pmu.','biasPartner']]){
   const path=prefix+kind+'.enabled';
   if(!edits.has(path))continue;
   const on=select(path),row=prefix==='timing.'?t:t.pmu;
   if(!on){row[kind]=null;continue;}
   if(row[kind])continue;
   const terminal=row.terminal==='G'?'D':'G',channel=row.channel==='1'?'2':'1';
   if(kind==='secondary')row.secondary={...model.pulseCompanion(row,terminal,'condition'),channel,segments:[]};
   else{
    row[kind]={terminal,channel,rangeV:row.rangeV,loadOhms:row.loadOhms,currentRangeA:'',mode:row.mode};
    if(kind==='arbPartner'){
     row[kind].arb=partnerTable(row.arb);
     if(row.endurance)row[kind].enduranceBias={vPlus:'0',vMinus:'0',vRead:'0'};
    }else for(const s of row.biasSteps.segments)s.partnerBiasV??='0';
   }
  }
  if(page.kind==='time'&&t.mode!==model.TIME_PMU_MODE&&!model.isLegacyNativeTime(t)){
   for(const k of available(page)){
    const p='timing.biasRelations.'+k+'.source';
    if(!edits.has(p))continue;
    const source=select(p);
    if(!source){delete t.biasRelations[k];continue;}
    if(t.biasRelations[k]?.source!==source)t.biasRelations[k]={source,formula:'getx()'};
   }
  }
  if(page.dc)for(const [k,row] of Object.entries(page.dc.terminals)){
   const prefix='dc.terminals.'+k+'.';
   if(changed(prefix+'role')){
    row.role=select(prefix+'role');
    for(const seg of row.segments)if(!model.dcMethods(row.role).includes(seg.method))seg.method=row.role==='CONDITION'?'constant':'step';
   }
   if(changed(prefix+'mode')){
    row.mode=select(prefix+'mode');
    for(const seg of row.segments)seg.range='auto';
    if(row.mode==='current')row.ref='GND';
   }
  }
  // CV changes of source quantity need a compatible default bank, not a
  // reinterpretation of voltage sweep endpoints as amperes.
  if(page.kind==='cv')for(const [i,row] of page.terminals.entries()){
   const prefix='terminals.'+i+'.';
   if(changed(prefix+'role'))row.role=select(prefix+'role');
   if(changed(prefix+'sourceMode')){
    const mode=select(prefix+'sourceMode');
    const changedState=model.edit(model.select(state,page.id),row.logical,{sourceMode:mode});
    const edited=changedState.pages.find(p=>p.id===page.id);
    Object.assign(row,edited.terminals[i],{role:row.role});
    if(row.role!=='CONDITION'){
     const key=row.role==='X'?'xSegments':'pSegments';
     page.sweep[key]=edited.sweep[key];
    }
   }
  }
  const sizes=[...edits].filter(([path])=>path.endsWith('.length'));
  sizes.sort(([a],[b])=>a.split('.').length-b.split('.').length);
  for(const [path,e] of sizes){
   select(path);
   const field=path.slice(0,-7),n=e.value;
   const a=read(page,field)||[];
   if(field==='variables')resize(a,n,i=>({name:'var'+(i+1),unit:'V',value:'0'}));
   else if(field==='sweep.xSegments'||field==='sweep.pSegments')resize(a,n,(i,last)=>
    ({...last,start:last.stop,stop:last.stop,step:'0',delayMs:page.sweep.pointDelay}));
   else if(field==='targets')resize(a,n,i=>{
    let id=i+1;while(a.some(row=>row.id==='target-'+id))id++;
    return {id:'target-'+id,name:'I'+id,logical:available(page)[0],quantity:'Current',range:'auto'};
   });
   else if(field==='timing.endurance.extraStages')resize(a,n,()=>({loops:'1',widthUs:'100',voltageV:'0',companionV:'0'}));
   else if(field==='timing.events')resize(a,n,()=>{
    const free=available(page).flatMap(terminal=>signal.map(quantity=>({terminal,quantity}))).find(s=>!a.some(o=>s.terminal===o.terminal&&s.quantity===o.quantity));
    return {...a[0],...free};
   });
   else if(['timing.xSegments','timing.smu.segments','timing.secondary.segments'].includes(field)){
    const source=field==='timing.xSegments'?t:field==='timing.smu.segments'?t.smu:t.secondary;
    resize(a,n,(i,last)=>{
     const s=last||source;
     return {start:s.stop,stop:s.start,step:String(-Number(s.step)),...(source===t.smu?{}:{fixedV:s.fixedV,basePeakV:s.basePeakV})};
    });
   }else resize(a,n,(i,last)=>copy(last));
   write(page,field,a);
  }
  return page;
 }

 function partnerTable(main,other){
  const blocks=other?.blocks||(other?[other]:[]);
  let level=blocks[0]?.segments?.[0]?.startV||'0';
  return {blocks:(main.blocks||[main]).map((b,i)=>({...b,segments:b.segments.map((s,j)=>{
   const startV=level;
   level=blocks[i]?.segments?.[j]?.stopV??level;
   return {...s,startV,stopV:level};
  })}))};
 }
 function connect(model,table,prefix,edited,old){
  if(!table)return;
  let previous;
  for(const [b,block] of (table.blocks||[table]).entries()){
   for(const [i,row] of block.segments.entries()){
    const path=prefix+(table.blocks?'blocks.'+b+'.':'')+'segments.'+i+'.';
    if(previous&&Number(row.startV)!==Number(previous.row.stopV)){
     if(edited.has(path+'startV')){
      if(edited.has(previous.path+'stopV'))reject('DEPENDENCY',path+'startV','相邻波形段的边界电压须相同');
      previous.row.stopV=row.startV;
     }else row.startV=previous.row.stopV;
    }
    const before=read(old,path.slice(0,-1));
    if(row.measure&&before?.measure&&edited.has(path+'durationUs')){
     const scaled=model.resizeArbSegment(before,row.durationUs);
     for(const name of ['measureStartUs','measureStopUs'])if(!edited.has(path+name))row[name]=scaled[name];
    }else if(row.measure&&!edited.has(path+'measureStopUs')&&
      (!Number(row.measureStopUs)||Number(row.measureStopUs)===Number(before?.durationUs)))
     row.measureStopUs=row.durationUs;
    previous={row,path};
   }
  }
 }
 function regenerate(model,t,previous,edited){
  const key=t.pund?'pund':t.endurance?'endurance':t.peLoop?'peLoop':null,partner=t.arbPartner;
  const touched=prefix=>[...edited].some(k=>k.startsWith(prefix));
  const preset=key&&(touched('timing.'+key+'.')||touched('timing.arbPartner.enduranceBias.'));
  if(preset&&(touched('timing.arb.')||touched('timing.arbPartner.arb.')))reject('DEPENDENCY','timing.arb','请分别修改预设和自定义波形，不能同时重建并改写段表');
  if(preset){
   let raw=t[key];
   if(key==='endurance'&&raw.purpose==='prog-erase')Object.assign(raw,{readSpacing:'linear',readCount:raw.cycles});
   const triangle=key==='peLoop'&&raw.method!=='pulse-read';
   const rangeV=key==='endurance'?model.enduranceProgram(raw).rangeV:Math.abs(Number(raw.vp??raw.vMax))>10?'40':'10';
   if(rangeV!==t.rangeV&&key==='peLoop'&&!edited.has('timing.currentRangeA'))t.currentRangeA=rangeV==='40'?'0.0001':'0.00001';
   if(!edited.has('timing.rangeV'))t.rangeV=rangeV;
   if(key==='peLoop'&&!edited.has('timing.mode'))t.mode=triangle?'waveform':'spot';
   if(!triangle&&(raw.totalPulseWidths||raw.edgeRequest||key==='peLoop')){
    const request=raw.edgeRequest??raw.edgePercent;
    raw=model.pmuPresetEdges(key,raw,t,undefined,request==='auto'?undefined:request||undefined);
    t[key]=raw;
    t.arbEdgeMode='auto';
    t.arbEdgePercent='';
   }
   const program=key==='pund'?{arb:model.pundArb(raw),rateHz:model.pundRateHz(raw)}:
    key==='endurance'?model.enduranceProgram(raw):model.peProgram(raw);
   t.arb=program.arb;
   if(!edited.has('timing.rateHz'))t.rateHz=program.rateHz;
   if(partner&&key==='endurance'&&!partner.voltageFormula){
    const paired=model.enduranceProgram(raw,partner.enduranceBias||{});
    partner.arb=paired.arb;
    if(!edited.has('timing.arbPartner.rangeV'))partner.rangeV=paired.rangeV;
   }else if(partner)partner.arb=partnerTable(t.arb,partner.arb);
   return;
  }
  if(touched('timing.arb.')||touched('timing.arbPartner.arb.')){
   connect(model,t.arb,'timing.arb.',edited,previous);
   if(partner){
    connect(model,partner.arb,'timing.arbPartner.arb.',edited,previous);
    partner.arb=partnerTable(t.arb,partner.arb);
   }
  }
  if(edited.has('timing.arbEdgeRequest')){
   const fit=model.fitArbPulses(t,!t.arbEdgeRequest||t.arbEdgeRequest==='auto'?undefined:t.arbEdgeRequest);
   Object.assign(t,{arb:fit.arb,arbEdgeMode:'auto',arbEdgePercent:fit.percent});
   if(partner&&fit.companion)partner.arb=fit.companion;
  }
 }
 function orient(seg,prefix,edited){
  if(edited.has(prefix+'step'))return;
  const sign=Math.sign(Number(seg.stop)-Number(seg.start)),step=Number(seg.step);
  if(sign&&Number.isFinite(step)&&step&&Math.sign(step)!==sign)seg.step=String(-step);
  if(sign===0)seg.step='0';
 }
 function reconcile(model,previous,page,edited){
  const t=page.timing;
  if(page.dc){
   const dc=page.dc;
   if(edited.has('dc.strategy.integrationPreset')&&dc.strategy.integrationPreset!=='legacy')dc.strategy.integration='';
   if(edited.has('dc.strategy.onLimit')){
    dc.strategy.limitPolicy=3;
   }
   if(edited.has('dc.reference')){
    const terminals=model.dcTerminals(page);
    for(const {logical:k,resource} of terminals){
     const node=dc.terminals[k];
     if(k===dc.reference)node.ref='GND';
     else if(resource!=='GNDU'&&node.mode==='voltage'&&!edited.has('dc.terminals.'+k+'.ref'))node.ref=dc.reference;
    }
    if(dc.reference==='GND'||terminals.some(t=>t.logical===dc.reference&&t.resource==='GNDU'))dc.referenceV='0';
   }
   for(const [key,row] of Object.entries(dc.terminals)){
    const shared=new Set(row.segments.filter((s,i)=>edited.has('dc.terminals.'+key+'.segments.'+i+'.method')).map(s=>s.method));
    if(shared.size>1)reject('DEPENDENCY','dc.terminals.'+key+'.segments','同一端子的所有段必须使用相同方法');
    if(shared.size)for(const seg of row.segments)seg.method=[...shared][0];
    const prefix='dc.terminals.'+key+'.segments.';
    for(const [i,seg] of row.segments.entries()){
     const prev=previous.dc.terminals[key].segments[i-1],next=previous.dc.terminals[key].segments[i];
     if(i&&prev&&next&&next.start===prev.stop&&edited.has(prefix+(i-1)+'.stop')&&!edited.has(prefix+i+'.start'))
      seg.start=row.segments[i-1].stop;
     if(seg.method==='step'&&(edited.has(prefix+i+'.start')||edited.has(prefix+i+'.stop')||seg.start!==next?.start))
      orient(seg,prefix+i+'.',edited);
    }
    if(row.mode==='current'||dc.terminals[row.ref]?.mode==='current')row.ref='GND';
   }
  }
  if(page.kind==='cv'){
   const sw=page.sweep;
   if(edited.has('sweep.pointDelay'))for(const axis of ['xSegments','pSegments'])sw[axis].forEach((r,i)=>{
    if(!edited.has('sweep.'+axis+'.'+i+'.delayMs'))r.delayMs=sw.pointDelay;
   });
   for(const axis of ['xSegments','pSegments']){
    const list=sw[axis],base='sweep.'+axis+'.';
    for(const [i,row] of list.entries()){
     const prefix=base+i+'.';
     if(i&&[...edited].some(k=>k.startsWith(base))){
      const single=Number(row.start)===Number(row.stop)&&Number(row.step)===0;
      row.start=list[i-1].stop;
      if(single&&!edited.has(prefix+'stop'))row.stop=row.start;
     }
     if(edited.has(prefix+'stop')||edited.has(prefix+'start')||i&&row.start!==previous.sweep[axis][i]?.start)orient(row,prefix,edited);
    }
   }
   const mapped=page.terminals.filter(r=>available(page).includes(r.logical));
   if(!mapped.some(r=>r.role==='X'))reject('DEPENDENCY','terminals','C–V 需要映射的 X 扫描端子');
   if(sw.pEnabled&&!mapped.some(r=>r.role==='P'))reject('DEPENDENCY','sweep.pEnabled','请同时选择一个 P 端子');
   page.target={...page.targets[0]};
  }
  if(page.kind==='time'){
   if(edited.has('timing.integrationPreset'))t.integrationS='';
   if(t.mode==='native-fixed'&&edited.has('timing.events.0.averageS'))for(const event of t.events.slice(1))event.averageS=t.events[0].averageS;
   if(t.mode===model.TIME_PMU_MODE){
    const steps=t.pmu.biasSteps;
    if(steps.edgeMode==='auto'&&[...edited].some(path=>path.startsWith('timing.pmu.'))){
     const layout=capabilities().pmuBiasTiming(model.resolveTimingVoltages(t.pmu));
     steps.edgePercent=layout.fit?.percent??'';
    }
    if(edited.has('timing.pmu.rateHz')&&!edited.has('timing.pmu.sampleStepUs'))t.pmu.sampleStepUs='';
    if(edited.has('timing.pmu.sampleStepUs')&&t.pmu.sampleStepUs!==''){
     const rate=String(Math.round(1e6/Number(t.pmu.sampleStepUs)));
     if(edited.has('timing.pmu.rateHz')&&rate!==t.pmu.rateHz)reject('DEPENDENCY','timing.pmu.rateHz','采样间隔与采样率不一致');
     t.pmu.rateHz=rate;
    }
   }
  }
  if(page.kind==='retention'&&t.readType!=='legacy'&&t.instrument==='smu'&&t.sourceMode==='current'&&
   t.smuRangeA!=='auto'&&Number(t.smuRangeA)<Math.abs(Number(t.readA)))
   reject('DEPENDENCY','timing.smuRangeA','固定量程必须覆盖设定电流');
  if(page.kind==='pulse'&&t.testMode==='sequence')regenerate(model,t,previous,edited);
  if(page.kind==='pulse'&&t.testMode!=='sequence'){
   const axes=t.testMode==='smu-sweep'?[['timing.smu.','segments']]:[['timing.','xSegments'],['timing.secondary.','segments']];
   for(const [prefix,key] of axes){
    const row=read(page,prefix.slice(0,-1));
    if(!row)continue;
    const rows=[row,...(row[key]||[])],path=i=>i?prefix+key+'.'+(i-1)+'.':prefix;
    const history=read(previous,prefix.slice(0,-1));
    const before=[history,...(history?.[key]||[])];
    for(const [i,segment] of rows.entries()){
     const p=path(i);
     if(i&&edited.has(path(i-1)+'stop')&&!edited.has(p+'start')&&(!before[i]||before[i].start===before[i-1]?.stop))
      segment.start=rows[i-1].stop;
     if(edited.has(p+'start')||edited.has(p+'stop')||i&&segment.start!==before[i]?.start)orient(segment,p,edited);
    }
   }
  }
  if(page.kind==='pulse'&&t.testMode==='sweep'&&model.pmuSweepRequirement(t)&&[...edited].some(path=>path.startsWith('timing.smu.')))
   reject('DEPENDENCY','timing.smu','已选择 PMU 专用脉冲条件，不能同时修改 SMU 计时');
  const waveform=page.kind==='time'?t.pmu:t;
  if(waveform)for(const peer of ['secondary','arbPartner','biasPartner']){
   const other=waveform[peer];
   if(!other)continue;
   if(other.terminal===waveform.terminal)reject('DEPENDENCY','timing.'+peer+'.terminal','双通道不能共用同一逻辑端子');
   if(other.channel===waveform.channel)reject('DEPENDENCY','timing.'+peer+'.channel','双通道请选择不同的通道');
  }
 }
 function modelIssue(error,page,fallback){
  if(error.issue)return error.issue;
  const field=String(error.field||'');
  let path=fallback;
  if(field){
   if(page.timing)path='timing.'+(page.kind==='time'&&page.timing.mode==='pmu-segmented'&&!field.startsWith('pmu.')?'pmu.':'')+field;
   else if(page.stress&&(/^(bias\.|firstS|lastS|points|monitor|limitA)/.test(field)))path='stress.'+field;
   else if(page.dc)path='dc.'+field.replace(/^([DGSB])\./,'terminals.$1.').replace(/^(hold|delay|integration)$/,'strategy.$1');
  }
  return issue('MODEL_CHECK',path,error.message||'参数未通过编辑器校验');
 }
 const readOnly=/^(?:id|kind|name|note|routineId|template|testType|portMapping|associateSpecId|target|(?:iv|dc|pulse)Alternate|dc\.(?:bodyResource|specIds|strategy\.limitPolicy)|terminals\.\d+\.(?:logical|resource)|targets\.\d+\.id|sweep\.[xp]Segments\.[1-9]\d*\.start|timing\.(?:arb|edgeTimeUs|arbEdgePercent|(?:pund|endurance|peLoop)\.(?:totalPulseWidths|purpose|edgeTimeUs|edgePercent)))(?:\.|$)/;
 function projectFields(model,base,raw,literature,state){
  const edits=new Map(),known=[],changes=[],edited=new Set();
  let page=copy(base);
  try{
   if(!Array.isArray(raw)||(!literature&&!raw.length)||raw.length>16384)
    reject('FIELDS','edits','请提交一组不同的字段，最多 16384 项');
   for(const e of raw){
    const path=e?.path;
    if(typeof path!=='string'||!path||edits.has(path)||Object.keys(e).some(k=>!['path','value','unit',...(literature?['source']:[])].includes(k)))
     reject('FIELD',typeof path==='string'?path:'edits','字段路径无效或重复');
    if(literature&&(typeof e.source!=='string'||!e.source.trim()||e.source.length>256))
     reject('SOURCE',path,'每个已知条件均需标注文献及页码/图号；未报告的条件请省略');
    edits.set(path,e);
   }
   const initial=fieldsFor(model,base);
   if(!initial)reject('UNSUPPORTED','templateId','当前页面不是内置测试模板');
   page=reshape(model,base,page,edits,state);
   // Set selectors that affect a second input's unit, including quantities
   // of newly added target rows. The final pass validates against that bank.
   let fields=fieldsFor(model,page);
   for(const [path,e] of edits){
    const f=fields.get(path);
    if(!f||f.structural||!f.enum&&!(path.endsWith('.unit')||path.endsWith('.voltageFormula')))continue;
    check(f,e);
    write(page,path,storage(f,e.value));
   }
   fields=fieldsFor(model,page);
   for(const [path,e] of edits){
    const f=fields.get(path);
    if(!f){
     if(readOnly.test(path))reject('READ_ONLY',path,'此字段为标识、工程级映射或生成结果；请改相应的输入参数');
     if(initial.has(path))reject('DEPENDENCY',path,'此字段不属于切换后的参数组');
     reject('FIELD',path,'字段路径无效或不在当前模板中');
    }
    check(f,e);
    const before=initial.get(path),value=storage(f,e.value);
    if(!f.structural&&!Object.is(f.inputValue,e.value))write(page,path,value);
    if(f.structural&&path.endsWith('.minimumRangeA')){
     const term=page.terminals[Number(path.split('.')[1])];
     term.rangeMode=value==='auto'?'auto':'limited-auto';
     if(value!=='auto')term.rangeValue=value;
    }
    if(!before||!Object.is(before.inputValue,e.value)){
     edited.add(path);
     changes.push({path,before:before?.value??null,after:value,unit:f.unit});
    }
    if(literature)known.push({path,value:e.value,unit:f.unit,source:e.source.trim()});
   }
   reconcile(model,base,page,edited);
   const final=fieldsFor(model,page);
   for(const [path,e] of edits){
    const f=final.get(path);
    if(!f?.active)reject('DEPENDENCY',path,'此字段未启用，请先满足依赖项或在同一组中修改依赖项');
    if(!Object.is(f.inputValue,e.value))reject('DEPENDENCY',path,'本组编辑中相互关联的设置发生冲突');
   }
   const missing=[...final.values()].filter(f=>f.active&&!f.derived&&!edits.has(f.path)).map(f=>f.path);
   return {proposed:page,changes,known,missing};
  }catch(error){return {issue:modelIssue(error,page,edits.keys().next().value||'edits')};}
 }
 // Validate the whole proposed page, including every linked/derived field.
 // This is a single model snapshot, not a series of saves of invalid partial
 // layouts. Preserve selection, shared wiring, alternate banks and history.
 function project(model,state,saved,base,edits,literature=false){
  const review=model.legacyPlanIssue(saved);
  if(review?.field==='onLimit')return {issue:issue('DEPENDENCY','dc.strategy.onLimit',review.message)};
  const result=projectFields(model,base,edits,literature,state);
  if(result.issue)return result;
  const page=result.proposed;
  try{
   let edited;
   if(page.dc){
    model.dcSummary(page);
    model.dcTargetColumns(page);
    if(page.stress)model.stressCheck(page);
    // The preflight may supply a virtual body SMU to a dual-gate template.
    // Never write that synthetic mapping into the project.
    page.dc.bodyResource=saved.dc.bodyResource;
    page.terminals.forEach((term,i)=>{term.resource=saved.terminals[i].resource;});
   }
   if(page.kind==='time'&&model.isLegacyNativeTime(page.timing)){
    const ranges={};
    for(const {path,after} of result.changes){
     const match=/^terminals\.(\d+)\.minimumRangeA$/.exec(path);
     if(match)ranges[page.terminals[Number(match[1])].logical]=after;
    }
    edited=model.applyLegacyTime(model.select(state,page.id),page.id,page.timing,ranges);
   }else{
    if(page.timing)model.timedSummary(page.kind,page.timing,page.kind==='time'?model.smuTimedContext(page):undefined);
    edited=model.validate({...state,pages:state.pages.map(p=>p.id===page.id?page:p)});
   }
   const next=model.validate({...state,pages:edited.pages});
   result.proposed=next.pages.find(p=>p.id===saved.id);
   // An unusable table may be saved while someone types it; an edit made for them must be runnable.
   const table=result.proposed.timing?.steps?model.stepIssue(result.proposed):null;
   if(table)throw Object.assign(Error(table.message),{field:table.field});
   result.next=next;
   return result;
  }catch(error){return {issue:modelIssue(error,page,result.changes[0]?.path||'edits')};}
 }
 window.DKDSPluginModules.define(OWNER,'offlineParameters',Object.freeze({
  fields:(model,page)=>{const fields=fieldsFor(model,page);return fields?[...fields.values()]:null;},
  project,units:UNITS
 }),{replace:true});
})();

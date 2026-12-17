// R-20261217-001. A saved-page editor and an offline routine fixture, not an
// instrument runner. Its only inputs are the model and the unverified grid
// projected by ai-workflow. No controller, grant, credentials or transport.
(()=>{
 'use strict';
 const OWNER='com.dkts.keithley-4200';
 const copy=value=>JSON.parse(JSON.stringify(value));
 const marks={source:'offline-fixture',synthetic:true,hardwareVerified:false,canExecute:false};
 const units={setDV:'V',setGV:'V',plannedTimeS:'s',fixtureTimeS:'s',fixtureIdA:'A',fixtureReadbackV:null};
 const templates=['dc','transfer','output'],timedTemplates=['time','retention','pulse'];
 const stop=message=>{throw Error(message);};
 const issue=(code,path,reason,suggestion='对照 dkts_offline_page_get 的字段与依赖修正参数')=>({code,path,reason,suggestion});
 const MAX_POINTS=65536,BATCH=64,TICK_MS=40;
 const provenance={method:'seeded-grid-v1',firmware:null,readback:'none',
  sampleTimeSource:'synthetic 10 ms index clock; no hardware time or readback'};
 const mode='dc.strategy.mode',method=k=>'dc.terminals.'+k+'.segments.0.method';
 const read=(page,path)=>path.split('.').reduce((node,key)=>node[key],page);
 // These are editor/model envelopes, not installed ratings or DUT limits.
 // A virtual schedule uses the saved clock and the runtime's stateless model.
 // It never synthesizes installed module identities or prepares a live job.
 function timedFields(model,page){
  const template=model.templateOf(page),t=page.timing;
  if(!timedTemplates.includes(template)||!t)return null;
  const initial=model.add(model.initial(),template).pages.at(-1).timing,fields=[];
  function add(key,unit,min,max,options={}){
   const type=options.enum?'string':['count','ms'].includes(unit)?'integer':'number';
   const first=key.replace(/^segments\.\d+\./,'segments.0.');
   fields.push({path:'timing.'+key,type,unit,min,max,enum:null,dependency:null,...options,
    default:read(initial,first),value:read(t,key),storageType:'string'});
  }
  if(template==='time'){
   if(t.mode!==model.SMU_TIMED_MODE||t.events?.length!==1||t.events[0].terminal!=='D'||t.events[0].quantity!=='Current'||
     Object.keys(t.biasRelations||{}).length||['D','G'].some(k=>t.sourceModes?.[k]!=='voltage'))return null;
   add('sampleStepS','s',0.001,3600,{rule:'Whole milliseconds. Effective interval may be longer than requested.'});
   add('cycles','count',1,10000,{rule:'Total reads limited by the saved time model'});
   add('integrationPreset',null,null,null,{enum:['instrument','short','medium','long']});
   for(const [i] of t.segments.entries()){
    add('segments.'+i+'.durationS','s',0.001,3600,{rule:'Whole milliseconds; includes edge, read span and margin'});
    for(const k of ['D','G'])add('segments.'+i+'.bias.'+k,'V',-210,210);
   }
  }else if(template==='retention'){
   if(t.readType!=='scheduled'||t.instrument!=='smu'||t.sourceMode!=='voltage'||t.terminal!=='D')return null;
   add('readV','V',-21,21);add('complianceA','A',1e-10,1.05);
   add('points','count',1,4096);add('spacing',null,null,null,{enum:['log','linear']});
   add('firstS','s',0,null,{rule:'Strictly positive for log spacing'});
   add('lastS','s',0,null,{rule:'Equal to firstS for one window; otherwise later'});
   add('windowS','s',1e-8,null,{rule:'No overlap. Each window must contain a sample'});
   add('rateHz','Hz',0.001,1000);add('readSettleS','s',0,100);
   add('hold',null,null,null,{enum:['off','on']});
  }else{
   if(!['sweep','smu-sweep'].includes(t.testMode)||t.terminal!=='D'||
      t.testMode==='sweep'&&model.pmuSweepRequirement(t))return null;
   const smu=model.pulseSweepSettings(t,'smu-sweep').smu;
   if(!smu||smu.segments?.length||smu.direction!=='forward'||smu.gateRole!=='off')return null;
   // The editor keeps separate PMU and SMU timing. Show the actual SMU
   // defaults without reinterpreting PMU microsecond widths as milliseconds.
   const effective=model.pulseSweepSettings(initial,'smu-sweep').smu;
   for(const key of ['start','stop','step','onMs','offMs','drainLimitA']){
    const bias=['start','stop','step'].includes(key),ms=key.endsWith('Ms'),step=key==='step';
    const path='timing.'+(bias&&t.testMode==='sweep'?'':'smu.')+key;
    fields.push({path,type:ms?'integer':'number',unit:bias?'V':ms?'ms':'A',min:bias?(step?-42:-21):ms?5:0,
     max:bias?(step?42:21):ms?20000:1,exclusiveMin:!bias&&!ms,enum:null,dependency:null,
     rule:'SMU amplitude sweep, ≤256 pulses and ≤120 s programmed waits',default:effective[key],value:smu[key],storageType:'string'});
   }
  }
  return fields;
 }
 function timingGrid(model,page,sweepProgram,remaining=MAX_POINTS){
  const t=page.timing,kind=model.templateOf(page);
  if(!timedFields(model,page))return {compiled:false,issue:issue('UNSUPPORTED','templateId','此页不属于支持的 SMU 采样、保持或单段脉冲合成网格','调用 dkts_preview 查看已保存模型')};
  const port=key=>page.terminals.find(t=>t.logical===key)?.resource;
  if(!/^SMU[12]$/.test(port('D'))||!/^SMU[12]$/.test(port('G'))||port('D')===port('G')||port('S')!=='GNDU'||port('B')!=='None')
   return {compiled:false,issue:issue('UNSUPPORTED','ports','此合成拓扑仅支持 D/G 分用 SMU1/2、S 为 GNDU、B 留空')};
  const samples=[];
  let durationS,profile,points;
  const allow=n=>Number.isSafeInteger(n)&&n>0&&n<=remaining;
  try{
   if(kind==='time'){
    const {plan,channels,cycles}=sweepProgram().smuTimed;
    const levels=role=>channels.find(c=>c.role===role&&c.mode==='voltage')?.levels;
    const d=levels('drain'),g=levels('gate');
    if(!d||!g)stop('仅支持 D / G 电压偏置');
    points=plan.readsPerCycle*cycles;
    durationS=plan.cycleMs*cycles/1000;
    profile={mode:'smu-timed',requestedStepMs:plan.requestedStepMs,effectiveStepMs:plan.stepMs,cycles,
     segments:plan.segments.map((s,i)=>({...s,setDV:d[i],setGV:g[i]}))};
    if(allow(points))for(let cycle=0;cycle<cycles;cycle++)for(const [i,s] of plan.segments.entries()){
     for(let j=0;j<s.readings;j++)samples.push({cycle:cycle+1,segment:i+1,setDV:d[i],setGV:g[i],
      plannedTimeS:(plan.cycleMs*cycle+s.startMs+s.firstReadMs+j*plan.stepMs)/1000});
    }
   }else if(kind==='retention'){
    const plan=model.timedSummary('retention',t);
    points=plan.totalPoints;durationS=plan.durationS;
    profile={mode:'scheduled-smu',readV:plan.readV,windows:plan.windows.length,rateHz:plan.rateHz,hold:plan.hold,
     firstWindow:plan.windows[0],lastWindow:plan.windows.at(-1)};
    if(allow(points))for(const w of plan.windows)for(let j=0;j<w.count;j++)
     samples.push({window:w.index,sample:j+1,setDV:plan.readV,setGV:null,plannedTimeS:w.startS+j/plan.rateHz});
   }else{
    const plan=model.timedSummary('pulse',model.pulseSweepSettings(t,'smu-sweep'));
    points=plan.points;const periodMs=plan.onMs+plan.offMs;
    durationS=points*periodMs/1000;
    profile={mode:'smu-sweep',start:plan.start,stop:plan.stop,step:plan.step,onMs:plan.onMs,offMs:plan.offMs,
     drainLimitA:plan.drainLimitA,origin:'programmed pulse starts, not measured sample times'};
    if(allow(points))for(let i=0;i<points;i++)samples.push({pulse:i+1,setDV:i===points-1?plan.stop:plan.start+i*plan.step,
     setGV:null,plannedTimeS:i*periodMs/1000});
   }
   if(!allow(points))return {compiled:false,issue:issue('FIXTURE_LIMIT','routineId','本次合成网格超过 65,536 点或为空','请分批或减少采样')};
   if(samples.length!==points||samples.some(r=>!Number.isFinite(r.setDV)||!Number.isFinite(r.plannedTimeS)||
      r.setGV!==null&&!Number.isFinite(r.setGV)))stop('时序投影无法核对');
   const voltage=kind==='pulse',x={terminal:voltage?'D':'T',unit:voltage?'V':'s',points,
    start:voltage?profile.start:samples[0].plannedTimeS,stop:voltage?profile.stop:samples.at(-1).plannedTimeS};
   return {...marks,compiled:true,compilation:'fixture-schedule',instrumentCompiled:false,points,profile,x,p:null,
    programmedDurationS:durationS,samples};
  }catch(error){return {compiled:false,issue:issue('MODEL_CHECK','timing'+(error.field?'.'+error.field:''),error.message)};}
 }
 function schema(model,page){
  if(page.timing)return timedFields(model,page);
  const templateId=model.templateOf(page);
  if(!templates.includes(templateId)||page.kind!=='dc'||page.stress||page.dc?.preset!=='optimized')return null;
  const initial=model.add(model.initial(),templateId).pages.at(-1),fields=[];
  function add(path,unit,min,max,options={}){
   const type=options.enum?'string':unit==='count'?'integer':'number';
   fields.push({path,type,unit,min,max,enum:null,dependency:null,...options,
    default:read(initial,path),value:read(page,path),storageType:'string'});
  }
  for(const k of ['D','G']){
   const terminal=page.dc.terminals[k],prefix='dc.terminals.'+k+'.',seg=prefix+'segments.0.';
   if(terminal.mode!=='voltage'||terminal.segments.length!==1||terminal.role!==initial.dc.terminals[k].role)return null;
   add(prefix+'limitI','A',0,1.05,{exclusiveMin:true,rule:'|V| > 21 V requires limitI ≤ 0.105 A'});
   if(terminal.role==='CONDITION')add(seg+'value','V',-210,210);
   else{
    add(seg+'method',null,null,null,{enum:['step','points']});
    add(seg+'start','V',-210,210);add(seg+'stop','V',-210,210,{rule:'stop ≠ start'});
    add(seg+'step','V',-420,420,{dependency:{path:method(k),equals:'step'},rule:'(stop-start)/step must be an integer in [1,4095]'});
    add(seg+'points','count',2,4096,{dependency:{path:method(k),equals:'points'}});
   }
  }
  add('dc.strategy.hold','s',0,655.3);
  add(mode,null,null,null,{enum:['global','local']});
  add('dc.strategy.delay','s',0,6.553,{dependency:{path:mode,equals:'local'}});
  add('dc.strategy.integrationPreset',null,null,null,{enum:['fast','normal','quiet'],dependency:{path:mode,equals:'local'}});
  return fields;
 }
 const active=(page,f)=>!f.dependency||read(page,f.dependency.path)===f.dependency.equals;
 // Explicit, typed field paths. No generic object traversal of caller keys.
 // Dependencies are evaluated on the whole proposed edit, not in input order.
 function projectFields(model,page,edits,literature=false){
  const fields=schema(model,page);
  if(!fields)return {issue:issue('UNSUPPORTED','templateId','仅支持默认单段 DC、转移、输出、时间偏置、计划保持和 SMU 脉冲子集')};
  if(!Array.isArray(edits)||(!literature&&!edits.length)||edits.length>fields.length)
   return {issue:issue('FIELDS','edits','请按当前页的字段列表提交一组不同的字段')};
  const proposed=copy(page),known=[],changes=[],seen=new Set();
  for(const edit of edits){
   const path=edit?.path,field=fields.find(f=>f.path===path);
   if(!field||seen.has(path)||Object.keys(edit).some(k=>!['path','value','unit',...(literature?['source']:[])].includes(k)))
    return {issue:issue('FIELD',typeof path==='string'?path:'edits','字段路径无效、重复或不在当前模板中')};
   seen.add(path);
   const {value,unit,source}=edit;
   if((unit??null)!==field.unit)return {issue:issue('UNIT',path,'单位须为 '+(field.unit||'无'))};
   if(field.enum?!field.enum.includes(value):!Number.isFinite(value)||field.type==='integer'&&!Number.isInteger(value)||
     field.min!==null&&value<field.min||field.max!==null&&value>field.max||field.exclusiveMin&&value===field.min)
    return {issue:issue('RANGE',path,'类型、选项或数值超出当前离线模型范围')};
   if(literature){
    if(typeof source!=='string'||!source.trim()||source.length>256)
     return {issue:issue('SOURCE',path,'每个已知条件均需标注来源','标注文献及页码/图号；未报告的条件请省略')};
    known.push({path,value,unit:field.unit,source:source.trim()});
   }
   if(path.startsWith('timing.smu.')&&!proposed.timing.smu)
    proposed.timing.smu=copy(model.pulseSweepSettings(proposed.timing,'smu-sweep').smu);
   const keys=field.path.split('.'),leaf=keys.pop(),node=keys.reduce((obj,key)=>obj[key],proposed);
   if(node[leaf]!==String(value))changes.push({path,before:node[leaf],after:String(value),unit:field.unit});
   node[leaf]=String(value);
  }
  const inactive=fields.find(f=>seen.has(f.path)&&!active(proposed,f));
  if(inactive)return {issue:issue('DEPENDENCY',inactive.path,'此字段未启用，请先满足依赖项或在同一组中修改依赖项')};
  const missing=fields.filter(f=>active(proposed,f)&&!seen.has(f.path)).map(f=>f.path);
  return {proposed,changes,known,missing};
 }
 // Also called inside the workspace transaction. Only the intended operation
 // may reach the undo stack. No port changes or historical table mutation.
 const deviceFields=['material','structure','geometry','wiring','limitsNote','references','notes'];
 function change(model,state,{kind,input}){
  if(kind==='deviceNote'){
   const {deviceId,fields}=input,next=copy(state),device=next.devices.find(d=>d.id===deviceId);
   if(!device||!fields||typeof fields!=='object'||Array.isArray(fields)||!Object.keys(fields).length)
    stop('deviceId / fields：请指定器件和非空批注');
   const current=device.experimentContext||{version:0,fields:{}},values={...current.fields},changed=[];
   for(const [key,value] of Object.entries(fields)){
    if(!deviceFields.includes(key)||typeof value!=='string'||value.length>2048||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value))
     stop('fields.'+key+'：只支持已声明的文字批注，不接受硬件设置或授权');
    const normalized=value.trim();
    if((values[key]||'')===normalized)continue;
    if(normalized)values[key]=normalized;else delete values[key];
    changed.push(key);
   }
   if(!changed.length)return {issue:issue('UNCHANGED','fields','器件批注没有变化')};
   const version=current.version+1;
   if(!Number.isSafeInteger(version)||version<1)stop('器件批注版本无效');
   device.experimentContext={version,fields:values};
   return {next:model.validate(next),message:'AI 更新器件批注：'+device.name,
    receipt:{deviceId,contextVersion:version,changed,edited:true,limitsAuthorized:false}};
  }
  if(kind==='deviceEdit'){
   const {deviceId,name}=input,device=state.devices.find(d=>d.id===deviceId);
   if(!device||typeof name!=='string'||!name.trim()||name.length>64||/[\u0000-\u001f\u007f-\u009f\u2028\u2029\ud800-\udfff]/u.test(name)||
     state.devices.some(d=>d.name.trim()===name.trim()))stop('deviceId / name：请选择当前器件和不同的单行名称');
   return {next:model.editDevice(state,{name:name.trim()},deviceId),message:'AI 重命名器件：'+name.trim(),
    receipt:{deviceId,previousName:device.name,name:name.trim(),edited:true}};
  }
  const {pageId}=input,page=state.pages.find(p=>p.id===pageId);
  if(!page)stop('pageId：请选择当前工程中的测试');
  const routineId=page.routineId;
  if(kind==='pageDelete')return {next:model.remove(state,pageId),message:'AI 移除测试设置：'+page.name,
   receipt:{pageId,routineId,deleted:true,measurementsDeleted:false}};
  if(kind!=='offlineEdit')stop('未知的离线编辑操作');
  const result=projectFields(model,page,input.edits);
  if(result.issue)return result;
  if(!result.changes.length)return {issue:issue('UNCHANGED','edits','测试设置没有变化')};
  try{
   const edited=page.timing?model.editTiming(model.select(state,pageId),result.proposed.timing):
    model.editDc(model.select(state,pageId),result.proposed.dc);
   const next=model.validate({...state,pages:edited.pages});
   return {next,message:'AI 离线参数：'+page.name,receipt:{pageId,routineId,edited:true,changes:result.changes}};
  }catch(error){
   if(page.timing)return {issue:issue('MODEL_CHECK','timing'+(error.field?'.'+error.field:''),error.message)};
   const key=String(error.field||'').replace(/^([DG])\./,'terminals.$1.').replace(/^(hold|delay|integration)$/,'strategy.$1');
   return {issue:issue('MODEL_CHECK',key?'dc.'+key:'dc',error.message||'参数未通过编辑器校验')};
  }
 }

 // Deterministic test vectors, NOT a DUT model. Use the compiler's actual
 // vectors, including its exact endpoints; don't rebuild the grid from text.
 function point(job){
  const {plan,seed,scenario}=job,n=job.rows.length+1,loop=Math.floor((n-1)/plan.pointsPerLoop)+1;
  const local=(n-1)%plan.pointsPerLoop,stage=plan.stages.find(s=>local<s.end);
  const pointIndex=local-(stage.end-stage.points),ix=pointIndex%stage.x.points,ip=Math.floor(pointIndex/stage.x.points);
  const sample=stage.samples?.[pointIndex];
  const x=stage.xValues?.[ix],other=stage.p?stage.pValues[ip]:stage.fixed?.value;
  const setDV=sample?sample.setDV:stage.x.terminal==='D'?x:other,setGV=sample?sample.setGV:stage.x.terminal==='G'?x:other;
  const quality=scenario==='quality',j=pointIndex+1;
  const fixtureStatus=quality?({2:'C',3:'unknown',4:'missing',5:'parse-error'}[j]||'N'):'N';
  const noise=(((Math.imul((seed^Math.imul(n,2654435761)),1664525)+1013904223)>>>0)/4294967296-0.5)*1e-11;
  const jump=quality&&j>=7?4e-8:0,drift=quality?(j-1)*1e-10:0;
  const value=1e-7*setDV+2e-8*(setGV??0)+1e-9+noise+drift+jump;
  return {source:'offline-fixture',synthetic:true,simulationId:job.id,index:n,loop,stageIndex:stage.index,
   pageId:stage.savedPageId,xIndex:ix+1,pIndex:stage.p?ip+1:null,...sample,setDV,setGV,fixtureReadbackV:null,
   fixtureTimeS:(n+(quality&&n>=6?2:0))/100,fixtureIdA:['missing','parse-error'].includes(fixtureStatus)?null:value,
   fixtureStatus,injectedDriftA:drift,injectedOffsetA:jump};
 }
 const counter={N:'normal',C:'compliance',unknown:'unknown',missing:'missing','parse-error':'parseErrors'};
 function countSample(counts,row,prior){
  counts[counter[row.fixtureStatus]]++;
  if(prior&&Math.abs((row.fixtureTimeS-prior.fixtureTimeS)-0.01)>1e-9)counts.intervalAnomalies++;
 }
 function quality(rows){
  const counts={normal:0,compliance:0,unknown:0,missing:0,parseErrors:0,intervalAnomalies:0};
  for(let i=0;i<rows.length;i++)countSample(counts,rows[i],rows[i-1]);
  return counts;
 }
 function fit(rows,terminal){
  const finite=rows.filter(r=>Number.isFinite(r.fixtureIdA)),n=finite.length;
  const result={sampleCount:n,excludedNoNumericValue:rows.length-n,quality:quality(rows),xUnit:terminal==='T'?'s':'V',yUnit:'A',xTerminal:terminal,
   policy:'All numerical samples, including C, unknown and injected discontinuities. Not evidence of a device mechanism.',
   models:[],meanA:null,largestAdjacentDeltaA:null};
  if(!n)return result;
  const x=r=>terminal==='T'?r.plannedTimeS:r['set'+terminal+'V'],y=r=>r.fixtureIdA;
  const sum=f=>finite.reduce((s,r)=>s+f(r),0),mx=sum(x)/n,my=sum(y)/n;
  result.meanA=my;
  for(let i=1;i<rows.length;i++){
   const delta=Number.isFinite(y(rows[i]))&&Number.isFinite(y(rows[i-1]))?y(rows[i])-y(rows[i-1]):null;
   if(delta!==null&&(result.largestAdjacentDeltaA===null||Math.abs(delta)>Math.abs(result.largestAdjacentDeltaA))){
    result.largestAdjacentDeltaA=delta;result.deltaAt=rows[i].index;
   }
  }
  // Require at least one residual degree of freedom; never substitute a
  // zero slope for a singular grid. Both candidates use the same samples.
  const xx=sum(r=>x(r)**2),center=sum(r=>(x(r)-mx)**2);
  function candidate(equation,slope,intercept){
   const rmseA=Math.sqrt(sum(r=>(y(r)-slope*x(r)-intercept)**2)/n);
   if([slope,intercept,rmseA].every(Number.isFinite))result.models.push({...(terminal==='T'?{equation:equation.replace('V','t'),slopeAperS:slope}:{equation,slopeAperV:slope}),interceptA:intercept,rmseA});
  }
  if(n>=2&&xx>0)candidate('I = a·V',sum(r=>x(r)*y(r))/xx,0);
  if(n>=3&&center>0){
   const slope=sum(r=>(x(r)-mx)*(y(r)-my))/center;
   candidate('I = a·V + b',slope,my-slope*mx);
  }
  return result;
 }
 function selectCurve(job,{stageIndex,loop=1,pIndex=1}){
  const stage=job.plan.stages[stageIndex-1];
  if(!stage||![stageIndex,loop,pIndex].every(i=>Number.isSafeInteger(i)&&i>=1)||
    loop>job.plan.loops||pIndex>(stage.p?.points??1))stop('选择范围超出本次模拟的阶段、循环或外层扫描');
  const start=(loop-1)*job.plan.pointsPerLoop+stage.end-stage.points+(pIndex-1)*stage.x.points;
  const rows=job.rows.slice(start,start+stage.x.points);
  return {stage,rows,summary:{simulationId:job.id,basis:job.plan.basis,pageId:stage.savedPageId,stageIndex,loop,
   pIndex:stage.p?pIndex:null,expected:stage.x.points,available:rows.length,state:job.state,
   ...fit(rows,stage.x.terminal)}};
 }
 function compare(current,prior){
  if(current.stage.savedPageId!==prior.stage.savedPageId||current.stage.x.terminal!==prior.stage.x.terminal||
     current.summary.basis.savedRoutineId!==prior.summary.basis.savedRoutineId)
   stop('只对照同一流程、测试和 X 轴的历史合成曲线');
  const key=r=>r.setDV+','+r.setGV+(current.stage.x.terminal==='T'?','+r.plannedTimeS:'');
  const previous=new Map(prior.rows.map(r=>[key(r),r.fixtureIdA]));
  let matched=0,paired=0,sum=0,max=null;
  for(const row of current.rows){
   if(!previous.has(key(row)))continue;
   matched++;
   const y=previous.get(key(row));
   if(!Number.isFinite(y)||!Number.isFinite(row.fixtureIdA))continue;
   const delta=row.fixtureIdA-y;
   paired++;sum+=delta;max=Math.max(max,Math.abs(delta));
  }
  return {previous:prior.summary,pairing:current.stage.x.terminal==='T'?'exact time, setDV and setGV; no interpolation':'exact setDV and setGV; no interpolation; current minus previous',
   matched,paired,meanDeltaA:paired?sum/paired:null,maxAbsoluteDeltaA:max};
 }
 function create({model,object,edit,readPage,validatePage,compile,cursor,project,timeout,publish,hasArchive}){
  const str={type:'string'},int={type:'integer'},base={tabId:str,revision:{...int,minimum:0}};
  const required=p=>object(p,Object.keys(p)),page={...base,pageId:str},routine={...base,routineId:str};
  const fields={path:str,value:{},unit:{type:'string',enum:['V','A','s','ms','Hz','count']}};
  const list=(items,minItems=1)=>({type:'array',items,minItems,maxItems:24});
  const edits=list(object(fields,['path','value']));
  const editSchemas={deviceEdit:required({...base,deviceId:str,name:{...str,minLength:1,maxLength:64}}),
   deviceNote:required({...base,deviceId:str,fields:object(Object.fromEntries(deviceFields.map(k=>[k,{...str,maxLength:2048}])))}),
   pageDelete:required(page),offlineEdit:required({...page,edits})};
  const reference={tabId:str,simulationId:str},index={...int,minimum:1};
  const literature=required({pageId:str,conditions:list(object({...fields,source:str},['path','value','source']),0)});
  const input={
   get:required(page),paper:required({...base,...literature.properties}),estimate:required(routine),
   begin:object({...routine,requestId:{...str,minLength:1,maxLength:96},seed:{...int,minimum:0,maximum:4294967295},
    scenario:{...str,enum:['clean','quality']},literature},[...Object.keys(routine),'requestId']),
   status:required(reference),list:required({tabId:str}),
   read:object({...reference,offset:{...int,minimum:0},limit:{...index,maximum:128},settingsStage:index},Object.keys(reference)),
   analyze:object({...reference,stageIndex:index,loop:index,pIndex:index,compareWith:str},[...Object.keys(reference),'stageIndex']),
   archive:object({...reference,comparison:object({stageIndex:index,loop:index,pIndex:index,compareWith:str},['stageIndex','compareWith'])},Object.keys(reference))
  };
  const descriptor=()=>({schema:'dkts.offline-page.v1',hardwareVerified:false,canExecute:false,
   scope:'Optimized DC, transfer, output, SMU time bias, scheduled SMU retention or simple SMU pulse. D/G on separate SMU1/2, S=GNDU, B=None. Planning envelope, NOT device limits.',
   completeValidationSchema:false,editCommand:'dkts.offline_page_edit'});
  function describe(){
   return {schema:'dkts.offline-routine.v1',provider:OWNER,...marks,session:'open project + originating Agent/MCP channel',
    templates:[...templates,...timedTemplates],limits:{points:MAX_POINTS,stages:32,readBatch:128},
    commands:{schema:'dkts.offline_page_get',edit:'dkts.offline_page_edit',validateAndPreview:'dkts.offline_routine_estimate',
     begin:'dkts.offline_routine_begin',status:'dkts.offline_routine_status',cancel:'dkts.offline_routine_cancel',
     results:'dkts.offline_routine_read',analyze:'dkts.offline_routine_analyze',archive:'dkts.offline_routine_archive'}};
  }
  function editContract(page){
   const fields=schema(model,page);
   if(!fields)return null;
   // Keep the old storage schema's promise: never include saved values.
   return {...descriptor(),fields:fields.map(({value,...field})=>field)};
  }
  function get(args){
   return readPage(args,input.get,(state,page)=>{
    const fields=schema(model,page),check=validatePage(state,page);
    return {...descriptor(),basis:args,templateId:model.templateOf(page),ports:state.portMapping,
     fields:fields?.map(f=>({...f,active:active(page,f)}))||[],supported:!!fields,validation:check};
   });
  }
  function paper(args){
   return readPage(args,input.paper,(state,page)=>{
    const p=projectFields(model,page,args.conditions,true);
    const result={...descriptor(),basis:{tabId:args.tabId,revision:args.revision,pageId:args.pageId},
     saved:false,readyForFixture:false,sourceVerified:false,hardwareMatch:'unknown',unverified:['wiring','firmware','device limits']};
    if(p.issue)return {...result,issue:p.issue};
    result.known=p.known;result.missing=p.missing;result.changes=p.changes;
    if(p.missing.length)return {...result,issue:issue('MISSING_CONDITIONS',p.missing[0],'未报告或未确认的条件不能用默认值代替','补充来源，或明确区分另行假设的合成对照')};
    const check=validatePage(state,p.proposed);
    if(!check.compiled)return {...result,issue:check.issue};
    return {...result,readyForFixture:true,plan:check,edits:p.known.map(({source,unit,...f})=>unit?{...f,unit}:f)};
   });
  }
  function apply(state,changeRequest){
   const result=change(model,state,changeRequest);
   if(result.issue||changeRequest.kind!=='offlineEdit')return result;
   const updated=result.next.pages.find(p=>p.id===changeRequest.input.pageId);
   const validation=validatePage(result.next,updated);
   if(!validation.compiled)return {issue:validation.issue};
   result.receipt.validation=validation;
   return result;
  }

  // Keep finished and interrupted prefixes with the originating open project.
  // Editing can interrupt an active simulation, but never changes prior samples.
  const sessions=new WeakMap(),fallback=new Map();
  let activeJob=null,disposed=false,serial=0;
  function session(owner){
   const byOwner=typeof owner==='object'&&owner?sessions:fallback;
   if(!byOwner.has(owner))byOwner.set(owner,new Map());
   return byOwner.get(owner);
  }
  function verify(args,spec){
   if(!args||typeof args!=='object'||Array.isArray(args)||spec.required.some(k=>!Object.hasOwn(args,k))||
     Object.keys(args).some(k=>!Object.hasOwn(spec.properties,k)))stop('离线流程参数不完整或含额外字段');
  }
  function access(args,execution,spec){
   verify(args,spec);
   if(disposed||!['studio-ai-agent','studio-mcp'].includes(execution?.source)||!execution.executionId?.trim()||
      args.tabId!==cursor().tabId||!project())stop('请从当前工程的 AI Agent 或 MCP 通道查询离线任务');
   return session(project());
  }
  function finish(job,state,problem){
   if(job?.state!=='running')return;
   job.state=state;job.issue=problem;
   const ticket=job.ticket;job.ticket=null;
   if(activeJob===job)activeJob=null;
   try{ticket?.off?.();}catch{/* A queued callback no longer owns this job. */}
  }
  function invalidate(){
   finish(activeJob,'interrupted',issue('CONTEXT_CHANGED','revision','工程切换、编辑或关闭','已保留本会话内的合成前缀；不自动续跑'));
  }
  function checkJob(job){
   if(job?.state!=='running')return;
   try{
    const now=cursor(),basis=job.plan.basis;
    if(job.owner!==project()||basis.tabId!==now.tabId||basis.revision!==now.revision)return invalidate();
   }catch{return invalidate();}
   const elapsed=Date.now()-job.started;
   if(elapsed<0||elapsed>=120000)finish(job,'failed',issue('FIXTURE_TIMEOUT',null,'离线回放超时','查询已产生的合成前缀，不自动重试'));
  }
  function schedule(job){
   const ticket={};job.ticket=ticket;
   const failed=()=>finish(job,'failed',issue('FIXTURE_TIMER',null,'回放计时器不可用','查询已产生的合成前缀，不自动重试'));
   const tick=()=>{
    if(job!==activeJob||job.state!=='running'||ticket!==job.ticket)return;
    job.ticket=null;
    if(!ticket.off)return failed();
    checkJob(job);if(job.state!=='running')return;
    const end=Math.min(job.plan.totalPoints,job.rows.length+BATCH);
    while(job.rows.length<end){
     const row=point(job);
     countSample(job.counts,row,job.rows.at(-1));job.rows.push(row);
    }
    if(end===job.plan.totalPoints)finish(job,'completed');else schedule(job);
   };
   try{
    const off=timeout(tick,TICK_MS);
    if(typeof off!=='function')return failed();
    if(ticket===job.ticket)ticket.off=off;else off();
   }catch{failed();}
  }
  function summary(job){
   const {totalPoints:expected,basis,loops,pointsPerLoop}=job.plan,processed=job.rows.length,counts=job.counts;
   const received=processed-counts.missing-counts.parseErrors;
   return {...marks,schema:'dkts.offline-routine.v1',simulationId:job.id,requestId:job.requestId,basis,seed:job.seed,
    scenario:job.scenario,state:job.state,loops,pointsPerLoop,expected,processed,received,notGenerated:expected-processed,
    complete:job.state==='completed'&&received===expected,quality:counts,issue:job.issue||null,
    resultArtifactId:job.artifactId||null,startedAt:job.started,timeSource:'host-ms; sample times use a synthetic clock'};
  }
  function planFor(args){
   const {tabId,revision,routineId}=args;
   let grids;
   const plan=compile({tabId,revision,routineId,diagnoseAll:true},stages=>{grids=stages;});
   if(!plan.compiled)return plan;
   let end=0,wait=0;
   for(const stage of grids){
    end+=stage.points;stage.end=end;
    stage.configuredWaitS=stage.programmedDurationS??stage.holdS+stage.delayS*stage.points;
    wait+=stage.configuredWaitS;
   }
   return {...plan,stages:grids,configuredWaitS:wait*plan.loops,
    estimateBasis:grids.some(s=>s.samples)?'Configured DC waits + programmed clock durations per loop. Not an instrument runtime or guarantee.':'Σ(hold + points × delay) × loops; configured waits only. Integration, readback, settling and overhead unknown.',
    fixtureCapacity:MAX_POINTS,withinFixtureCapacity:plan.totalPoints<=MAX_POINTS};
  }
  function estimate(args){
   verify(args,input.estimate);
   const plan=planFor(args);
   if(!plan.compiled)return plan;
   return {...plan,stages:plan.stages.map(({xValues,pValues,samples,settings,...s})=>s)};
  }
  function begin(args,execution){
   const jobs=access(args,execution,input.begin),owner=project();
   const {requestId,seed=1,scenario='clean',literature}=args;
   if(typeof requestId!=='string'||!requestId.trim()||requestId.length>96||!Number.isSafeInteger(seed)||
      seed<0||seed>4294967295||!['clean','quality'].includes(scenario))stop('请指定有效的 requestId、无符号 32 位整数种子和场景');
   const key=JSON.stringify([args.revision,args.routineId,seed,scenario,literature]);
   checkJob(activeJob);
   const prior=[...jobs.values()].find(j=>j.origin===execution.source&&j.requestId===requestId);
   if(prior){
    if(prior.key!==key)stop('requestId 已用于其他参数；请核对既有结果');
    return summary(prior);
   }
   if(activeJob)stop('已有流程正在离线模拟，请先查询或取消');
   const plan=planFor(args);
   const rejected=problem=>({...marks,state:'rejected',issue:problem});
   if(!plan.compiled)return {...rejected(plan.issue),issues:plan.issues};
   if(!plan.withinFixtureCapacity)return rejected(issue('FIXTURE_LIMIT','routineId','单次回放限 65,536 点，未截断或启动','减少点数或循环数，或仅查看计划'));
   let evidence=null;
   if(Object.hasOwn(args,'literature')){
    verify(literature,input.begin.properties.literature);
    if(!plan.stages.some(s=>s.savedPageId===literature.pageId))stop('文献所指测试不属于本流程');
    const report=paper({tabId:args.tabId,revision:args.revision,...literature});
    if(!report.readyForFixture)return rejected(report.issue);
    if(report.changes.length)return rejected(issue('NOT_APPLIED',report.changes[0].path,'文献条件与已保存设置不一致','先审阅并应用 dkts_offline_literature_check 返回的 edits，再核对版本'));
    evidence={pageId:literature.pageId,known:report.known,sourceVerified:false,hardwareMatch:'unknown'};
   }
   const job={id:'fixture-routine-'+Date.now().toString(36)+'-'+(++serial),origin:execution.source,
    owner,key,requestId,seed,scenario,plan,evidence,state:'running',started:Date.now(),rows:[],counts:quality([])};
   jobs.set(job.id,job);activeJob=job;schedule(job);
   return summary(job);
  }
  function lookup(args,execution,spec=input.status){
   const job=access(args,execution,spec).get(args.simulationId);
   if(!job||job.origin!==execution.source)stop('此合成结果不属于当前工程或调用通道');
   checkJob(job);
   return job;
  }
  function readResult(args,execution){
   const job=lookup(args,execution,input.read),{offset=0,limit=32,settingsStage}=args;
   if(!Number.isSafeInteger(offset)||offset<0||offset>job.rows.length||!Number.isSafeInteger(limit)||limit<1||limit>128)
    stop('offset 应在已生成行的范围内，limit 限 1–128 行');
   const rows=job.rows.slice(offset,offset+limit);
   const batch={...summary(job),offset,rows,units,available:job.rows.length,nextOffset:offset+rows.length<job.rows.length?offset+rows.length:null,
    ...provenance,
    stages:job.plan.stages.map(({index,templateId,savedPageId,points})=>({index,templateId,savedPageId,points})),literature:job.evidence};
   if(settingsStage!==undefined){
    const stage=job.plan.stages[settingsStage-1];
    if(!Number.isInteger(settingsStage)||!stage)stop('找不到所选阶段');
    const {xValues,pValues,samples,...snapshot}=stage;batch.stageSnapshot=snapshot;
   }
   return batch;
  }
  function terminal(job){
   if(job.state==='running')stop('请先等待回放终止或取消；进度请用 dkts_offline_routine_status');
   return job;
  }
  function analyze(args,execution){
   const job=terminal(lookup(args,execution,input.analyze)),current=selectCurve(job,args);
   const result={...marks,...current.summary,units};
   if(Object.hasOwn(args,'compareWith')){
    const prior=terminal(lookup({tabId:args.tabId,simulationId:args.compareWith},execution));
    const at=prior.plan.stages.find(s=>s.savedPageId===current.stage.savedPageId);
    if(!at)stop('对照任务不含同一测试');
    result.comparison=compare(current,selectCurve(prior,{...args,stageIndex:at.index}));
    result.comparison.sameFixture=job.seed===prior.seed&&job.scenario===prior.scenario;
    result.comparison.previousSettings=copy(at.settings);
    result.comparison.previousSeed=prior.seed;result.comparison.previousScenario=prior.scenario;
   }
   return result;
  }
  // Derived curves are projections, not replacements for the retained rows.
  // Every point, including a missing observation, retains its original index.
  function prediction(row,fit){
   const predictedA=fit.models.map(m=>(fit.xTerminal==='T'?m.slopeAperS*row.plannedTimeS:m.slopeAperV*row['set'+fit.xTerminal+'V'])+m.interceptA);
   return {index:row.index,predictedA,residualA:predictedA.map(y=>row.fixtureIdA===null?null:row.fixtureIdA-y)};
  }
  function archive(args,execution){
   const job=terminal(lookup(args,execution,input.archive));
   const options=args.comparison;
   if(Object.hasOwn(args,'comparison'))verify(options,input.archive.properties.comparison);
   const selection=options?JSON.stringify([options.compareWith,options.stageIndex,options.loop??1,options.pIndex??1]):null;
   if(job.artifactId){
    if(!hasArchive(job.artifactId))stop('已归档的合成结果被移除，请核对工程历史；不自动恢复或覆盖');
    if(selection!==job.selection)stop('该模拟已归档，不能将另一组对照写入已保存的结果');
    return summary(job);
   }
   const snapshot=summary(job);
   const comparison=options?analyze({tabId:args.tabId,simulationId:job.id,...options},execution):null;
   // A separate analysis Artifact, never a measured table. Preserve even
   // partial rows, null slots, statuses, settings and all generated values.
   const id='dkts:offline:'+job.id;
   const curves=[],predictions=[];
   for(const stage of job.plan.stages){
    if(stage.end-stage.points>=job.rows.length)break;
    const curve=selectCurve(job,{stageIndex:stage.index});
    curves.push(curve.summary);
    for(const row of curve.rows)predictions.push(prediction(row,curve.summary));
   }
   const result=publish({id,name:'[合成 / Synthetic] '+job.id,source:{name:'offline-fixture',synthetic:true},
    metadata:{dataAssignments:[OWNER],synthetic:true,rawInstrumentResponse:false,offlineFixture:true},
    lineage:{role:'derived',producer:OWNER,operation:'offline-routine',parameters:{seed:job.seed,scenario:job.scenario,basis:job.plan.basis}},
    summary:{...snapshot,analysisScope:'First loop, first outer level per available stage only'},
    tables:[{name:'synthetic-fixture',rows:job.rows},{name:'derived-curve-summary',rows:curves},
     {name:'derived-predictions-and-residuals',rows:predictions}],
    payload:{...marks,...provenance,units,plan:job.plan,literature:job.evidence,analysis:comparison}});
   job.artifactId=result;job.selection=selection;
   return summary(job);
  }
  const action=(readOnly,description,spec,handler)=>[readOnly,description,spec,(args,execution)=>copy(handler(args,execution))];
  const write=(kind,description)=>action(false,description,editSchemas[kind],(args,e)=>edit(kind,args,e));
  const actions={
   device_annotate:write('deviceNote','Save optional device notes with revision and undo. Pass fields as strings; empty string clears one field. Descriptive limits or wiring are NOT authorization. No data or port changes.'),
   device_edit:write('deviceEdit','Rename a saved device by ID. Offline and undoable; no port, history or hardware change.'),
   page_delete:write('pageDelete','Remove only the saved test setup. Keeps data. Undoable, offline, never removes the last project page.'),
   offline_page_get:action(true,'Get saved DC or SMU timing fields, storage defaults, units, bounds and dependencies. Planning scope only; no preparation or authorization.',input.get,get),
   offline_page_edit:write('offlineEdit','Atomic offline DC or SMU timing edits from offline_page_get. Numbers require stated unit; omit unit on enum. Reject invalid field, dependency or grid before saving.'),
   offline_literature_check:action(true,'Check sourced model conditions against the selected page. Never fill missing conditions or verify actual hardware. Returns proposed edits only when complete.',input.paper,paper),
   offline_routine_estimate:action(true,'Validate and preview a saved DC or mixed SMU routine, waveforms, point counts and configured waits, not hardware time.',input.estimate,estimate),
   offline_routine_begin:action(false,'Simulate all saved DC or mixed SMU stages and loops. Unique requestId per experiment; same request is idempotent. Seed defaults to 1. clean or quality (C, unknown, missing, parse error, drift, jump). No device I/O.',input.begin,begin),
   offline_routine_list:action(true,'List this open project and channel’s synthetic routines, including cancelled or interrupted prefixes.',input.list,
    (a,e)=>[...access(a,e,input.list).values()].filter(j=>j.origin===e.source).map(j=>{checkJob(j);return summary(j);})),
   offline_routine_status:action(true,'Read synthetic progress or a terminal receipt, not hardware status.',input.status,(a,e)=>summary(lookup(a,e))),
   offline_routine_cancel:action(false,'Stop this synthetic routine only; retain the generated prefix. Never stops hardware.',input.status,
    (a,e)=>{const j=lookup(a,e);finish(j,'cancelled');return summary(j);}),
   offline_routine_read:action(true,'Read the exact synthetic rows by offset/limit (≤128). settingsStage optionally returns that stage’s saved settings.',input.read,readResult),
   offline_routine_analyze:action(true,'Fit two illustrative linear I–V or I–t models to one stage/loop/P curve (indices from 1). Compare exact setpoint pairs to a prior simulationId with compareWith. Not mechanism evidence.',input.analyze,analyze),
   offline_routine_archive:action(false,'Save this terminal synthetic result and derived curves once as an analysis Artifact, never as a measurement. Optional comparison: {stageIndex,compareWith,loop?,pIndex?}.',input.archive,archive)
  };
  return {actions,editSchemas,describe,editContract,apply,invalidate,dispose(){invalidate();disposed=true;fallback.clear();}};
 }
 window.DKDSPluginModules.define(OWNER,'offlineRoutine',Object.freeze({create,change,timingGrid}),{replace:true});
})();

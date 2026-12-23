// R-20261217-001. A saved-page editor and an offline routine fixture, not an
// instrument runner. Its only inputs are the model and the unverified grid
// projected by ai-workflow. No controller, grant, credentials or transport.
(()=>{
 'use strict';
 const OWNER='com.dkts.keithley-4200';
 const copy=value=>JSON.parse(JSON.stringify(value));
 const marks={source:'offline-fixture',synthetic:true,hardwareVerified:false,canExecute:false};
 const units={setDV:'V',setGV:'V',setSV:'V',setBV:'V',setDA:'A',setGA:'A',setSA:'A',setBA:'A',
  plannedTimeS:'s',stressElapsedS:'s',fixtureTimeS:'s',fixtureReadbackV:null,
  delayMs:'ms',averageS:'s',segmentStartV:'V',segmentStopV:'V',writeV:'V',pairedSegmentStartV:'V',pairedSegmentStopV:'V',
  windowStartS:'s',windowStopS:'s',windowStartTicks:'10 ns',windowStopTicks:'10 ns',segmentStartTicks:'10 ns',segmentStopTicks:'10 ns',
  pairedSegmentStartTicks:'10 ns',pairedSegmentStopTicks:'10 ns',pulseBaseV:'V',pulseLevelV:'V',partnerBaseV:'V',partnerLevelV:'V'};
 const signals={C:{field:'fixtureCapacitanceF',unit:'F'}};
 for(const key of ['d','g','s','b'])for(const q of ['I','V']){
  const unit=q==='I'?'A':'V',signal=q+key;
  signals[signal]={unit,field:'fixture'+signal+unit};
 }
 for(const {field,unit} of Object.values(signals)){
  units[field]=unit;units['injectedDrift'+unit]=unit;units['injectedOffset'+unit]=unit;
 }
 function observations(stage,sample){
  if(sample?.observations)return sample.observations;
  if(sample?.phase==='stress')return ['I'+sample.monitor.toLowerCase()];
  return stage.profile?.readback?.profile.outputs||stage.profile?.outputs||['Id'];
 }

 const stop=message=>{throw Error(message);};
 const issue=(code,path,reason,suggestion='对照 dkts_offline_page_get 的字段与依赖修正参数')=>({code,path,reason,suggestion});
 const MAX_POINTS=65536,BATCH=64,TICK_MS=40;
 const provenance={method:'seeded-grid-v2',firmware:null,readback:'none',
  sampleTimeSource:'synthetic 10 ms index clock; no hardware time or readback'};
 const parameters=window.DKDSPluginModules.require(OWNER,'offlineParameters');
 const schema=(model,page)=>parameters.fields(model,fixturePage(model,page));
 const projectFields=(model,state,page,edits,literature=false)=>parameters.project(model,state,page,fixturePage(model,page),edits,literature);
 // Project a virtual logical B only in a disposable model copy. Restoring the
 // original mapping in the saved workspace is mandatory, even for templates
 // whose editor normally auto-selects a free body SMU.
 function fixturePage(model,page){
  if(!page.dc||!['dualgate','dualgate-sync'].includes(model.templateOf(page))||/^SMU[1-9]$/.test(page.dc.bodyResource))return page;
  const used=new Set(page.terminals.map(t=>t.resource));
  const bodyResource=['SMU3','SMU4','SMU1','SMU2','SMU5','SMU6','SMU7','SMU8','SMU9'].find(r=>!used.has(r));
  return {...page,dc:{...page.dc,bodyResource}};
 }
 function fixtureLimit(){
  throw Object.assign(Error('单次合成回放限 65,536 点，未截断。请减少采样数或循环数。'),{code:'FIXTURE_LIMIT'});
 }
 // Normalize floating-point residue (0.1 * 3) as in the model, but do
 // not round a user's high-precision level or collapse a fine sweep onto
 // one displayed number. This affects only synthetic projections.
 function fixtureLevel(model,start,index,step){
  if(!index)return start;
  const raw=start+index*step,normalized=model.gridLevel(raw,step);
  const epsilon=4*Number.EPSILON*Math.max(Math.abs(start),Math.abs(index*step),Math.abs(raw));
  return Math.abs(normalized-raw)<=Math.min(epsilon,Math.abs(step)*1e-8)?normalized:raw;
 }
 function fixtureAxis(terminal,unit,values){
  return {terminal,unit,points:values.length,start:values[0],stop:values.at(-1)};
 }
 // This is a projection of the editor model, not a device command list.
 // Retain the model's exact endpoints; use its sweep rounding for interiors.
 // A condition expression is evaluated at every (X, P), before any fixture
 // response is generated, with no instrument-format precision conversion.
 function dcFixtureGrid(model,original,remaining){
  const page=fixturePage(model,original),dc=page.dc,info=model.dcSummary(page);
  const vars=Object.fromEntries(page.variables.map(v=>[v.name,Number(v.value)]));
  const scalar=raw=>model.dcExpression(raw,vars,dc.polarity);
  const invalid=message=>{throw Object.assign(Error(message),{code:'COMPILE_REJECTED'});};
  const terminals=model.dcTerminals(page),units={},sources={},generators={};
  function sweep(key,direction){
   const {segments}=dc.terminals[key],values=[];
   for(const s of segments){
    if(s.method==='list'){
     for(const item of s.list.split(/[,\n]/)){
      if(values.length>=remaining)fixtureLimit();
      values.push(scalar(item));
     }
     continue;
    }
    const a=scalar(s.start),b=scalar(s.stop),step=s.method==='step'?scalar(s.step):null;
    const count=step!==null?Math.round((b-a)/step)+1:scalar(s.points);
    if(!Number.isSafeInteger(count)||count<2||count>4096||
      step!==null&&Math.abs(a+(count-1)*step-b)>Math.max(1e-15,Math.abs(step)*1e-8))invalid(key+' 扫描步长与终点不匹配');
    if(count+values.length>remaining)fixtureLimit();
    const increment=step??(b-a)/(count-1);
    for(let i=0;i<count;i++){
     values.push(i===0?a:i===count-1?b:s.method==='log'?
      Math.sign(a)*Math.exp(Math.log(Math.abs(a))+(Math.log(Math.abs(b))-Math.log(Math.abs(a)))*i/(count-1)):
      fixtureLevel(model,a,i,increment));
    }
   }
   if(segments.length===1&&direction==='forward-reverse'){
    if(2*values.length-1>remaining)fixtureLimit();
    for(let i=values.length-2;i>=0;i--)values.push(values[i]);
   }else if(segments.length===1&&direction==='bipolar'){
    const first=values[0],last=values.at(-1),step=Math.abs(values[1]-first);
    function leg(a,b){
     if(a===b)return;
     const count=Math.round(Math.abs(b-a)/step);
     if(!Number.isSafeInteger(count)||count<1||Math.abs(step*count-Math.abs(b-a))>Math.max(1e-15,step*1e-8))
      invalid(key+' 正负循环的起止值与步长不匹配');
     if(values.length+count>remaining)fixtureLimit();
     for(let i=1;i<=count;i++)values.push(i===count?b:fixtureLevel(model,a,i,Math.sign(b-a)*step));
    }
    leg(last,-last);leg(-last,first);
   }
   return values;
  }
  for(const {logical:k,resource} of terminals){
   const row=dc.terminals[k],segment=row.segments[0];
   units[k]=row.mode==='current'&&resource!=='GNDU'?'A':'V';
   if(resource==='GNDU')sources[k]=0;
   else if(k===dc.reference)sources[k]=scalar(dc.referenceV);
   else if(row.role==='CONDITION'){
    if(segment.method==='generator')generators[k]=model.generatorEvaluator(segment.formula,vars,dc.polarity,!!info.p);
    else sources[k]=scalar(segment.value);
   }
  }
  const xs=sweep(info.x,dc.strategy.direction),ps=info.p?sweep(info.p,dc.strategy.directionP):[null];
  const cycles=Number(page.sweep.loops),points=xs.length*ps.length*cycles;
  if(!Number.isSafeInteger(points)||points<1||points>remaining)fixtureLimit();
  const holdS=Number(dc.strategy.hold||0),delayS=dc.strategy.mode==='local'?Number(dc.strategy.delay||0):0;
  const samples=[],outer=[];
  for(let cycle=1;cycle<=cycles;cycle++)for(const [outerIndex,p] of ps.entries()){
   outer.push(p);
   for(const x of xs){
    const levels={...sources,[info.x]:x};if(info.p)levels[info.p]=p;
    for(const [key,evaluate] of Object.entries(generators))levels[key]=evaluate(x,p);
    const plannedTimeS=cycle*holdS+(samples.length+1)*delayS;
    const row={cycle,dcOuter:outerIndex+1,setDV:null,setGV:null,setBV:null,setSV:null,plannedTimeS};
    for(const [key,level] of Object.entries(levels)){
     const t=dc.terminals[key],current=units[key]==='A';
     const compliance=Number(current?t.limitV:t.limitI);
     if(!Number.isFinite(level)||Math.abs(level)>(current?1.05:210)||
      (Math.abs(level)>(current?0.105:21)&&compliance>(current?21:0.105)))
      invalid(key+' 输出超出模型的源或限值范围');
     row['set'+key+units[key]]=level;
    }
    samples.push(row);
   }
  }
  return {samples,x:fixtureAxis(info.x,units[info.x],xs),
   p:info.p?fixtureAxis(info.p,units[info.p],outer):cycles>1?fixtureAxis('cycle','count',[...Array(cycles)].map((_,i)=>i+1)):null,
   programmedDurationS:cycles*holdS+points*delayS,
   profile:{mode:model.templateOf(page),preset:info.preset,outputs:info.outputs,cycles,outerLevels:ps.length,holdS,delayS,
    sourceUnits:units,virtualBody:page!==original,reference:dc.reference,
    setpointBasis:'Programmed levels relative to each saved reference; waits only, no physical timestamps.'}};
 }
 // Match stressStages: an optional initial sweep, then each stress hold and
 // its readback. The stress clock stops during DC readback; neither clock
 // includes inferred transport, settling or discharge time.
 function stressGrid(model,page,remaining){
  const stress=page.stress,schedule=model.stressCheck(page);
  const terminals=page.terminals.map(term=>({...term,compliance:String(stress.limitA)}));
  const readbacks=schedule.steps.length+Number(schedule.initial);
  let monitorRows=0;
  const stages=schedule.steps.map(step=>{
   const timing=model.stressStageTiming(stress,step);
   const context=model.smuTimedContext({terminals,timing});
   const plan=model.timedSummary('time',timing,context).smuTimed;
   monitorRows+=plan.readsPerCycle;
   if(monitorRows+readbacks>remaining)fixtureLimit();
   return {step,plan};
  });
  // Budget all repeated sweeps before allocating any expanded timeline.
  const measurePage={...page};delete measurePage.stress;
  const dc=dcFixtureGrid(model,measurePage,Math.floor((remaining-monitorRows)/readbacks));
  const samples=[],steps=[];
  let sweeps=0,stressMs=0;
  function measure(index,cumulativeS){
   // Use the same clock expression at a shared boundary (no one-ULP overrun).
   const start=sweeps*dc.programmedDurationS,end=(sweeps+1)*dc.programmedDurationS;
   for(const row of dc.samples)samples.push({...row,phase:'measure',stageKey:'m'+index,
    stressIndex:index,stressElapsedS:cumulativeS,
    plannedTimeS:cumulativeS+(row.plannedTimeS===dc.programmedDurationS?end:start+row.plannedTimeS)});
   sweeps++;
  }
  if(schedule.initial)measure(0,0);
  const bias={};
  for(const key of ['D','G','S']){
   const resource=terminals.find(term=>term.logical===key)?.resource;
   bias[key]=resource==='GNDU'?0:/^SMU[1-8]$/.test(resource)?Number(stress.bias[key]):null;
  }
  for(const {step,plan} of stages){
   const {index,cumulativeS,durationMs}=step;
   steps.push({index,cumulativeS,durationMs,segments:plan.segments.length,requestedStepMs:plan.requestedStepMs,
    stepMs:plan.stepMs,readings:plan.readsPerCycle,plc:plan.plc});
   const dcTime=sweeps*dc.programmedDurationS;
   for(const [i,segment] of plan.segments.entries())for(let k=0;k<segment.readings;k++){
    const stressElapsedS=(stressMs+segment.startMs+segment.firstReadMs+k*plan.stepMs)/1000;
    samples.push({phase:'stress',stageKey:'s'+index,stressIndex:index,monitor:stress.monitor,segment:i+1,
     setDV:bias.D,setGV:bias.G,setSV:bias.S,setBV:null,stressElapsedS,plannedTimeS:stressElapsedS+dcTime});
   }
   stressMs+=durationMs;
   measure(index,cumulativeS);
  }
  const programmedDurationS=schedule.totalS+readbacks*dc.programmedDurationS;
  return {samples,programmedDurationS,x:{terminal:'T',unit:'s',points:samples.length,start:samples[0].plannedTimeS,stop:programmedDurationS},p:null,
   profile:{mode:model.templateOf(page),initial:schedule.initial,spacing:stress.spacing,bias,limitA:schedule.limitA,
    monitor:stress.monitor,monitorPoints:schedule.monitorPoints,monitorRows,totalStressS:schedule.totalS,steps,
    readback:{count:readbacks,points:dc.samples.length,programmedDurationS:dc.programmedDurationS,x:dc.x,p:dc.p,profile:dc.profile},
    clockBasis:'Synthetic SMU schedule plus programmed DC waits; stressElapsedS excludes readback. No physical timestamps.'}};
 }
 // A deterministic planning grid, not a reconstruction of PMU samples.
 // The authoritative table is the resolved saved segment program, not a
 // regenerated preset, UI text or a guessed ADC phase. One representative
 // midpoint per enabled window; identical windows on both ports share a row.
 function waveformGrid(model,page,remaining=65536){
  const limit=()=>{throw Object.assign(Error('分段脉冲离线网格超出本流程的剩余点数，请分批或减少重复'),{code:'FIXTURE_LIMIT'});};
  if(!Number.isSafeInteger(remaining)||remaining<1)limit();
  remaining=Math.min(remaining,65536);
  const bias=page.kind==='time'&&page.timing.mode===model.TIME_PMU_MODE;
  const t=bias?{...model.defaultPmuTimeSettings(),...page.timing.pmu}:page.timing;
  if(!bias&&(page.kind!=='pulse'||t.testMode!=='sequence'))throw Error('需要分段脉冲或任意波形');
  const plan=model.timedSummary(page.kind,page.timing),partner=bias?t.biasPartner:t.arbPartner;
  if(!plan.arb||!!plan.partner!==!!partner)throw Error('分段脉冲时钟或端子不一致');
  const traceOnly=plan.records===0&&!plan.partner?.records;
  const outputs=model.pulseOutputQuantities(t),kind=model.templateOf(page);
  // A hand-edited table can still be valid while no longer implementing
  // the named experiment. Never infer switching phases from the name alone.
  const single={...t,arbPartner:null};
  const pund=kind==='pund'&&model.pundMatches(single);
  const pe=kind==='pe-loop'&&model.peMatches(single)?model.peProgram(t.peLoop):null;
  const endurance=['endurance','prog-erase'].includes(kind)&&model.enduranceMatches(single)?model.enduranceProgram(t.endurance):null;
  const phaseLabels=pund||pe||endurance?kind:bias?'bias-steps':'arb';
  const part=['rise','plateau','return'];
  function phase(i,block,segment){
   // Use the saved write plateau (the model may have quantized its input).
   const writeLevel=back=>block.segments[segment.index-1-back].stopV;
   if(pund||endurance?.params.readType==='pund'&&endurance.params.readMode==='pulse'){
    if(i%4===0)return {phase:'wait'};
    return {phase:model.PUND_PULSES[Math.floor(i/4)],phasePart:part[(i-1)%4]};
   }
   if(pe){
    if(pe.params.method==='pulse-read')return {phase:pe.windows[i].name,phasePart:'read',writeV:writeLevel(4)};
    if(pe.params.method==='dhm'&&i%3===0)return {phase:'wait'};
    const width=pe.params.method==='dhm'?3:2;
    return {phase:pe.windows[Math.floor(i/width)].name,phasePart:(i+1)%width===0?'return':'rise'};
   }
   if(endurance){
    const p=endurance.params;
    if(p.readType==='resistance')return {phase:i===0?'after+':'after-',phasePart:'read',writeV:writeLevel(p.readMode==='pulse'?4:2)};
    return i%4===3?{phase:'wait'}:{phase:i<4?'+':'-',phasePart:part[i%4]};
   }
   return {phase:bias?'bias':'segment'};
  }
  // Offsets within a single block are safe integers. Products with repeat
  // counts are not: carry elapsed time in exact 10 ns ticks through the join.
  function channel(summary,config,primary){
   const count=traceOnly?summary.segments.length:summary.records;
   if(count>remaining)limit();
   let elapsed=0n,readIndex=0;
   const blocks=(summary.blocks||[summary]).map((b,index)=>{
    const start=elapsed;
    let ticks=0,ordinal=0;
    const segments=b.segments.map((seg,j)=>{
     const offset=ticks;ticks+=seg.durationTicks;
     return {...seg,offset,index:j+1,ordinal:seg.measure?ordinal++:null};
    });
    const windows=traceOnly?segments:segments.filter(s=>s.measure);
    const checkpoint=primary&&endurance&&b.records?endurance.checkpoints[readIndex++]:null;
    const span=BigInt(ticks);
    elapsed+=span*BigInt(b.loops);
    return {index:index+1,start,span,loops:b.loops,segments,windows,checkpoint};
   });
   if(String(elapsed)!==plan.durationTicksExact)throw Error('波形序列总时长无法核对');
   const terminal=config.terminal,mode=config.mode||t.mode;
   const observations=traceOnly?[]:['I','V'].filter(q=>outputs[q]).map(q=>q+terminal.toLowerCase());
   return {blocks,terminal,observations,primary,count,description:{terminal,mode,rateHz:summary.rateHz,
    estimatedRecords:summary.estimatedRecords,estimatedSamples:summary.budget?.sampleCountAtSelectedRate??0,
    windows:summary.records,blocks:blocks.length,segments:summary.segments.length,
    silentRepeatsExact:String(blocks.reduce((n,block)=>n+(block.segments.some(s=>s.measure)?0n:BigInt(block.loops)),0n))}};
  }
  const a=channel(plan,t,true),b=plan.partner?channel(plan.partner,partner,false):null;
  const channels=b?[a,b]:[a];
  function* events(c){
   if(!c)return;
   for(const block of c.blocks){
    if(!block.windows.length)continue; // Silent stress/wake cycles cost no rows.
    const times=traceOnly?1:block.loops;
    for(let r=0,base=block.start;r<times;r++,base+=block.span)for(const s of block.windows){
     const start=base+BigInt(s.offset),from=start+BigInt(traceOnly?0:s.startTicks),to=start+BigInt(traceOnly?s.durationTicks:s.stopTicks);
     yield {c,block,s,repeat:r+1,from,to,mid:from+to,start,end:start+BigInt(s.durationTicks)};
    }
   }
  }
  function* joined(){
   const left=events(a),right=events(b);
   let x=left.next().value,y=right.next().value;
   while(x||y){
    if(x&&y&&x.from===y.from&&x.to===y.to){
     yield [x,y];x=left.next().value;y=right.next().value;
    }else if(!y||x&&(x.mid<y.mid||x.mid===y.mid&&x.from<y.from)){
     yield [x];x=left.next().value;
    }else{yield [y];y=right.next().value;}
   }
  }
  // Verify remaining capacity before allocating samples, even when two
  // unrelated channel programs share a clock but not their window counts.
  if(b&&a.count+b.count>remaining){
   let n=0;for(const _ of joined())if(++n>remaining)limit();
  }
  function atOrBefore(list,key,time){
   let lo=0,hi=list.length;
   while(lo+1<hi){const mid=(lo+hi)>>1;if(list[mid][key]<=time)lo=mid;else hi=mid;}
   return list[lo];
  }
  function level(c,mid){
   const tick=mid/2n,block=atOrBefore(c.blocks,'start',tick);
   const relative=Number((tick-block.start)%block.span)+Number(mid%2n)/2;
   const s=atOrBefore(block.segments,'offset',relative);
   return s.startV===s.stopV?s.startV:s.startV+(s.stopV-s.startV)*((relative-s.offset)/s.durationTicks);
  }
  const samples=[];
  for(const pair of joined()){
   const {c,block,s,repeat,from,to,mid}=pair[0];
   const set={setDV:t.sequenceDrainBias?Number(t.sequenceDrainBias.voltageV):null,setGV:null};
   for(const ch of channels)set['set'+ch.terminal+'V']=level(ch,mid);
   const tag=c.primary&&!traceOnly?phase(s.ordinal,block,s):{phase:bias?'bias':'segment'};
   samples.push({...set,...tag,cycle:block.checkpoint??repeat,block:block.index,segment:s.index,repeat,blockRepeats:block.loops,
    signalTerminal:c.terminal,observations:pair.flatMap(e=>e.c.observations),
    segmentStartV:s.startV,segmentStopV:s.stopV,plannedTimeS:Number(mid)/2e8,
    segmentStartTicks:String(pair[0].start),segmentStopTicks:String(pair[0].end),
    ...(pair.length===2?{pairedTerminal:pair[1].c.terminal,pairedBlock:pair[1].block.index,pairedSegment:pair[1].s.index,
     pairedRepeat:pair[1].repeat,pairedBlockRepeats:pair[1].block.loops,
     pairedSegmentStartTicks:String(pair[1].start),pairedSegmentStopTicks:String(pair[1].end),pairedSegmentStartV:pair[1].s.startV,pairedSegmentStopV:pair[1].s.stopV}:{}),
    ...(traceOnly?{nonAcquired:true}:
     {windowStartTicks:String(from),windowStopTicks:String(to),windowStartS:Number(from)/1e8,windowStopS:Number(to)/1e8})});
  }
  if(!samples.length)throw Error('分段脉冲无可回放的时序');
  const profile={mode:bias?'pmu-bias-steps':'pmu-sequence',phaseLabels,traceOnly,
   projection:traceOnly?'unmeasured-blocks':'window-midpoints',
   origin:traceOnly?'One trace per distinct programmed segment in the first repeat of each block; no acquisition':
    'Programmed window midpoints, not ADC samples, spot means, charge or polarization; coincident windows combined',
   tickS:1e-8,durationTicksExact:plan.durationTicksExact,channels:channels.map(c=>c.description),
   ...(pe?{method:pe.params.method}:{}),
   ...(endurance?{readMode:endurance.params.readMode,readType:endurance.params.readType,cycles:endurance.params.cycles,
    checkpoints:endurance.checkpoints}:{})};
  return {profile,programmedDurationS:plan.durationS,samples,
   x:{terminal:'T',unit:'s',points:samples.length,start:samples[0].plannedTimeS,stop:samples.at(-1).plannedTimeS}};
 }
 // CV is a saved software bias plan. There is no CVU adapter, module
 // assertion, AC excitation or frequency in the model. Keep the bias grid
 // and fixture capacitance in F separate from every current channel.
 function cvGrid(model,page,remaining){
  const sw=page.sweep,info=model.summary(page);
  if(!info.ready)stop(info.reason);
  if(info.total>remaining)fixtureLimit();
  const samples=[],outer=[],terms=page.terminals.filter(t=>t.resource!=='None');
  const axis=key=>terms.find(t=>t.logical===key),x=axis(info.xTerminal),p=axis(info.pTerminal);
  const units=t=>t.sourceMode==='current'?'A':'V';
  if(units(x)!=='V')throw Object.assign(Error('C–V 合成图需要电压 X 轴，不把电流换算为未知电压'),{code:'UNSUPPORTED'});
  function levels(segments,length){
   return Array.from({length},(_,i)=>{
    const point=model.segmentAt(segments,i),seg=segments[point.segment-1];
    const start=Number(seg.start),stop=Number(seg.stop),step=Number(seg.step);
    const end=start===stop||point.step-1===Math.round((stop-start)/step);
    return {...point,value:end?stop:fixtureLevel(model,start,point.step-1,step)};
   });
  }
  const xLevels=levels(sw.xSegments,info.xPoints),pLevels=p?levels(sw.pSegments,info.pPoints):[null];
  let elapsedMs=0;
  for(let cycle=1;cycle<=info.loops;cycle++)for(let pr=1;pr<=(info.pRepeats||1);pr++)for(const [pi,level] of pLevels.entries()){
   if(level)elapsedMs+=level.delayMs;
   for(let xr=1;xr<=info.xRepeats;xr++){
    outer.push(level?.value??outer.length+1);
    for(const entry of xLevels){
     elapsedMs+=entry.delayMs;
     const row={cycle,xRepeat:xr,pRepeat:p?pr:null,segment:entry.segment,step:entry.step,
      pSegment:level?.segment??null,pStep:level?.step??null,outerLevel:p?pi+1:null,delayMs:entry.delayMs,
      plannedTimeS:elapsedMs/1000,setDV:null,setGV:null,setSV:null,setBV:null};
     for(const t of terms){
      const ground=t.resource==='GNDU',unit=ground?'V':units(t);
      row['set'+t.logical+unit]=ground?0:t===x?entry.value:t===p?level.value:Number(t.bias);
     }
     samples.push(row);
    }
   }
  }
  return {samples,x:fixtureAxis(x.logical,'V',xLevels.map(v=>v.value)),
   p:p||outer.length>1?fixtureAxis(p?.logical||'repeat',p?units(p):'count',outer):null,
   programmedDurationS:elapsedMs/1000,
   profile:{mode:'cv',projection:'saved-bias-grid',outputs:['C'],execution:'plan-only',reason:'NO_CVU_EXECUTION_ADAPTER',
    installedCVU:null,frequencyHz:null,acDriveVrms:null,loops:info.loops,xRepeats:info.xRepeats,pRepeats:info.pRepeats,
    xPoints:info.xPoints,pPoints:info.pPoints,sweepMode:sw.mode,
    clockBasis:'As in the saved sweep cursor: explicit X/P segments and repeats only. P delay on level change, X delay per step; no acquisition time.'}};
 }
 function timeFixture(model,page,sweepProgram,remaining){
  const t=model.smuListTiming(page),samples=[],signal=e=>(e.quantity==='Current'?'I':'V')+e.terminal.toLowerCase();
  if(t.mode===model.SMU_TIMED_MODE){
   const {plan,channels,cycles}=sweepProgram().smuTimed;
   if(plan.readsPerCycle*cycles>remaining)fixtureLimit();
   const outputs=t.events.map(signal);
   const levels=plan.segments.map((segment,i)=>{
    const set={setDV:null,setGV:null};
    for(const channel of channels){
     const key={drain:'D',gate:'G',source:'S',body:'B'}[channel.role];
     set['set'+key+(channel.mode==='current'?'A':'V')]=channel.levels[i];
    }
    return set;
   });
   for(let cycle=0;cycle<cycles;cycle++)for(const [i,s] of plan.segments.entries())
    for(let j=0;j<s.readings;j++)samples.push({cycle:cycle+1,segment:i+1,...levels[i],
     plannedTimeS:(plan.cycleMs*cycle+s.startMs+s.firstReadMs+j*plan.stepMs)/1000});
   return {samples,programmedDurationS:plan.cycleMs*cycles/1000,
    profile:{mode:'smu-timed',outputs,requestedStepMs:plan.requestedStepMs,effectiveStepMs:plan.stepMs,cycles,
     segments:plan.segments.map((s,i)=>({...s,...levels[i]}))}};
  }
  if(model.isLegacyNativeTime(t))throw Object.assign(Error('请在编辑器中核对旧时序并转换，不能改写旧时钟'),{code:'UNSUPPORTED'});
  const resolved=model.resolveTimeBias(t),plan=model.timedSummary('time',resolved);
  if(plan.points>remaining)fixtureLimit();
  const events=[];
  for(const [i,e] of resolved.events.entries())for(let j=0;j<Number(e.points);j++){
   const at=Number(e.startS)+j*Number(e.intervalS),index=plan.starts.findLastIndex(s=>s<=at);
   const segment=resolved.segments[index],levels={setDV:null,setGV:null};
   for(const [k,mode] of Object.entries(resolved.sourceModes)){
    const current=mode==='current',v=(current?segment.currentBias:segment.bias)?.[k];
    if(v!==undefined)levels['set'+k+(current?'A':'V')]=Number(v);
   }
   events.push({...levels,event:i+1,segment:index+1,sample:j+1,observations:[signal(e)],
    plannedTimeS:at,averageS:Number(e.averageS)});
  }
  events.sort((a,b)=>a.plannedTimeS-b.plannedTimeS);
  for(let i=0;i<plan.cycles;i++)for(const e of events)samples.push({...e,cycle:i+1,plannedTimeS:i*plan.durationS+e.plannedTimeS});
  return {samples,programmedDurationS:plan.cycles*plan.durationS,
   profile:{mode:'linear-step',outputs:t.events.map(signal),cycles:plan.cycles,projection:'Event starts and bias at each start; no physical averaging.'}};
 }
 function retentionFixture(model,page,remaining){
  const t=page.timing,plan=model.timedSummary('retention',t),samples=[];
  const current=plan.sourceMode==='current',terminal=t.terminal;
  const levels={setDV:null,setGV:null,['set'+terminal+(current?'A':'V')]:current?plan.readA:plan.readV};
  const outputs=[(current?'V':'I')+terminal.toLowerCase()];
  if(!plan.windows){
   if(plan.points>remaining)fixtureLimit();
   for(const [i,at] of plan.schedule.entries())samples.push({...levels,window:i+1,sample:1,plannedTimeS:at});
   return {samples,programmedDurationS:plan.lastS,profile:{mode:'retention-schedule',outputs,hold:plan.hold}};
  }
  if(plan.totalPoints>remaining)fixtureLimit();
  for(const w of plan.windows)for(let j=0;j<w.count;j++){
   const dt=j/plan.rateHz;
   samples.push({...levels,window:w.index,sample:j+1,plannedTimeS:w.startS+dt,
    ...(plan.resultMode==='mean'?{inAverage:dt>=plan.averageStartS&&(plan.averageEndS===null||dt<plan.averageEndS)}:{})});
  }
  return {samples,programmedDurationS:plan.durationS,profile:{mode:t.readType+'-'+plan.instrument,
   outputs,terminal,readV:current?null:plan.readV,readA:current?plan.readA:null,windows:plan.windows.length,
   rateHz:plan.rateHz,hold:plan.hold,firstWindow:plan.windows[0],lastWindow:plan.windows.at(-1),
   resultMode:plan.resultMode,projection:'Programmed sample slots; raw synthetic rows retained even in mean mode.'}};
 }
 function smuPulseFixture(model,page,remaining){
  const t=page.timing,plan=model.timedSummary('pulse',model.pulseSweepSettings(t,'smu-sweep')),samples=[];
  if(plan.points>remaining)fixtureLimit();
  const periodMs=plan.onMs+plan.offMs;
  for(const [i,s] of (plan.segments||[plan]).entries())for(let j=0;j<s.points;j++){
   samples.push({pulse:samples.length+1,segment:i+1,setDV:j===0?s.start:j===s.points-1?s.stop:fixtureLevel(model,s.start,j,s.step),
    setGV:plan.gate?plan.gateV:null,plannedTimeS:samples.length*periodMs/1000});
  }
  return {samples,programmedDurationS:plan.points*periodMs/1000,x:fixtureAxis('D','V',samples.map(s=>s.setDV)),
   profile:{mode:'smu-sweep',...plan,outputs:['Id'],origin:'Programmed pulse starts, not measured sample times.'}};
 }
 // Window-level PMU sweep projection, not a guessed ADC clock or a resistance
 // model. In base sweeps X is the base voltage, not the fixed top voltage.
 function pmuPulseFixture(model,page,remaining){
  const t=model.pulseDualSettings(page.timing),plan=model.timedSummary('pulse',t),samples=[];
  const quantities=model.pulseOutputQuantities(t),outputs=[];
  const waveform=t.mode==='waveform',secondary=t.secondary,bursts=plan.pulseCount;
  const total=(plan.totalSweepPoints??plan.points)*bursts;
  if(!Number.isSafeInteger(total)||total<1||total>remaining)fixtureLimit();
  function levels(settings,extras){
   const list=[];
   for(const [i,row] of model.pulseSweepSegments(settings,extras).entries()){
    const start=Number(row.start),stop=Number(row.stop),step=Number(row.step),fixed=Number(row.fixedV);
    const count=start===stop?1:Math.round((stop-start)/step)+1;
    for(let j=0;j<count;j++){
     const value=j===0?start:j===count-1?stop:fixtureLevel(model,start,j,step);
     const base=settings.sweep==='base'?value:fixed;
     const top=settings.sweep==='base'?(row.basePeakV===''?value+fixed:Number(row.basePeakV)):base+value;
     list.push({value,base,top,segment:i+1});
    }
   }
   for(const q of ['I','V'])if(quantities[q])outputs.push(q+settings.terminal.toLowerCase());
   return list;
  }
  const xs=levels(t,t.xSegments),ps=secondary?levels(model.pulseSecondarySettings(t),
   secondary.role==='condition'?[]:secondary.segments||[]):[null];
  const period=Number(t.periodUs),hold=Number(t.holdUs),baseDelay=Number(t.baseDelayUs);
  for(let pi=0;pi<(waveform?1:ps.length);pi++)for(const [xi,x] of xs.entries())for(let b=0;b<bursts;b++){
   const p=ps[waveform&&ps.length>1?xi:pi],pulse=samples.length;
   const plannedTimeS=(hold+baseDelay+period*pulse)/1e6;
   const set={setDV:null,setGV:null,['set'+t.terminal+'V']:x.top};
   if(p)set['set'+secondary.terminal+'V']=p.top;
   samples.push({...set,pulse:pulse+1,burst:b+1,segment:x.segment,pulseLevelV:x.value,pulseBaseV:x.base,plannedTimeS,
    ...(p?{partnerLevelV:p.value,partnerBaseV:p.base,partnerSegment:p.segment}:{})});
  }
  if(samples.length!==total)stop('PMU 扫描与脉冲数量不一致');
  const x={...fixtureAxis(t.terminal,'V',samples.slice(0,xs.length*bursts).map(s=>s.pulseLevelV)),field:'pulseLevelV'};
  const p=!waveform&&secondary&&secondary.role!=='condition'?fixtureAxis(secondary.terminal,'V',ps.map(v=>v.value)):null;
  return {samples,x,p,programmedDurationS:(hold+baseDelay+period*total)/1e6,
   profile:{mode:'pmu-sweep',outputs,bursts,periodUs:period,sweep:t.sweep,rateHz:plan.rateHz,acquisition:t.mode,
    projection:'One synthetic slot per programmed burst. Concatenated nominal periods, hold and base delay once. No ADC timestamps or physical readback.'}};
 }
 function timingGrid(model,page,sweepProgram,remaining=MAX_POINTS){
  const t=page.timing,kind=model.templateOf(page);
  const scope=page.stress?'stress':page.dc?'dc':kind==='cv'?'sweep':'timing';
  try{
   let grid;
   if(remaining<1)fixtureLimit();
   // Ports or a table that cannot run have no waveform to preview.
   const blocked=t?.steps||page.timeline?model.stepIssue(page):null;
   if(blocked)throw Object.assign(Error(blocked.message),{field:blocked.field});
   if(page.stress)grid=stressGrid(model,page,remaining);
   else if(page.kind==='dc')grid=dcFixtureGrid(model,page,remaining);
   else if(kind==='cv')grid=cvGrid(model,page,remaining);
   else if(page.kind==='pulse'&&t.testMode==='sequence'||page.kind==='time'&&t.mode===model.TIME_PMU_MODE)
    grid=waveformGrid(model,page,remaining);
   else if(page.kind==='time')grid=timeFixture(model,page,sweepProgram,remaining);
   else if(page.kind==='retention')grid=retentionFixture(model,page,remaining);
   else if(page.kind==='pulse'&&['smu-sweep','sweep'].includes(t.testMode)){
    const pmu=t.testMode==='sweep'&&(model.pmuSweepRequirement(t)||/^PMU/.test(page.terminals.find(a=>a.logical===t.terminal)?.resource));
    grid=pmu?pmuPulseFixture(model,page,remaining):smuPulseFixture(model,page,remaining);
   }else return {compiled:false,issue:issue('UNSUPPORTED','templateId','此页没有可用的合成网格')};
   const {samples,profile,programmedDurationS,p=null}=grid,points=samples.length;
   if(points>remaining)fixtureLimit();
   const x=grid.x||fixtureAxis('T','s',samples.map(r=>r.plannedTimeS));
   if(!points||x.points*(p?.points??1)!==points||!Number.isFinite(programmedDurationS)||programmedDurationS<0||
    samples.some(r=>!Number.isFinite(r.plannedTimeS)||r.plannedTimeS<0||
     observations({profile},r).some(key=>!Object.hasOwn(signals,key))||
     Object.entries(r).some(([k,v])=>/^set[DGSB][VA]$/.test(k)&&v!==null&&!Number.isFinite(v))))stop('合成网格、时间或端子值无法核对');
   return {...marks,compiled:true,compilation:'fixture-schedule',instrumentCompiled:false,points,profile,x,p,
    programmedDurationS,samples};
  }catch(error){
   const code=['FIXTURE_LIMIT','UNSUPPORTED','COMPILE_REJECTED'].includes(error.code)?error.code:'MODEL_CHECK';
   return {compiled:false,issue:issue(code,scope+(error.field?'.'+error.field:''),error.message)};
  }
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
  const result=projectFields(model,state,page,input.edits);
  if(result.issue)return result;
  if(!result.changes.length)return {issue:issue('UNCHANGED','edits','测试设置没有变化')};
  return {next:result.next,message:'AI 离线参数：'+page.name,receipt:{pageId,routineId,edited:true,changes:result.changes}};
 }

 // Deterministic per-channel test vectors. They exercise axes, units and
 // gaps; none is a physical model, instrument readback or inferred parameter.
 function point(job){
  const {plan,seed,scenario}=job,n=job.rows.length+1,loop=Math.floor((n-1)/plan.pointsPerLoop)+1;
  const local=(n-1)%plan.pointsPerLoop,stage=plan.stages.find(s=>local<s.end);
  const pointIndex=local-(stage.end-stage.points),ix=pointIndex%stage.x.points,ip=Math.floor(pointIndex/stage.x.points);
  const sample=stage.samples?.[pointIndex];
  const x=stage.xValues?.[ix],other=stage.p?stage.pValues?.[ip]:stage.fixed?.value;
  const setDV=sample?sample.setDV:stage.x.terminal==='D'?x:other,setGV=sample?sample.setGV:stage.x.terminal==='G'?x:other;
  const quality=scenario==='quality'&&!sample?.nonAcquired,j=pointIndex+1;
  const fixtureStatus=sample?.nonAcquired?'not-acquired':quality?({2:'C',3:'unknown',4:'missing',5:'parse-error'}[j]||'N'):'N';
  const noise=(((Math.imul((seed^Math.imul(n,2654435761)),1664525)+1013904223)>>>0)/4294967296-0.5)*1e-11;
  const jump=quality&&j>=7?4e-8:0,drift=quality?(j-1)*1e-10:0;
  const observed=observations(stage,sample);
  const row={source:'offline-fixture',synthetic:true,simulationId:job.id,index:n,loop,stageIndex:stage.index,
   pageId:stage.savedPageId,xIndex:ix+1,pIndex:stage.p?ip+1:null,...sample,setDV,setGV,fixtureReadbackV:null,
   fixtureTimeS:(n+(scenario==='quality'&&n>=6?2:0))/100,fixtureIdA:null,fixtureStatus,observations:observed};
  const base=1e-7*(setDV??0)+2e-8*(setGV??0)+3e-9*(row.setBV??0)-1e-8*(row.setSV??0)+1e-9+
   1e-8*((row.setDA??0)+2*(row.setGA??0)+3*(row.setBA??0)+4*(row.setSA??0));
  for(const signal of observed){
   const {unit,field}=signals[signal],scale=unit==='V'?1e5:unit==='F'?1e-6:1;
   const channel=unit==='F'?Math.abs(base)+1e-6:base*(1+('dgsb'.indexOf(signal[1]))*0.1);
   row[field]=['missing','parse-error'].includes(fixtureStatus)?null:(channel+noise+drift+jump)*scale;
   row['injectedDrift'+unit]=drift*scale;row['injectedOffset'+unit]=jump*scale;
  }
  return row;
 }
 const counter={N:'normal',C:'compliance',unknown:'unknown',missing:'missing','parse-error':'parseErrors','not-acquired':'nonAcquired'};
 function countSample(counts,row,prior){
  const key=counter[row.fixtureStatus];counts[key]=(counts[key]||0)+1;
  if(prior&&prior.index+1===row.index&&Math.abs((row.fixtureTimeS-prior.fixtureTimeS)-0.01)>1e-9)counts.intervalAnomalies++;
 }
 function quality(rows){
  const counts={normal:0,compliance:0,unknown:0,missing:0,parseErrors:0,intervalAnomalies:0};
  for(let i=0;i<rows.length;i++)countSample(counts,rows[i],rows[i-1]);
  return counts;
 }
 const xField=x=>x.field||(x.terminal==='T'?'plannedTimeS':'set'+x.terminal+x.unit);
 function fit(rows,axis,signal){
  const {unit,field}=signals[signal]||{},xKey=xField(axis);
  const x=r=>r[xKey],y=r=>r[field];
  const finite=rows.filter(r=>Number.isFinite(y(r))&&Number.isFinite(x(r))),n=finite.length;
  const result={sampleCount:n,excludedNoNumericValue:rows.length-n,quality:quality(rows),
   xUnit:axis.unit,yUnit:unit||null,xTerminal:axis.terminal,xField:xKey,signal,signalField:field||null,
   policy:'Numerical observations only, including C, unknown and injected discontinuities. Synthetic; not evidence of a device mechanism.',
   models:[]};
  if(!unit)return result;
  const mean='mean'+unit,largest='largestAdjacentDelta'+unit;
  result[mean]=result[largest]=null;
  if(!n)return result;
  const sum=f=>finite.reduce((s,r)=>s+f(r),0),mx=sum(x)/n,my=sum(y)/n;
  result[mean]=my;
  for(let i=1;i<rows.length;i++){
   if(rows[i].index!==rows[i-1].index+1)continue;
   const delta=Number.isFinite(y(rows[i]))&&Number.isFinite(y(rows[i-1]))?y(rows[i])-y(rows[i-1]):null;
   if(delta!==null&&(result[largest]===null||Math.abs(delta)>Math.abs(result[largest]))){
    result[largest]=delta;result.deltaAt=rows[i].index;
   }
  }
  // Preserve even a single point; a singular grid provides no intercept fit.
  const xx=sum(r=>x(r)**2),center=sum(r=>(x(r)-mx)**2);
  const equation=signal+' = a·'+(axis.unit==='s'?'t':axis.unit==='A'?'I':'V');
  function candidate(expression,slope,intercept){
   const rmse=Math.sqrt(sum(r=>(y(r)-slope*x(r)-intercept)**2)/n);
   if([slope,intercept,rmse].every(Number.isFinite))result.models.push({equation:expression,
    ['slope'+unit+'per'+axis.unit.toUpperCase()]:slope,['intercept'+unit]:intercept,['rmse'+unit]:rmse});
  }
  if(n>=2&&xx>0)candidate(equation,sum(r=>x(r)*y(r))/xx,0);
  if(n>=3&&center>0){
   const slope=sum(r=>(x(r)-mx)*(y(r)-my))/center;
   candidate(equation+' + b',slope,my-slope*mx);
  }
  return result;
 }
 function selectCurve(job,{stageIndex,loop=1,pIndex=1,signal,stageKey}){
  const stage=job.plan.stages[stageIndex-1];
  if(!stage||![stageIndex,loop,pIndex].every(i=>Number.isSafeInteger(i)&&i>=1)||loop>job.plan.loops)
   stop('选择范围超出本次模拟的阶段或循环');
  let {x,p}=stage,offset=0,planned=stage.samples;
  if(stageKey!==undefined){
   if(typeof stageKey!=='string'||!stage.profile?.readback||!planned.some(s=>s.stageKey===stageKey))stop('找不到应力或读出阶段');
   offset=planned.findIndex(s=>s.stageKey===stageKey);
   planned=planned.filter(s=>s.stageKey===stageKey);
   if(planned[0].phase==='measure')({x,p}=stage.profile.readback);
   else x={terminal:'T',unit:'s',points:planned.length};
  }
  if(pIndex>(p?.points??1))stop('外层扫描序号超出范围');
  const start=(loop-1)*job.plan.pointsPerLoop+stage.end-stage.points+offset+(pIndex-1)*x.points;
  const rows=job.rows.slice(start,start+x.points);
  const availableSignals=planned?[...new Set(planned.slice((pIndex-1)*x.points,pIndex*x.points).flatMap(s=>observations(stage,s)))]:['Id'];
  if(signal!==undefined&&!availableSignals.includes(signal))stop('此曲线没有所请求的信号，请核对 signals');
  const selected=signal??availableSignals[0]??null;
  // Stress monitor and DC readback are different experiments even when
  // both happen to request Id (HCI). Never fit or compare them together.
  const phase=stage.profile?.readback&&!stageKey?
   (stage.profile.readback.profile.outputs.includes(selected)?'measure':'stress'):null;
  const series=phase?rows.filter(r=>r.phase===phase):rows;
  return {stage,rows:series,summary:{phase,simulationId:job.id,basis:job.plan.basis,pageId:stage.savedPageId,stageIndex,loop,
   stageKey:stageKey??null,signals:availableSignals,pIndex:p?pIndex:null,expected:x.points,available:rows.length,state:job.state,
   ...fit(series,x,selected)}};
 }
 function compare(current,prior){
  const {signal,xUnit,xField,signalField,yUnit}=current.summary;
  if(current.summary.phase!==prior.summary.phase||current.stage.savedPageId!==prior.stage.savedPageId||xField!==prior.summary.xField||xUnit!==prior.summary.xUnit||
     signal!==prior.summary.signal||current.summary.basis.savedRoutineId!==prior.summary.basis.savedRoutineId)
   stop('只对照同一流程、测试、信号和 X 轴的历史合成曲线');
  // Repeated setpoints are paired by occurrence, without reusing one old
  // observation for a forward and a reverse point. Keep exact tick strings.
  const key=r=>JSON.stringify([r.setDV,r.setGV,r.setSV,r.setBV,r.setDA,r.setGA,r.setSA,r.setBA,
   r[xField],r.plannedTimeS,r.stageKey,r.phase,r.phasePart,r.stressElapsedS,r.signalTerminal,r.cycle,r.repeat,r.writeV,
   r.windowStartTicks,r.windowStopTicks,r.segmentStartTicks,r.segmentStopTicks,r.pairedSegmentStartTicks,r.pairedSegmentStopTicks,
   r.segmentStartV,r.segmentStopV,r.pairedSegmentStartV,r.pairedSegmentStopV,
   r.pulseBaseV,r.partnerBaseV,r.partnerLevelV,r.averageS]);
  const previous=new Map();
  for(const r of prior.rows){
   if(!r.observations.includes(signal))continue;
   const id=key(r);
   if(!previous.has(id))previous.set(id,{values:[],index:0});
   previous.get(id).values.push(r[signalField]);
  }
  let matched=0,paired=0,sum=0,max=null;
  for(const row of current.rows){
   if(!row.observations.includes(signal))continue;
   const entry=previous.get(key(row));
   if(!entry||entry.index>=entry.values.length)continue;
   matched++;
   const y=entry.values[entry.index++];
   if(!Number.isFinite(y)||!Number.isFinite(row[signalField]))continue;
   const delta=row[signalField]-y;
   paired++;sum+=delta;max=Math.max(max,Math.abs(delta));
  }
  return {previous:prior.summary,pairing:'Same signal, X, setpoints and programmed windows; repeats in order; no interpolation; current minus previous',
   matched,paired,...(yUnit?{['meanDelta'+yUnit]:paired?sum/paired:null,['maxAbsoluteDelta'+yUnit]:max}:{})};
 }

 function create({model,object,edit,readPage,validatePage,compile,cursor,project,timeout,publish,hasArchive}){
  const str={type:'string'},int={type:'integer'},base={tabId:str,revision:{...int,minimum:0}};
  const required=p=>object(p,Object.keys(p)),page={...base,pageId:str},routine={...base,routineId:str};
  const fields={path:str,value:{},unit:{type:'string',maxLength:12}};
  const list=(items,minItems=1)=>({type:'array',items,minItems,maxItems:16384});
  const edits=list(object(fields,['path','value']));
  const editSchemas={deviceEdit:required({...base,deviceId:str,name:{...str,minLength:1,maxLength:64}}),
   deviceNote:required({...base,deviceId:str,fields:object(Object.fromEntries(deviceFields.map(k=>[k,{...str,maxLength:2048}])))}),
   pageDelete:required(page),offlineEdit:required({...page,edits})};
  const reference={tabId:str,simulationId:str},index={...int,minimum:1};
  const selection={stageIndex:index,loop:index,pIndex:index,stageKey:str,signal:{type:'string',enum:Object.keys(signals)},compareWith:str};
  const literature=required({pageId:str,conditions:list(object({...fields,source:str},['path','value','source']),0)});
  const input={
   get:object({...page,offset:{...int,minimum:0},limit:{...int,minimum:1,maximum:128}},Object.keys(page)),paper:required({...base,...literature.properties}),estimate:required(routine),
   begin:object({...routine,requestId:{...str,minLength:1,maxLength:96},seed:{...int,minimum:0,maximum:4294967295},
    scenario:{...str,enum:['clean','quality']},literature},[...Object.keys(routine),'requestId']),
   status:required(reference),list:required({tabId:str}),
   read:object({...reference,offset:{...int,minimum:0},limit:{...index,maximum:128},settingsStage:index},Object.keys(reference)),
   analyze:object({...reference,...selection},[...Object.keys(reference),'stageIndex']),
   archive:object({...reference,comparison:object(selection,['stageIndex','compareWith'])},Object.keys(reference))
  };
  const descriptor=()=>({schema:'dkts.offline-page.v1',hardwareVerified:false,canExecute:false,
   scope:'Saved template inputs. IDs, project wiring, inactive banks and generated results are not writable fields. Bounds describe the model, NOT device limits.',
   units:parameters.units,
   completeValidationSchema:false,editCommand:'dkts.offline_page_edit'});
  function describe(){
   return {schema:'dkts.offline-routine.v1',provider:OWNER,...marks,session:'open project + originating Agent/MCP channel',
    templates:model.KINDS.filter(k=>k.id!=='iv').map(k=>k.id),limits:{points:MAX_POINTS,stages:32,readBatch:128},
    commands:{schema:'dkts.offline_page_get',edit:'dkts.offline_page_edit',validateAndPreview:'dkts.offline_routine_estimate',
     begin:'dkts.offline_routine_begin',status:'dkts.offline_routine_status',cancel:'dkts.offline_routine_cancel',
     results:'dkts.offline_routine_read',analyze:'dkts.offline_routine_analyze',archive:'dkts.offline_routine_archive'}};
  }
  function editContract(page){
   const fields=schema(model,page);
   if(!fields)return null;
   // Keep the old storage schema's promise: never include saved values.
   return {...descriptor(),fields:fields.map(({value,inputValue,...field})=>field)};
  }
  function get(args){
   return readPage(args,input.get,(state,page)=>{
    const fields=schema(model,page),check=validatePage(state,page);
    const {offset=0,limit=128}=args,total=fields?.length||0;
    if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>128)stop('offset 应为非负整数；limit 范围 1–128');
    return {...descriptor(),basis:{tabId:args.tabId,revision:args.revision,pageId:args.pageId},templateId:model.catalogTemplateOf(page),ports:state.portMapping,
     fields:fields?.slice(offset,offset+limit)||[],total,offset,nextOffset:offset+limit<total?offset+limit:null,supported:!!fields,validation:check};
   });
  }
  function paper(args){
   return readPage(args,input.paper,(state,page)=>{
    const p=projectFields(model,state,page,args.conditions,true);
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
   // A valid saved model can exceed a replay budget or require an
   // unsupported topology. Do not claim such a page compiled or ran.
   if(!validation.compiled&&!['UNSUPPORTED','FIXTURE_LIMIT'].includes(validation.issue?.code))return {issue:validation.issue};
   result.receipt.validation=validation;
   return result;
  }

  // Keep finished and interrupted prefixes with the originating open project.
  // Editing can interrupt an active simulation, but never changes prior samples.
  const sessions=new WeakMap(),fallback=new Map();
  let activeJob=null,disposed=false,serial=0,createdSession=false;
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
   const received=processed-counts.missing-counts.parseErrors-(counts.nonAcquired||0);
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
   jobs.set(job.id,job);createdSession=true;activeJob=job;schedule(job);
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
    result.comparison=compare(current,selectCurve(prior,{...args,stageIndex:at.index,signal:current.summary.signal??undefined}));
    result.comparison.sameFixture=job.seed===prior.seed&&job.scenario===prior.scenario;
    result.comparison.previousSettings=copy(at.settings);
    result.comparison.previousSeed=prior.seed;result.comparison.previousScenario=prior.scenario;
   }
   return result;
  }
  // Derived curves are projections, not replacements for the retained rows.
  // Every point, including a missing observation, retains its original index.
  function prediction(row,fit){
   const u=fit.yUnit;
   if(!u)return {index:row.index,signal:null,nonAcquired:true};
   const y=row[fit.signalField];
   const predicted=fit.models.map(m=>m['slope'+u+'per'+fit.xUnit.toUpperCase()]*row[fit.xField]+m['intercept'+u]);
   return {index:row.index,signal:fit.signal,['predicted'+u]:predicted,
    ['residual'+u]:predicted.map(value=>Number.isFinite(y)?y-value:null)};
  }

  function archive(args,execution){
   const job=terminal(lookup(args,execution,input.archive));
   const options=args.comparison;
   if(Object.hasOwn(args,'comparison'))verify(options,input.archive.properties.comparison);
   const selection=options?JSON.stringify([options.compareWith,options.stageIndex,options.loop??1,options.pIndex??1,options.stageKey??null,options.signal??null]):null;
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
    const keys=stage.profile?.readback?[...new Set(stage.samples.map(r=>r.stageKey))]:[undefined];
    for(const stageKey of keys){
     const curve=selectCurve(job,{stageIndex:stage.index,stageKey});
     if(!curve.rows.length)continue;
     curves.push(curve.summary);
     for(const row of curve.rows)predictions.push(prediction(row,curve.summary));
    }
   }
   // The raw table already stores the emitted slots verbatim. Duplicating
   // every planned slot inside the payload would double large PMU archives
   // and could make a cancelled prefix look like an entire generated trace.
   const archivedPlan={...job.plan,stages:job.plan.stages.map(({samples,...stage})=>stage)};
   const result=publish({id,name:'[合成 / Synthetic] '+job.id,source:{name:'offline-fixture',synthetic:true},
    metadata:{dataAssignments:[OWNER],synthetic:true,rawInstrumentResponse:false,offlineFixture:true},
    lineage:{role:'derived',producer:OWNER,operation:'offline-routine',parameters:{seed:job.seed,scenario:job.scenario,basis:job.plan.basis}},
    summary:{...snapshot,analysisScope:'First loop, first outer level and first signal per available stage or stress/readback substage; all raw synthetic rows retained.'},
    tables:[{name:'synthetic-fixture',rows:job.rows},{name:'derived-curve-summary',rows:curves},
     {name:'derived-predictions-and-residuals',rows:predictions}],
    payload:{...marks,...provenance,units,plan:archivedPlan,literature:job.evidence,analysis:comparison}});
   job.artifactId=result;job.selection=selection;
   return summary(job);
  }
  const action=(readOnly,description,spec,handler)=>[readOnly,description,spec,(args,execution)=>copy(handler(args,execution))];
  const write=(kind,description)=>action(false,description,editSchemas[kind],(args,e)=>edit(kind,args,e));
  const actions={
   device_annotate:write('deviceNote','Save optional device notes with revision and undo. Pass fields as strings; empty string clears one field. Descriptive limits or wiring are NOT authorization. No data or port changes.'),
   device_edit:write('deviceEdit','Rename a saved device by ID. Offline and undoable; no port, history or hardware change.'),
   page_delete:write('pageDelete','Remove only the saved test setup. Keeps data. Undoable, offline, never removes the last project page.'),
   offline_page_get:action(true,'Read typed page fields for all templates, units, bounds, dependencies, saved value and inputValue. Continue with nextOffset (limit ≤128). Planning scope only; no preparation or authorization.',input.get,get),
   offline_page_edit:write('offlineEdit','Atomic edits from offline_page_get. Use typed inputValue with exact unit when present, omit unit otherwise. Use .length to resize rows, .enabled to add a companion. Re-read after mode changes. Check validation.compiled separately for replay.'),
   offline_literature_check:action(true,'Check sourced model conditions against the selected page. Never fill missing conditions or verify actual hardware. Returns proposed edits only when complete.',input.paper,paper),
   offline_routine_estimate:action(true,'Preview all 17 saved templates in one synthetic schedule. Window slots are not ADC samples. CV is a bias-only plan; no CVU is assumed. No hardware time.',input.estimate,estimate),
   offline_routine_begin:action(false,'Simulate saved stages and loops from all 17 templates. Synthetic only; no real readbacks or device model. Unique requestId per experiment; same request is idempotent. Seed defaults to 1. clean or quality (C, unknown, missing, parse error, drift, jump). No device I/O.',input.begin,begin),
   offline_routine_list:action(true,'List this open project and channel’s synthetic routines, including cancelled or interrupted prefixes.',input.list,
    (a,e)=>[...access(a,e,input.list).values()].filter(j=>j.origin===e.source).map(j=>{checkJob(j);return summary(j);})),
   offline_routine_status:action(true,'Read synthetic progress or a terminal receipt, not hardware status.',input.status,(a,e)=>summary(lookup(a,e))),
   offline_routine_cancel:action(false,'Stop this synthetic routine only; retain the generated prefix. Never stops hardware.',input.status,
    (a,e)=>{const j=lookup(a,e);finish(j,'cancelled');return summary(j);}),
   offline_routine_read:action(true,'Read the exact synthetic rows by offset/limit (≤128). settingsStage optionally returns that stage’s saved settings.',input.read,readResult),
   offline_routine_analyze:action(true,'Fit one synthetic stage/loop/P curve (indices from 1). Choose signal from observations, e.g. Id, Ig, Vd or C. For stress, stageKey s1=first hold, m0=initial sweep, m1=first readback. Compare exact setpoints with compareWith. No device inference.',input.analyze,analyze),
   offline_routine_archive:action(false,'Save this terminal synthetic result and derived curves once as an analysis Artifact, never as a measurement. Optional comparison: {stageIndex,compareWith,loop?,pIndex?}.',input.archive,archive)
  };
  return {actions,editSchemas,describe,editContract,apply,invalidate,hotUpdateIdle:()=>!createdSession&&!activeJob,dispose(){invalidate();disposed=true;fallback.clear();}};
 }
 window.DKDSPluginModules.define(OWNER,'offlineRoutine',Object.freeze({create,change,timingGrid}),{replace:true});
})();

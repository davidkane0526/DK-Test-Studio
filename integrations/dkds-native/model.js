(() => {
 'use strict';
 // R-20261210-020: start+i*step leaves float residue (2.3−23·0.1 = −4.44e-16); toPrecision keeps it.
 // A level within a billionth of a step of zero is zero; others keep 12 significant digits.
 const gridLevel=(value,step)=>Math.abs(value)<=Math.abs(step)*1e-9?0:Number(Number(value).toPrecision(12));
 const MIXED_TIMELINE='pmu-smu-timeline';
 // R-20261223-004: one timing test. The port mapping decides which of the stored forms below it runs as.
 const MIXED_TIMELINE_KIND=Object.freeze({id:MIXED_TIMELINE,label:'脉冲时序',testType:'IVT'});
 const TIMELINE_SMU='smu-list-pulse',TIMELINE_PAIR='pmu-steps';
 const MIXED_ROUTES=Object.freeze({'after-group':'pmu-smu-hybrid','after-point':'pmu-smu-interleave',during:'pmu-smu-corun'});
 const MIXED_ANCHORS=Object.freeze(Object.fromEntries(Object.entries(MIXED_ROUTES).map(([anchor,route])=>[route,anchor])));
 const isMixedTimelineTemplate=id=>[MIXED_TIMELINE,TIMELINE_SMU,TIMELINE_PAIR].includes(id)||Object.hasOwn(MIXED_ANCHORS,id);
 const KINDS=Object.freeze([
  {id:'iv',label:'I–V 扫描',testType:'DC'},
  {id:'dc',label:'DC 测试',testType:'DC'},
  {id:'transfer',label:'转移特性',testType:'DC'},
  {id:'output',label:'输出特性',testType:'DC'},
  {id:'dualgate',label:'双栅转移',testType:'DC'},
  {id:'dualgate-sync',label:'双栅同步',testType:'DC'},
  {id:'pund',label:'PUND',testType:'Pulse'},
  {id:'endurance',label:'耐久性',testType:'Cycle'},
  {id:'pe-loop',label:'P-E 回线',testType:'Pulse'},
  {id:'prog-erase',label:'编程/擦除',testType:'Pulse'},
  {id:'retention',label:'保持特性',testType:'Time'},
  {id:'arb',label:'任意波形',testType:'Pulse'},
  {id:'pmu-smu-corun',label:'PMU + SMU 并行采集（实验）',testType:'Pulse'},
  {id:'pmu-smu-hybrid',label:'PMU + SMU 混合测试',testType:'Pulse'},
  {id:'pmu-smu-interleave',label:'PMU / SMU 交错扫描',testType:'Pulse'},
  {id:'time',label:'时间扫描',testType:'IVT'},
  {id:'smu-list-pulse',label:'SMU 脉冲时序',testType:'IVT'},
  {id:'pulse',label:'Pulse I–V',testType:'Pulse'},
  {id:'cv',label:'C–V 扫描',testType:'CV'},
  // R-20261212-010: stress–measure. Stress and DC measurement alternate; BTI and HCI are its templates.
  {id:'stress',label:'应力–测量',testType:'Stress'},
  {id:'bti',label:'BTI',testType:'Stress'},
  {id:'hci',label:'HCI',testType:'Stress'}
 ]);
 // R-20261211-014: built-in tests in groups, for the template tree and the + Page menu.
 // R-20261211-019: built-ins as base tests with the tests derived from them: DC 测试 (resistors and transistors),
 // 时间扫描 and C–V. The base test and each derived one open as a test and join the routine.
 const TEST_CATEGORIES=Object.freeze([
  {id:'dc',parent:'dc',label:'DC 测试',kinds:['transfer','output','dualgate','dualgate-sync','pulse']},
  {id:'arb',parent:'arb',label:'任意波形',kinds:['pund','pe-loop','endurance','prog-erase']},
  {id:'time',parent:'time',label:'时间扫描',kinds:[MIXED_TIMELINE,'retention']},
  {id:'cv',parent:'cv',label:'C–V 扫描',kinds:[]},
  {id:'stress',parent:'stress',label:'应力–测量',kinds:['bti','hci']}
 ]);
 // Kinds that are offered as new tests, by group; a kind in no group goes to 其他.
 function testCategories(kinds){
  const offerMixed=kinds.some(kind=>isMixedTimelineTemplate(kind.id));
  kinds=kinds.filter(kind=>!isMixedTimelineTemplate(kind.id));
  if(offerMixed)kinds=[...kinds,MIXED_TIMELINE_KIND];
  const byId=new Map(kinds.map(kind=>[kind.id,kind])),placed=new Set();
  const rows=TEST_CATEGORIES.filter(category=>byId.has(category.parent)).map(category=>{
   placed.add(category.parent);
   return {...category,kinds:category.kinds.filter(id=>byId.has(id)&&!placed.has(id)&&placed.add(id))};
  });
  const rest=kinds.map(kind=>kind.id).filter(id=>!placed.has(id));
  if(rest.length)rows.push({id:'other',parent:null,label:'其他',kinds:rest});
  return rows.filter(row=>row.parent||row.kinds.length).map(row=>({...row,parentKind:row.parent?byId.get(row.parent):null,kinds:row.kinds.map(id=>byId.get(id))}));
 }
 const clone=x=>JSON.parse(JSON.stringify(x));
 // Offline scan structure mirrors the nested Xsweep/Psweep programming model.
 // No field in this project state authorizes or sends an instrument command.
 const segment=(mode='voltage',axis='X')=>({
  start:'0',stop:axis==='P'?'1':mode==='current'?'0.01':'2',
  step:mode==='current'?'0.001':'0.1',delayMs:'20',range:'auto',speed:'Normal'
 });
 const defaultSweep=()=>({
  contractVersion:2,loops:'1',xRepeats:'1',pRepeats:'1',pEnabled:false,
  mode:'linear',speed:'Normal',pointDelay:'20',
  xSegments:[segment()],pSegments:[segment('voltage','P')]
 });
 const sweepKeys=Object.freeze(['loops','xRepeats','pRepeats','pEnabled','mode','speed','pointDelay']);
 const segmentKeys=Object.freeze(['start','stop','step','delayMs','range','speed']);
 const positiveInt=(raw,max,label)=>{
  const text=String(raw??'');
  if(!/^[1-9][0-9]*$/.test(text))throw Error(label+' must be a positive integer');
  const n=Number(text);
  if(!Number.isSafeInteger(n)||n>max)throw Error(label+' exceeds planning bound');
  return n;
 };
 const numeric=(raw,label)=>{
  const text=String(raw??'').trim();
  if(!/^[+-]?(?:[0-9]+[.]?[0-9]*|[.][0-9]+)(?:[eE][+-]?[0-9]+)?$/.test(text)||
      !Number.isFinite(Number(text)))throw Error('Invalid numeric input: '+label);
  return Number(text);
 };
 function atField(field,validate){
  try{return validate();}
  catch(error){error.field??=field;throw error;}
 }
 function invalidField(field,message){
  throw Object.assign(Error(message),{field});
 }
 const TIME_PMU_MODE='pmu-segmented';
 const TIME_PLAN_MAX_POINTS=65536;
 const TIME_TERMINALS=['D','G','S','B'];
 const timeTerminalDefaults=value=>Object.fromEntries(TIME_TERMINALS.map(key=>[key,value]));
 const SMU_PULSE_DEFAULTS=Object.freeze({
  start:'0.1',stop:'1',step:'0.1',onMs:'5',offMs:'20',drainLimitA:'0.001',
  gateRole:'off',gateV:'0',gateLimitA:'0.001',segments:Object.freeze([]),direction:'forward'
 });
 const TIMED_DEFAULTS=Object.freeze({
  time:Object.freeze({mode:'linear-step',smuMode:'',pmu:null,reference:'',biasRelations:Object.freeze({}),sourceModes:Object.freeze(timeTerminalDefaults('voltage')),voltageLimitsV:Object.freeze(timeTerminalDefaults('')),
   switchStepS:'0.1',sampleStepS:'0.1',listDelayS:'0.1',cycles:'1',integrationPreset:'instrument',integrationS:'',
   segments:Object.freeze([{durationS:'1',bias:timeTerminalDefaults('0'),currentBias:timeTerminalDefaults('0')}]),
   events:Object.freeze([{terminal:'D',quantity:'Current',startS:'0.1',intervalS:'0.1',averageS:'0.02',points:'9'}]),modeSettings:null}),
  retention:Object.freeze({terminal:'D',hold:'off',conditionV:'0',conditionS:'0',holdV:'0',readV:'0.1',
   firstS:'1',lastS:'100',windowS:'0.05',readSettleS:'0.05',points:'10',spacing:'log',complianceA:'0.001',
   readType:'legacy',instrument:'smu',sourceMode:'voltage',readA:'1e-6',complianceV:'1',smuRangeA:'auto',
   rateHz:'10',pmuRateHz:'1000',rangeV:'10',loadOhms:'1000000',currentRangeA:'',resultMode:'mean',averageStartS:'0',averageEndS:'',
   timeline:Object.freeze([{kind:'off',durationS:'1'},{kind:'read',durationS:'0.25'}])}),
  pulse:Object.freeze({terminal:'D',channel:'1',rangeV:'10',loadOhms:'1000000',sweep:'amplitude',fixedV:'0',basePeakV:'',
   start:'0.1',stop:'1',step:'0.1',widthUs:'500',periodUs:'1000',riseUs:'10',fallUs:'10',
   delayUs:'0',holdUs:'0',baseDelayUs:'0',windowStartUs:'100',windowTimeUs:'300',
   pulseCount:'1',outputs:'',mode:'spot',spotWindows:'high',rateHz:'1000000',sampleStepUs:'',currentRangeA:'',rangePolicy:'fixed',llec:'off',prePercent:'0',postPercent:'0',
   secondary:null,arb:null,arbPartner:null,sequenceDrainBias:null,interleave:null,corun:null,steps:null,arbEdgeMode:'',arbEdgePercent:'',arbEdgeRequest:'',biasSteps:null,biasPartner:null,smu:null,xSegments:Object.freeze([]),
   sweepMode:'sweep',testMode:'sweep',autoRoutePulse:null,direction:'forward',pund:null,endurance:null,peLoop:null})
 });
 function defaultBiasSteps(){
  return {edgeMode:'auto',edgePercent:'',edgeUs:'',loops:'1',segments:['0','1','0'].map((biasV,index)=>({
   biasV,durationUs:'10',measure:index===1,measureStartUs:'0',measureStopUs:''
  }))};
 }
 // R-20261211-020: the segment table is edited as one row per level. A row is "go to this level (edge),
 // stay there (flat top)"; the edge is added by itself when the level changes and dropped when it does
 // not, and the measurement covers the flat top unless said otherwise. Stored as ramp + hold segments.
 const sameLevel=(a,b)=>Number(a)===Number(b);
 const fullWindow=s=>!!s&&s.measure===true&&Number(s.measureStartUs||0)===0&&
  (s.measureStopUs===''||s.measureStopUs==null||Number(s.measureStopUs)===Number(s.durationUs));
 const pulseCapabilities=()=>window.DKDSPluginModules.require('com.dkts.keithley-4200','dkts-capabilities');
 const pulseEdgeUs=(width,percent)=>pulseCapabilities().pulseEdgeUs(width,percent);
 const pulseEdge=(basis,percent)=>percent?{edgeBasisUs:basis,edgePercent:percent}:{};
 // Edge time when none is given: 1 % of the flat top, kept within 1–100 µs.
 function autoEdgeUs(holdUs){
  const hold=Number(holdUs);
  const edge=Number.isFinite(hold)&&hold>0?Math.round(hold)/100:1;
  return String(Math.min(100,Math.max(1,Number(edge.toPrecision(6)))));
 }
 function arbLevelRows(block,partnerBlock){
  const segments=block?.segments||[],partner=partnerBlock?.segments,rows=[];
  const isEdge=i=>!sameLevel(segments[i].startV,segments[i].stopV)||
   (partner&&!sameLevel(partner[i].startV,partner[i].stopV));
  for(let i=0;i<segments.length;){
   const s=segments[i],next=segments[i+1];
   let ramp=null,hold=null;
   if(isEdge(i)){
    ramp=s;i++;
    if(next&&!isEdge(i)&&sameLevel(next.stopV,s.stopV)&&
       (!partner||sameLevel(partner[i].stopV,partner[i-1].stopV))){hold=next;i++;}
   }else{hold=s;i++;}
   const custom=[ramp,hold].some(x=>x?.measure&&!fullWindow(x));
   const edgeOn=fullWindow(ramp),topOn=fullWindow(hold);
   const measure=custom?'custom':edgeOn&&topOn?'all':edgeOn?(hold?'edge':'all'):topOn?(ramp?'top':'all'):'off';
   rows.push({level:String((ramp||hold).stopV),edgeUs:ramp?String(ramp.durationUs):'',holdUs:hold?String(hold.durationUs):'',
    measure,ramp,hold,...(partner?{partnerLevel:String(partner[i-1].stopV)}:{})});
  }
  return rows;
 }
 function arbFromLevelRows(rows,startLevel,partnerStart){
  let previous=String(startLevel??'0');
  let partnerPrevious=String(partnerStart??'0');
  const paired=partnerStart!==undefined;
  const segments=[];
  const keep=(source,durationUs)=>source?.measure&&Number(source.measureStopUs||source.durationUs)<=Number(durationUs)?
   {measure:true,measureStartUs:String(source.measureStartUs||'0'),measureStopUs:String(source.measureStopUs||durationUs)}:null;
  for(const row of rows){
   const level=String(row.level??'').trim()===''?previous:String(row.level).trim();
   const partnerLevel=row.partnerLevel===undefined?partnerPrevious:String(row.partnerLevel);
   const edge=!sameLevel(level,previous)||paired&&!sameLevel(partnerLevel,partnerPrevious);
   let holdUs=String(row.holdUs??'').trim();
   if(!edge&&!(Number(holdUs)>0))holdUs='10';
   const hasHold=Number(holdUs)>0;
   const measure=row.measure||'off';
   const window=(source,us,on)=>measure==='custom'?keep(source,us)||{measure:false,measureStartUs:'0',measureStopUs:'0'}:
    on?{measure:true,measureStartUs:'0',measureStopUs:String(us)}:{measure:false,measureStartUs:'0',measureStopUs:'0'};
   // A row with only one part measures that part whichever of edge or flat top was chosen.
   const measureEdge=measure==='all'||measure==='edge'||!hasHold&&measure==='top';
   const measureTop=measure==='all'||measure==='top'||!edge&&measure==='edge';
   if(edge){
    const basis=hasHold?holdUs:row.ramp?.edgeBasisUs;
    const storedEdge=Number(row.edgeUs)>0;
    const ratio=!storedEdge&&hasHold?pulseCapabilities().DEFAULT_PMU_EDGE_PERCENT:'';
    const edgeUs=ratio?String(pulseEdgeUs(basis,ratio)):storedEdge?String(row.edgeUs).trim():autoEdgeUs('');
    segments.push({startV:previous,stopV:level,durationUs:edgeUs,...window(row.ramp,edgeUs,measureEdge),
     ...pulseEdge(basis,ratio||row.ramp?.edgePercent),
     ...(paired?{partnerStartV:partnerPrevious,partnerStopV:partnerLevel}:{})});
   }
   if(hasHold)segments.push({startV:level,stopV:level,durationUs:holdUs,...window(row.hold,holdUs,measureTop),
    ...(paired?{partnerStartV:partnerLevel,partnerStopV:partnerLevel}:{})});
   previous=level;
   partnerPrevious=partnerLevel;
  }
  return segments;
 }
 function arbPulseParts(arb,companion){
  const blocks=arb.blocks||[arb],paired=companion&&(companion.blocks||[companion]);
  return blocks.map((block,b)=>{
   const segments=block.segments,other=paired?.[b]?.segments;
   const ramps=segments.map((seg,i)=>!sameLevel(seg.startV,seg.stopV)||
    Boolean(other?.[i]&&!sameLevel(other[i].startV,other[i].stopV)));
   const own=segments.map((seg,i)=>{
    if(!ramps[i])return null;
    const distance=key=>Math.abs(Number(seg[key])-Number(segments[0].startV))+
     Math.abs(Number(other?.[i]?.[key]??0)-Number(other?.[0]?.startV??0));
    const adjacent=distance('startV')>distance('stopV')?i-1:i+1;
    return segments[adjacent]&&!ramps[adjacent]?adjacent:null;
   });
   const edges=segments.map(()=>[]);
   own.forEach((owner,i)=>{if(owner!==null)edges[owner].push(i);});
   const widthUs=segments.map((seg,i)=>Number((Number(seg.durationUs)+
    edges[i].reduce((sum,j)=>sum+Number(segments[j].durationUs),0)).toFixed(8)));
   return {ramps,own,edges,widthUs};
  });
 }
 function resizeArbSegment(segment,durationUs,checkedEdge){
  const duration=String(Number(Number(durationUs).toFixed(8)));
  const {edgeBasisUs,edgePercent,...row}=segment;
  const scale=key=>String(Math.round(Number(row[key]||0)*Number(duration)/Number(row.durationUs)*100)/100);
  return {...row,durationUs:duration,...(checkedEdge?{checkedEdge}:{}),
   ...(row.measure?{measureStartUs:scale('measureStartUs'),measureStopUs:scale('measureStopUs')}: {})};
 }
 function fitArbPulses(settings,requested,context,overrides=[]){
  const {arb,arbPartner}=settings,blocks=arb.blocks||[arb];
  const paired=arbPartner&&(arbPartner.arb.blocks||[arbPartner.arb]);
  const parts=arbPulseParts(arb,arbPartner?.arb),cap=pulseCapabilities();
  const pulses=[];
  let minimumUs=0;
  for(const [b,part] of parts.entries()){
   const segments=blocks[b].segments;
   part.widthUs=part.widthUs.map((width,i)=>overrides[b]?.[i]??width);
   for(const [i,edgeIndices] of part.edges.entries())if(edgeIndices.length){
    pulses.push({widthUs:part.widthUs[i],edges:edgeIndices.length});
    for(const j of edgeIndices){
     const main=segments[j],other=paired?.[b]?.segments[j];
     minimumUs=Math.max(minimumUs,cap.pmuTransitionMinimumUs(settings,main.startV,main.stopV,main.measure,context?.withRpm),
      other?cap.pmuTransitionMinimumUs(arbPartner,other.startV,other.stopV,other.measure,context?.partnerWithRpm??context?.withRpm):0);
    }
   }
  }
  const fit=cap.fitPmuEdges(pulses,minimumUs,requested);
  const resize=(block,b)=>({...block,segments:block.segments.map((seg,i)=>{
   const part=parts[b],count=part.edges[i].length;
   if(part.own[i]!==null)return resizeArbSegment(seg,fit.edgeUs,'auto');
   if(count||overrides[b]?.[i]!==undefined)return resizeArbSegment(seg,Number(part.widthUs[i])-count*fit.edgeUs);
   return seg;
  })});
  return {...fit,arb:{blocks:blocks.map(resize)},companion:paired?{blocks:paired.map(resize)}:undefined};
 }
 function pmuPresetEdges(key,raw,settings,context,requested){
  const cap=pulseCapabilities();
  // Use the unretimed waveform only to find actual voltage transitions on both channels.
  const source={...raw};delete source.edgeTimeUs;delete source.totalPulseWidths;
  const program=key==='pund'?{arb:pundArb(source)}:key==='endurance'?enduranceProgram(source):peProgram(source);
  const partner=settings.arbPartner;
  const other=key==='endurance'&&partner?.enduranceBias?enduranceProgram(source,partner.enduranceBias).arb:null;
  const widths=key==='pund'?[raw.widthUs]:key==='peLoop'?[raw.writeUs,raw.readUs]:
   [raw.widthUs,raw.widthMinusUs||raw.widthUs,...(raw.readType==='resistance'?[raw.readWidthUs]:[])];
  let minimumUs=0;
  for(const [b,block] of (program.arb.blocks||[program.arb]).entries())for(const [i,seg] of block.segments.entries()){
   const peer=other?.blocks[b]?.segments[i];
   minimumUs=Math.max(minimumUs,cap.pmuTransitionMinimumUs(settings,seg.startV,seg.stopV,seg.measure,context?.withRpm),
    peer?cap.pmuTransitionMinimumUs(partner,peer.startV,peer.stopV,peer.measure,context?.partnerWithRpm??context?.withRpm):0);
  }
  const fit=cap.fitPmuEdges(widths.map(widthUs=>({widthUs,edges:2})),minimumUs,requested);
  return {...raw,edgePercent:fit.percent,edgeRequest:requested??'auto',edgeTimeUs:String(fit.edgeUs),totalPulseWidths:true};
 }
 const pulseFlatUs=(width,edge,raw)=>raw?.totalPulseWidths?Number((width-2*edge).toFixed(8)):width;
 const pulseWindowUs=(time,raw)=>raw?.totalPulseWidths?Math.round(time*100)/100:time;
 const measuredPulseEdge=(width,raw)=>raw?.totalPulseWidths?{checkedEdge:'auto'}:pulseEdge(width,raw?.edgePercent);
 // Resolve only the executable copy so switching back to independent levels restores the saved edits.
 function resolveTimingVoltages(settings){
  const byBias=settings.testMode==='bias-steps';
  const partner=byBias?settings.biasPartner:settings.arbPartner;
  if(!partner?.voltageFormula)return settings;
  const field=(byBias?'biasPartner':'arbPartner')+'.voltageFormula';
  return atField(field,()=>{
   const evaluate=generatorEvaluator(partner.voltageFormula,{},'NMOS',false);
   const voltage=value=>String(evaluate(numeric(value,'Source voltage')));
   if(byBias)return {...settings,biasSteps:{...settings.biasSteps,segments:settings.biasSteps.segments.map(segment=>({
    ...segment,partnerBiasV:voltage(segment.biasV)
   }))}};
   const blocks=settings.arb.blocks||[settings.arb],partnerBlocks=partner.arb.blocks||[partner.arb];
   return {...settings,arbPartner:{...partner,arb:{blocks:blocks.map((block,i)=>({
    ...partnerBlocks[i],loops:block.loops,segments:block.segments.map((segment,j)=>({
     ...partnerBlocks[i]?.segments[j],startV:voltage(segment.startV),stopV:voltage(segment.stopV),
     durationUs:segment.durationUs,
     measure:partnerBlocks[i]?.segments[j]?.measure??segment.measure,
     measureStartUs:partnerBlocks[i]?.segments[j]?.measureStartUs??segment.measureStartUs,
     measureStopUs:partnerBlocks[i]?.segments[j]?.measureStopUs??segment.measureStopUs
    }))
   }))}}};
  });
 }
 // R-20261211-010: PUND is a Segment ARB preset with the 17 segments of Clarius nvm pundTest
 // (wait, P, wait, U, wait, N, wait, D, wait): two +Vp pulses, then two −Vp pulses, every segment sampled.
 const PUND_DEFAULTS=Object.freeze({vp:'3',riseUs:'10',widthUs:'10',delayUs:'10',areaUm2:''});
 const PUND_PULSES=Object.freeze(['P','U','N','D']);
 function pundParams(raw){
  const p={...PUND_DEFAULTS,...raw},out={};
  const num=(key,label,check)=>{const text=String(p[key]??'').trim(),n=Number(text);
   if(!text||!Number.isFinite(n)||!check(n))throw Object.assign(Error(label),{field:'pund.'+key});return n;};
  out.vp=num('vp','PUND 脉冲幅值 Vp 须大于 0 V',n=>n>0);
  out.widthUs=num('widthUs','PUND 脉宽须大于 0 µs',n=>n>0);
  out.riseUs=p.totalPulseWidths?num('edgeTimeUs','PUND 边沿须大于 0 µs',n=>n>0):
   p.edgePercent?pulseEdgeUs(out.widthUs,p.edgePercent):num('riseUs','PUND 上升/下降时间须大于 0 µs',n=>n>0);
  out.widthUs=pulseFlatUs(out.widthUs,out.riseUs,p);
  out.delayUs=num('delayUs','PUND 脉冲间隔须大于 0 µs',n=>n>0);
  const area=String(p.areaUm2??'').trim();
  out.areaUm2=area===''?null:num('areaUm2','PUND 电容面积须大于 0 µm²',n=>n>0);
  return Object.freeze(out);
 }
 // Start and end (µs from the waveform start) of the four pulses, rise to fall included.
 function pundWindows(raw,compiledSegments){
  const p=pundParams(raw),pulse=2*p.riseUs+p.widthUs;
  // The submitted SARB table is authoritative. Never reinterpret a total width as a plateau
  // or silently use the preview if the compiled measurement has a different layout.
  if(compiledSegments!=null){
   if(!Array.isArray(compiledSegments)||compiledSegments.length!==17)return [];
   const ends=[0];
   for(const s of compiledSegments){
    if(!s?.measure||s.startTicks!==0||s.stopTicks!==s.durationTicks||!Number.isSafeInteger(s.durationTicks)||s.durationTicks<=0)return [];
    const end=ends.at(-1)+s.durationTicks;if(!Number.isSafeInteger(end))return [];
    ends.push(end);
   }
   return PUND_PULSES.map((name,i)=>Object.freeze({name,startUs:ends[4*i+1]/100,stopUs:ends[4*i+4]/100,levelV:i<2?p.vp:-p.vp}));
  }
  return PUND_PULSES.map((name,i)=>{const startUs=p.delayUs+i*(pulse+p.delayUs);
   return Object.freeze({name,startUs,stopUs:startUs+pulse,levelV:i<2?p.vp:-p.vp});});
 }
 function pundArb(raw){
  const p=pundParams(raw),text=n=>String(Number(n.toPrecision(12))||0);
  const seg=(a,b,us)=>({startV:text(a),stopV:text(b),durationUs:text(us),measure:true,measureStartUs:'0',measureStopUs:text(us)});
  const edge=(a,b)=>({...seg(a,b,p.riseUs),...measuredPulseEdge(p.widthUs,raw)});
  const segments=[seg(0,0,p.delayUs)];
  for(const w of pundWindows(raw))segments.push(edge(0,w.levelV),seg(w.levelV,w.levelV,p.widthUs),edge(w.levelV,0),seg(0,0,p.delayUs));
  return {loops:'1',segments};
 }
 // Highest PMU rate (200 MSa/s divided by a whole number) that keeps the whole waveform under 50 000 samples.
 function pundRateHz(raw){
  const p=pundParams(raw),totalS=(5*p.delayUs+4*(2*p.riseUs+p.widthUs))*1e-6;
  const n=Math.max(1,Math.ceil(200e6*totalS/50000-1e-9));
  return String(Math.max(1000,Math.floor(200e6/n)));
 }
 // The charges are read at the planned pulse windows, so they hold only while the table is the generated one.
 function pundMatches(timing){
  if(!timing?.pund||timing.arbPartner)return false;
  try{const want=pundArb(timing.pund).segments,have=(timing.arb?.blocks?.length===1?timing.arb.blocks[0]:timing.arb);
   return String(have?.loops??'1')==='1'&&Array.isArray(have?.segments)&&have.segments.length===want.length&&
    want.every((w,i)=>['startV','stopV','durationUs'].every(k=>Number(have.segments[i][k])===Number(w[k]))&&have.segments[i].measure===true&&
     Number(have.segments[i].measureStartUs)===0&&Number(have.segments[i].measureStopUs)===Number(w.durationUs));}
  catch{return false;}
 }
 // R-20261211-015: endurance on Segment ARB. Bipolar stress cycles (+V then −V) run in looped sequences
 // between read checkpoints spaced per decade (0 or 1, …, N cycles). Two read modes:
 //  pulse (断电 · 脉冲读取): the output returns to 0 V between cycles; only the read is sampled, a PUND or
 //   a small read pulse after each of the two stress pulses (resistance).
 //  continuous (不断电 · 一直读取): no separate read. At each checkpoint one stress cycle is sampled as it
 //   runs: the whole cycle (switching charge Q+ and Q−), or for resistance the hold at Vread between pulses,
 //   where the output stays at Vread for the whole test.
 const ENDURANCE_DEFAULTS=Object.freeze({readMode:'pulse',readType:'pund',vPlus:'3',vMinus:'-3',riseUs:'10',widthUs:'10',widthMinusUs:'',gapUs:'10',
  cycles:'1000000',perDecade:'1',readSpacing:'log',readCount:'7',vRead:'0.1',readWidthUs:'100',areaUm2:''});
 const ENDURANCE_MAX_CYCLES=1e10;
 function enduranceParams(raw){
  const p={...ENDURANCE_DEFAULTS,...raw},out={};
  if(!['pulse','continuous'].includes(p.readMode))throw Object.assign(Error('耐久读取方式无效'),{field:'endurance.readMode'});
  if(!['pund','resistance'].includes(p.readType))throw Object.assign(Error('耐久读取内容无效'),{field:'endurance.readType'});
  out.readMode=p.readMode;out.readType=p.readType;
  const num=(key,label,check)=>{const text=String(p[key]??'').trim(),n=Number(text);
   if(!text||!Number.isFinite(n)||!check(n))throw Object.assign(Error(label),{field:'endurance.'+key});return n;};
  out.vPlus=num('vPlus','正向应力电压须大于 0 V',n=>n>0&&n<=40);
  out.vMinus=num('vMinus','负向应力电压须小于 0 V',n=>n<0&&n>=-40);
  out.riseUs=num('riseUs','上升/下降时间须大于 0 µs',n=>n>0);
  out.widthUs=num('widthUs','脉宽须大于 0 µs',n=>n>0);
  // R-20261211-017: PRAM and some RRAM need a different − pulse (short RESET, long SET); empty is the same width.
  out.widthMinusUs=String(p.widthMinusUs??'').trim()===''?out.widthUs:num('widthMinusUs','负脉冲脉宽须大于 0 µs',n=>n>0);
  out.gapUs=num('gapUs','脉冲间隔须大于 0 µs',n=>n>0);
  out.cycles=num('cycles','循环次数须为 1–1e10 的整数',n=>Number.isInteger(n)&&n>=1&&n<=ENDURANCE_MAX_CYCLES);
  // R-20261211-019: reads are set as a count, spread logarithmically (1, 10, 100…) or evenly over the cycles.
  // A page saved before readCount existed keeps its reads per decade.
  out.legacyPerDecade=raw?.readCount===undefined&&raw?.perDecade!==undefined;
  if(out.legacyPerDecade)out.perDecade=num('perDecade','每十倍读取点须为 1–10',n=>Number.isInteger(n)&&n>=1&&n<=10);
  else{
   if(!['log','linear'].includes(p.readSpacing))throw Object.assign(Error('读取分布无效'),{field:'endurance.readSpacing'});
   out.readSpacing=p.readSpacing;
   out.readCount=num('readCount','读取次数须为 1–200 的整数',n=>Number.isInteger(n)&&n>=1&&n<=200);
  }
  out.vRead=num('vRead','读取电压须在 ±10 V 内且不为 0',n=>n!==0&&Math.abs(n)<=10);
  out.readWidthUs=num('readWidthUs','读取时长须大于 0 µs',n=>n>0);
  const area=String(p.areaUm2??'').trim();
  out.areaUm2=area===''?null:num('areaUm2','电容面积须大于 0 µm²',n=>n>0);
  return Object.freeze(out);
 }
 // Cycle counts at which a read is taken: 1, 10^(1/k), … up to N (a pristine read at 0 for a PUND read pulse).
 function enduranceCheckpoints(raw){
  const p=enduranceParams(raw),points=new Set();
  if(p.legacyPerDecade){
   points.add(1);
   for(let i=1;;i++){const c=Math.round(10**(i/p.perDecade));if(c>=p.cycles)break;points.add(c);}
  }else if(p.readSpacing==='log'){
   // n reads from cycle 1 to the last cycle, equally spaced on a log axis.
   for(let i=0;i<p.readCount;i++)points.add(Math.max(1,Math.round(p.cycles**(p.readCount===1?1:i/(p.readCount-1)))));
  }else for(let i=1;i<=p.readCount;i++)points.add(Math.max(1,Math.round(p.cycles*i/p.readCount)));
  points.add(p.cycles);
  const list=[...points].sort((a,b)=>a-b);
  return p.readMode==='pulse'&&p.readType==='pund'?[0,...list]:list;
 }
 // The waveform and the sampled reads: each read is one run of contiguous samples with its windows
 // (µs from the read's first sample).
 function enduranceProgram(raw,companion){
  const p=enduranceParams(raw),text=n=>String(Number(Number(n).toPrecision(12))||0);
  const levels={zero:0,plus:p.vPlus,minus:p.vMinus,read:p.vRead};
  if(companion)for(const [phase,key] of [['plus','vPlus'],['minus','vMinus'],['read','vRead']]){
   const field='arbPartner.enduranceBias.'+key;
   levels[phase]=atField(field,()=>numeric(companion[key]??'0',key));
   if(Math.abs(levels[phase])>40)invalidField(field,'Pulse base or top exceeds the selected voltage range');
  }
  const seg=(a,b,us,measure=false,from=0,to=us)=>({startV:text(levels[a]),stopV:text(levels[b]),durationUs:text(us),measure,
   measureStartUs:text(measure?from:0),measureStopUs:text(measure?to:0)});
  const rise=width=>raw?.totalPulseWidths?Number(raw.edgeTimeUs):raw?.edgePercent?pulseEdgeUs(width,raw.edgePercent):p.riseUs;
  const flat=width=>pulseFlatUs(width,rise(width),raw);
  const edge=(a,b,width,measure)=>({...seg(a,b,rise(width),measure),...measuredPulseEdge(width,raw)});
  const pulse=(h,v,measure,width=v==='minus'?p.widthMinusUs:p.widthUs)=>[edge(h,v,width,measure),seg(v,v,flat(width),measure),edge(v,h,width,measure)];
  const resistance=p.readType==='resistance',hold=p.readMode==='continuous'&&resistance?'read':'zero';
  const gap=p.readMode==='continuous'&&resistance?p.readWidthUs:p.gapUs;
  // One stress cycle at hold level h; `sample` measures all of it (whole) or only the holds (holds).
  // The last hold of a whole sampled cycle stops at 80 %, so two sampled cycles in a row stay apart in time.
  const cycle=(sample)=>[...pulse(hold,'plus',sample==='whole'),seg(hold,hold,gap,sample!==false,sample==='holds'?gap*0.2:0,gap),
   ...pulse(hold,'minus',sample==='whole'),seg(hold,hold,gap,sample!==false,sample==='holds'?gap*0.2:0,sample==='whole'?gap*0.8:gap)];
  const pulseSpan=2*rise(p.widthUs)+flat(p.widthUs),minusSpan=2*rise(p.widthMinusUs)+flat(p.widthMinusUs);
  const checkpoints=enduranceCheckpoints(p),blocks=[],reads=[];
  const stress=loops=>{if(loops>0)blocks.push({loops:String(loops),segments:cycle(false)});};
  let previous=0;
  checkpoints.forEach((cycles,index)=>{
   if(p.readMode==='pulse'&&p.readType==='pund'){
    stress(cycles-previous);
    const segments=[seg('zero','zero',p.gapUs,true)];
    for(const phase of ['plus','plus','minus','minus'])segments.push(...pulse('zero',phase,true,p.widthUs),seg('zero','zero',p.gapUs,true));
    blocks.push({loops:'1',segments});
    reads.push({cycles,kind:'pund',durationUs:5*p.gapUs+4*pulseSpan,
     windows:['P','U','N','D'].map((name,i)=>({name,startUs:p.gapUs+i*(pulseSpan+p.gapUs),stopUs:p.gapUs+i*(pulseSpan+p.gapUs)+pulseSpan}))});
   }else if(p.readMode==='pulse'){
    // Resistance: one stress cycle with a read pulse after each stress pulse; the stress pulses are not sampled.
    stress(cycles-previous-1);
    const gapSegment=()=>seg('zero','zero',p.gapUs);
    const readFlat=flat(p.readWidthUs),readStart=pulseWindowUs(readFlat*0.2,raw),readDuration=readFlat-readStart;
    const read=()=>[edge('zero','read',p.readWidthUs),seg('read','read',readFlat,true,readStart,readFlat),
     edge('read','zero',p.readWidthUs),gapSegment()];
    blocks.push({loops:'1',segments:[...pulse('zero','plus',false),gapSegment(),...read(),...pulse('zero','minus',false),gapSegment(),...read()]});
    for(const kind of ['after+','after-'])reads.push({cycles,kind,durationUs:readDuration,windows:[{name:kind,startUs:0,stopUs:readDuration}]});
   }else{
    // The initial transition belongs before the first stress cycle even
    // when the first read is later. It must not repeat with a loop block.
    const intro=index===0&&hold!=='zero'?[edge('zero',hold,p.readWidthUs),seg(hold,hold,rise(p.readWidthUs))]:[];
    if(intro.length&&cycles>1){
     blocks.push({loops:'1',segments:[...intro,...cycle(false)]});
     stress(cycles-2);
    }else stress(cycles-previous-1);
    const segments=cycle(resistance?'holds':'whole');
    if(cycles===1)segments.unshift(...intro);
    blocks.push({loops:'1',segments});
    if(resistance)for(const kind of ['after+','after-'])reads.push({cycles,kind,durationUs:gap*0.8,windows:[{name:kind,startUs:0,stopUs:gap*0.8}]});
    else reads.push({cycles,kind:'cycle',durationUs:pulseSpan+minusSpan+1.8*gap,
     windows:[{name:'+',startUs:0,stopUs:pulseSpan},{name:'-',startUs:pulseSpan+gap,stopUs:pulseSpan+minusSpan+gap}]});
   }
   previous=cycles;
  });
  if(hold!=='zero'){const last=blocks.at(-1).segments;last.push(edge(hold,'zero',p.readWidthUs),seg('zero','zero',rise(p.readWidthUs)));}
  const stages=raw?.extraStages??[];
  if(!Array.isArray(stages)||stages.length>64)invalidField('endurance.extraStages','最多可添加 64 个自定义阶段');
  const stageLevels=[];
  for(const [stageIndex,stage] of stages.entries()){
   const path='endurance.extraStages.'+stageIndex;
   const loops=atField(path+'.loops',()=>positiveInt(stage.loops,1e9,'Phase repeats'));
   const total=atField(path+'.widthUs',()=>numeric(stage.widthUs,'Phase duration'));
   const key=companion?'companionV':'voltageV',voltage=atField(path+'.'+key,()=>numeric(stage[key]??'0','Phase voltage'));
   const edgeUs=Math.ceil(Math.max(0.1,rise(Math.min(p.widthUs,p.widthMinusUs)))*100)/100;
   const flatUs=Number((total-2*edgeUs).toFixed(9));
   if(Math.abs(voltage)>40)invalidField(path+'.'+key,'自定义阶段电压须在 ±40 V 以内');
   if(total>1e6||flatUs<0.02||Math.abs(total*100-Math.round(total*100))>1e-6)
    invalidField(path+'.widthUs','阶段时长须容纳两个边沿和至少 0.02 µs 的平顶，并以 0.01 µs 递增');
   levels.stage=voltage;
   stageLevels.push(Math.abs(voltage));
   blocks.push({loops:String(loops),stageIndex,segments:[
    {...seg('zero','stage',edgeUs),checkedEdge:'manual'},
    seg('stage','stage',flatUs),
    {...seg('stage','zero',edgeUs),checkedEdge:'manual'}
   ]});
  }
  const segmentCount=blocks.reduce((n,b)=>n+b.segments.length,0);
  if(blocks.length>512||segmentCount>2048)throw Object.assign(Error('读取点太多（'+blocks.length+' 个序列、'+segmentCount+' 段，上限 512 个序列、2048 段）；请减少读取次数'),
   {field:p.legacyPerDecade?'endurance.perDecade':'endurance.readCount'});
  const measuredUs=reads.reduce((n,r)=>n+r.durationUs,0);
  const n=Math.max(1,Math.ceil(200e6*measuredUs*1e-6/50000-1e-9));
  const peak=Math.max(...Object.values(levels).map(Math.abs),...stageLevels);
  return Object.freeze({params:p,checkpoints,arb:{blocks},reads,rateHz:String(Math.max(1000,Math.floor(200e6/n))),rangeV:peak>10?'40':'10'});
 }
 function enduranceTiming(raw){
  const endurance={...ENDURANCE_DEFAULTS,...raw},program=enduranceProgram(endurance);
  return {...clone(TIMED_DEFAULTS.pulse),testMode:'sequence',mode:'waveform',rangeV:program.rangeV,currentRangeA:'0.01',
   rateHz:program.rateHz,arb:program.arb,endurance};
 }
 function enduranceMatches(timing){
  if(!timing?.endurance||timing.arbPartner)return false;
  try{const want=enduranceProgram(timing.endurance).arb.blocks,have=timing.arb?.blocks;
   return Array.isArray(have)&&have.length===want.length&&want.every((w,i)=>String(have[i].loops)===w.loops&&have[i].segments.length===w.segments.length&&
    w.segments.every((ws,j)=>['startV','stopV','durationUs','measureStartUs','measureStopUs'].every(k=>Number(have[i].segments[j][k])===Number(ws[k]))&&have[i].segments[j].measure===ws.measure));}
  catch{return false;}
 }
 // R-20261211-016: ferroelectric P-E loop on Segment ARB, as usually measured on 2D ferroelectric capacitors
 // (In2Se3, CuInP2S6…): triangular voltage at a set frequency (one bipolar cycle 0 → +V → 0 → −V → 0 lasts 1/f),
 // a negative pre-pulse so the first + branch starts from −Pr, and the current integrated into charge.
 //  triangle — one sampled bipolar cycle; P = Q/A centred on zero (includes dielectric and leakage charge).
 //  dhm      — dynamic hysteresis with PUND correction: four triangles P, U (+) and N, D (−) after the pre-pulse;
 //             the switching current I_P − I_U and I_N − I_D gives the remanent loop without leakage.
 // Optional wake-up cycles run unsampled first.
 //  pulse-read — R-20261211-020: pulsed write–read loop (as in Nat. Commun. 2024, 10.1038/s41467-024-55701-0, Fig. 2):
//             write pulses step 0 → +Vmax → −Vmax → 0, each followed by a read pulse at V_read; the read
//             conductance against V_write gives the loop. One spot-mean record per read.
 const PE_DEFAULTS=Object.freeze({method:'dhm',vMax:'5',freqHz:'1000',delayUs:'1000',wakeCycles:'0',areaUm2:'1257',thicknessNm:'50',
  stepV:'0.2',writeUs:'5000',vRead:'-2',readUs:'5000',gapUs:'5000',direction:'positive'});
 // Values a pulsed write–read loop starts from (the paper's ±12 V, 0.2 V, τ = 5 ms, V_read = −2 V).
 const PE_PULSE_READ=Object.freeze({method:'pulse-read',vMax:'2',stepV:'0.2',writeUs:'5000',vRead:'-2',readUs:'5000',gapUs:'5000',direction:'positive'});
 function peParams(raw){
  const p={...PE_DEFAULTS,...raw},out={};
  if(!['dhm','triangle','pulse-read'].includes(p.method))throw Object.assign(Error('P-E 测量方式无效'),{field:'peLoop.method'});
  out.method=p.method;
  const num=(key,label,check)=>{const text=String(p[key]??'').trim(),n=Number(text);
   if(!text||!Number.isFinite(n)||!check(n))throw Object.assign(Error(label),{field:'peLoop.'+key});return n;};
  out.vMax=num('vMax','最大电压须在 0–40 V 之间',n=>n>0&&n<=40);
  out.freqHz=num('freqHz','频率须在 1 Hz–100 kHz 之间',n=>n>=1&&n<=1e5);
  out.delayUs=num('delayUs','三角波间隔须大于 0 µs',n=>n>0);
  out.wakeCycles=num('wakeCycles','唤醒循环须为 0–1e6 的整数',n=>Number.isInteger(n)&&n>=0&&n<=1e6);
  out.areaUm2=num('areaUm2','电极面积须大于 0 µm²',n=>n>0);
  out.thicknessNm=num('thicknessNm','铁电层厚度须大于 0 nm',n=>n>0);
  if(out.method==='pulse-read'){
   out.stepV=num('stepV','写入步长须大于 0 V 且不超过最大电压',n=>n>0&&n<=out.vMax);
   out.writeUs=num('writeUs','写入脉宽须在 0.1 µs–1 s 之间',n=>n>=0.1&&n<=1e6);
   out.readUs=num('readUs','读取脉宽须在 0.1 µs–1 s 之间',n=>n>=0.1&&n<=1e6);
   out.gapUs=num('gapUs','脉冲间隔须在 0.1 µs–1 s 之间',n=>n>=0.1&&n<=1e6);
   out.vRead=num('vRead','读取电压须在 ±10 V 内且不为 0',n=>n!==0&&Math.abs(n)<=10);
   out.direction=p.direction==='negative'?'negative':'positive';
   const steps=Math.round(out.vMax/out.stepV);
   if(Math.abs(steps*out.stepV-out.vMax)>1e-9*Math.max(1,out.vMax))
    throw Object.assign(Error('最大电压须是写入步长的整数倍'),{field:'peLoop.stepV'});
   // 8 segments per write and read, plus the first wait, within the 2048 segments of a channel.
   if(1+8*4*steps>2048)throw Object.assign(Error('写入点太多（'+4*steps+' 个）：一条回线最多 255 个写入，请加大步长或减小最大电压'),{field:'peLoop.stepV'});
   out.steps=steps;
  }
  return Object.freeze(out);
 }
 // Write voltages of a pulsed write–read loop: 0 → ±Vmax → ∓Vmax → 0 in steps (the first step is not 0).
 function peWriteLevels(raw){
  const p=peParams({...raw,method:'pulse-read'}),sign=p.direction==='negative'?-1:1,n=p.steps,v=k=>Number((sign*k*p.stepV).toPrecision(12))||0;
  const out=[];
  for(let k=1;k<=n;k++)out.push(v(k));
  for(let k=n-1;k>=-n;k--)out.push(v(k));
  for(let k=-n+1;k<=0;k++)out.push(v(k));
  return out;
 }
 // Sampled windows are µs from the first sample. The rise of each unipolar triangle is 1/(4f).
 function peProgram(raw){
  const p=peParams(raw),text=n=>String(Number(Number(n).toPrecision(12))||0);
  if(p.method==='pulse-read'){
   const rise=raw.totalPulseWidths?Number(raw.edgeTimeUs):Number(autoEdgeUs(Math.min(p.writeUs,p.readUs)));
   const writeFlat=pulseFlatUs(p.writeUs,rise,raw),readFlat=pulseFlatUs(p.readUs,rise,raw);
   const seg=(a,b,us,measure=false,from=0)=>({startV:text(a),stopV:text(b),durationUs:text(us),measure,
    measureStartUs:text(measure?from:0),measureStopUs:text(measure?us:0)});
   const edge=(a,b,width)=>({...seg(a,b,raw.totalPulseWidths||!raw.edgePercent?rise:pulseEdgeUs(width,raw.edgePercent)),...measuredPulseEdge(width,raw)});
   const writes=peWriteLevels(p),segments=[seg(0,0,p.gapUs)];
   // The read is averaged over its last 80 %, after the edge has settled.
   for(const w of writes)segments.push(edge(0,w,p.writeUs),seg(w,w,writeFlat),edge(w,0,p.writeUs),seg(0,0,p.gapUs),
    edge(0,p.vRead,p.readUs),seg(p.vRead,p.vRead,readFlat,true,pulseWindowUs(readFlat*0.2,raw)),edge(p.vRead,0,p.readUs),seg(0,0,p.gapUs));
   const measuredUs=writes.length*readFlat*0.8,n=Math.max(1,Math.ceil(200e6*measuredUs*1e-6/50000-1e-9));
   return Object.freeze({params:p,arb:{blocks:[{loops:'1',segments}]},windows:writes.map((writeV,i)=>({name:'W'+(i+1),writeV})),
    riseUs:raw.totalPulseWidths||!raw.edgePercent?rise:pulseEdgeUs(Math.min(p.writeUs,p.readUs),raw.edgePercent),
    rateHz:String(Math.max(1000,Math.floor(200e6/n))),rangeV:p.vMax>10?'40':'10'});
  }
  const q=Number((1e6/(4*p.freqHz)).toFixed(2)),half=2*q,d=p.delayUs;
  const seg=(a,b,us,measure)=>({startV:text(a),stopV:text(b),durationUs:text(us),measure,measureStartUs:'0',measureStopUs:text(measure?us:0)});
  const tri=(v,measure)=>[seg(0,v,q,measure),seg(v,0,q,measure)];
  const blocks=[];
  if(p.wakeCycles>0)blocks.push({loops:String(p.wakeCycles),segments:[...tri(p.vMax,false),...tri(-p.vMax,false)]});
  const main=[...tri(-p.vMax,false)];let windows,measuredUs;
  if(p.method==='triangle'){
   main.push(seg(0,0,d,false),...tri(p.vMax,true),...tri(-p.vMax,true),seg(0,0,d,false));
   windows=[{name:'+',startUs:0,stopUs:half,levelV:p.vMax},{name:'-',startUs:half,stopUs:2*half,levelV:-p.vMax}];measuredUs=2*half;
  }else{
   const levels=[p.vMax,p.vMax,-p.vMax,-p.vMax];
   for(const v of levels)main.push(seg(0,0,d,true),...tri(v,true));
   main.push(seg(0,0,d,false));
   windows=['P','U','N','D'].map((name,i)=>({name,startUs:d+i*(d+half),stopUs:d+i*(d+half)+half,levelV:levels[i]}));measuredUs=4*(d+half);
  }
  blocks.push({loops:'1',segments:main});
  const n=Math.max(1,Math.ceil(200e6*measuredUs*1e-6/50000-1e-9));
  return Object.freeze({params:p,arb:{blocks},windows,riseUs:q,rateHz:String(Math.max(1000,Math.floor(200e6/n))),rangeV:p.vMax>10?'40':'10'});
 }
 function peTiming(raw){
  const peLoop={...PE_DEFAULTS,...raw},program=peProgram(peLoop);
  // Small 2D capacitors move pC to nC: the 10 µA range needs the RPM (the PMU alone starts at 10 mA on 10 V).
  return {...clone(TIMED_DEFAULTS.pulse),testMode:'sequence',mode:program.params.method==='pulse-read'?'spot':'waveform',rangeV:program.rangeV,currentRangeA:program.rangeV==='40'?'0.0001':'0.00001',
   rateHz:program.rateHz,arb:program.arb,peLoop};
 }
 function peMatches(timing){
  if(!timing?.peLoop||timing.arbPartner)return false;
  try{const want=peProgram(timing.peLoop).arb.blocks,have=timing.arb?.blocks;
   return Array.isArray(have)&&have.length===want.length&&want.every((w,i)=>String(have[i].loops)===w.loops&&have[i].segments.length===w.segments.length&&
    w.segments.every((ws,j)=>['startV','stopV','durationUs','measureStartUs','measureStopUs'].every(k=>Number(have[i].segments[j][k])===Number(ws[k]))&&have[i].segments[j].measure===ws.measure));}
  catch{return false;}
 }
 // Built-in tests that are Segment ARB waveforms with their own parameter row (R-20261211-010, -015).
 function newPulsedPreset(key,raw={}){
  const params={...(key==='pund'?PUND_DEFAULTS:ENDURANCE_DEFAULTS),...raw};
  const settings={...TIMED_DEFAULTS.pulse,rangeV:'10'};
  const automatic=pmuPresetEdges(key,params,settings,undefined,pulseCapabilities().DEFAULT_PMU_EDGE_PERCENT);
  return key==='pund'?pundTiming(automatic):enduranceTiming(automatic);
 }
 const WAVEFORM_PRESETS=Object.freeze({'pmu-smu-corun':{timing:()=>corunTiming()},'pmu-smu-interleave':{timing:()=>({...hybridTiming(),interleave:INTERLEAVE_DEFAULTS})},'pmu-smu-hybrid':{timing:()=>hybridTiming()},pund:{timing:()=>newPulsedPreset('pund')},endurance:{timing:()=>newPulsedPreset('endurance',{readType:'resistance'})},'pe-loop':{timing:()=>peTiming()},
  // R-20261211-017: one program (+) and one erase (−) pulse, each followed by a resistance read.
  'prog-erase':{timing:()=>newPulsedPreset('endurance',{purpose:'prog-erase',readType:'resistance',cycles:'1',readSpacing:'linear',readCount:'1',vPlus:'2',vMinus:'-2',widthUs:'1000'})}});
 // R-20261212-006: every page names the test it was made as (its template). The execution base stays in
 // page.kind (dc, pulse, time, retention, cv); the template is what the user calls the test.
 const WAVEFORM_TEMPLATES=Object.freeze(['pund','pe-loop','endurance','prog-erase','arb','pmu-smu-hybrid','pmu-smu-interleave','pmu-smu-corun',TIMELINE_PAIR]);
 function templateOf(page){
  if(!page)return '';
  if(page.template===TIMELINE_PAIR)return TIMELINE_PAIR;
  if(page.template&&KINDS.some(kind=>kind.id===page.template))return page.template;
  if(page.kind==='pulse'){
   const timing=page.timing;
   if(timing?.peLoop)return 'pe-loop';
   if(timing?.pund)return 'pund';
   if(timing?.endurance)return timing.endurance.purpose==='prog-erase'?'prog-erase':'endurance';
   if(timing?.testMode==='sequence'&&!page.dcAlternate&&!page.ivAlternate)return 'arb';
   return 'pulse';
  }
  return KINDS.some(kind=>kind.id===page.kind)?page.kind:'';
 }
 // The id a caller can use: the PMU-only form has none of its own.
 const catalogTemplateOf=page=>{const id=templateOf(page);return id===TIMELINE_PAIR?MIXED_TIMELINE:id;};
 const displayTemplateOf=page=>{const id=templateOf(page);return isMixedTimelineTemplate(id)?MIXED_TIMELINE:id;};
 const templateLabel=page=>page?.timeline?MIXED_TIMELINE_KIND.label:KINDS.find(kind=>kind.id===templateOf(page))?.label||'';
 // Derived templates (PUND, P-E, endurance, retention...) display their parent execution family as 类型.
 function parentOf(page){
  const id=displayTemplateOf(page);
  return TEST_CATEGORIES.find(category=>category.kinds.includes(id))?.parent||id;
 }
 const parentLabel=page=>KINDS.find(kind=>kind.id===parentOf(page))?.label||'';
 function pundTiming(raw){
  const pund={...PUND_DEFAULTS,...raw};
  return {...clone(TIMED_DEFAULTS.pulse),testMode:'sequence',mode:'waveform',rangeV:Math.abs(Number(pund.vp))>10?'40':'10',
   rateHz:pundRateHz(pund),arb:pundArb(pund),pund};
 }
 function defaultPmuTimeSettings(){
  // R-20261209-019: time tests default to Waveform; only Pulse I–V defaults to Spot mean.
  return {...clone(TIMED_DEFAULTS.pulse),testMode:'bias-steps',mode:'waveform',rangeV:'auto',biasSteps:defaultBiasSteps()};
 }
 // KXCI Rev. F, SMU IT (0.1 / 1 / 10 power-line cycles).
 const SMU_INTEGRATION_PLC=Object.freeze({instrument:0,short:0.1,medium:1,long:10});
 function timeGroundNodes(page){
  return ['GND',...page.terminals.filter(term=>term.logical!=='B'&&term.resource==='GNDU').map(term=>term.logical)];
 }
 function timeReference(page,timing=page.timing){
  const nodes=timeGroundNodes(page);
  return timing.reference||nodes[1]||'GND';
 }
 const PLOT_KINDS=Object.freeze(['iv','transfer','it','vt','rt','raw','target','target-h']);
 // R-20261202-008: a plot window may name its own columns: xy|x|y,y.
 // R-20261210-023: a voltage read back on a voltage source is "Vd real"; the bare symbol is the level that was set.
 const CORUN_PLOT_KINDS=Object.freeze(['xy|corunHostBeginS|drainCurrentA,drainVoltageV','xy|corunPmuTimeS|gateCurrentA,bodyCurrentA','xy|corunPmuTimeS|gateVoltageV,bodyVoltageV']);
 const XY_SIGNALS=Object.freeze({timeS:['Time','s'],corunPmuTimeS:['PMU Card Time','s'],corunHostBeginS:['SMU Call Start','s'],corunHostEndS:['SMU Call End','s'],drainVoltageV:['Vd real','V'],gateVoltageV:['Vg real','V'],sourceVoltageV:['Vs real','V'],bodyVoltageV:['Vb real','V'],
  drainCurrentA:['Id','A'],gateCurrentA:['Ig','A'],sourceCurrentA:['Is','A'],bodyCurrentA:['Ib','A'],
  pulseVoltageV:['Vpulse','V'],pulseCurrentA:['Ipulse','A'],retentionResistanceOhm:['R','Ω'],
  retentionMeanA:['I mean','A'],retentionMeanV:['V mean','V'],retentionMeanResistanceOhm:['R mean','Ω'],
  plannedXVoltageV:['V','V'],plannedDrainVoltageV:['Vd','V'],plannedXCurrentA:['I','A'],peFieldKVcm:['E','kV/cm'],pePolarizationUCcm2:['P','µC/cm²'],peWriteV:['V write','V'],peReadConductanceS:['G read','S']});
 // R-20261209-004: Outputs such as "Id, Ig" plotted against the programmed Xsweep level.
 const OUTPUT_COLUMNS=Object.freeze({d:'drain',g:'gate',s:'source',b:'body'});
 function outputColumn(signal){
  const m=/^([IV])([dgsb])$/i.exec(String(signal||'').trim());
  return m?OUTPUT_COLUMNS[m[2].toLowerCase()]+(m[1].toUpperCase()==='I'?'CurrentA':'VoltageV'):null;
 }
 function dcOutputsKind(page,dc=page?.dc){
  if(page?.kind!=='dc'||!dc)return null;
  const x=Object.entries(dc.terminals||{}).find(([key,row])=>row.role==='X'&&dcTerminals(page,dc).some(term=>term.logical===key));
  if(!x)return null;
  const xKey=x[1].mode==='current'?'plannedXCurrentA':'plannedXVoltageV';
  const ys=[...new Set(String(dc.outputs||'').trim().split(/[\s,]+/).map(outputColumn).filter(Boolean))].slice(0,8);
  return ys.length?'xy|'+xKey+'|'+ys.join(','):null;
 }
 // R-20261209-022: the programmed Xsweep span, known before any reading arrives.
 function dcXRange(page){
  try{
   const dc=page?.dc;if(page?.kind!=='dc'||!dc)return null;
   const x=Object.entries(dc.terminals||{}).find(([key,row])=>row.role==='X'&&dcTerminals(page,dc).some(term=>term.logical===key));
   if(!x)return null;
   const variables=Object.fromEntries((page.variables||[]).map(row=>[row.name,Number(row.value)]));
   const value=raw=>dcExpression(raw,variables,dc.polarity);
   const values=x[1].segments.flatMap(seg=>seg.method==='list'?String(seg.list).split(/[,\n]/).map(value):
    seg.method==='constant'?[value(seg.value)]:[value(seg.start),value(seg.stop)]).filter(Number.isFinite);
   return values.length?[Math.min(...values),Math.max(...values)]:null;
  }catch{return null;}
 }
 const isXySignal=key=>Object.prototype.hasOwnProperty.call(XY_SIGNALS,key);
 function parseXyKind(kind){
  const [tag,x,ys,...rest]=String(kind).split('|');
  if(tag!=='xy'||rest.length||!isXySignal(x))return null;
  const y=String(ys||'').split(',');
  return y.length<=8&&new Set(y).size===y.length&&y.every(key=>isXySignal(key)&&key!==x)?{x,y}:null;
 }
 const isPlotKind=kind=>PLOT_KINDS.includes(kind)||parseXyKind(kind)!==null;
 const MAX_PLOT_SOURCE=20000;
 const timeBiasKey=mode=>mode==='current'?'currentBias':'bias';
 const timeBias=(settings,segment,terminal)=>segment[timeBiasKey(settings.sourceModes?.[terminal])]?.[terminal];
 function resolveTimeBias(settings,terminals=TIME_TERMINALS){
  const links=settings.biasRelations||{},compiled=[];
  for(const [target,link] of Object.entries(links)){
   const path='biasRelations.'+target;
   if(!terminals.includes(target))continue;
   if(!TIME_TERMINALS.includes(target)||!terminals.includes(link?.source)||link.source===target||links[link.source])
    invalidField(path+'.source','Select an independent SMU terminal as the relation source');
   const evaluate=atField(path+'.formula',()=>generatorEvaluator(link.formula,{},'NMOS',false));
   compiled.push({target,source:link.source,path,evaluate});
  }
  if(!compiled.length)return settings;
  return {...settings,biasRelations:{},segments:settings.segments.map(segment=>{
   const next={...segment,bias:{...segment.bias},currentBias:{...segment.currentBias}};
   for(const {target,source,path,evaluate} of compiled){
    const bank=timeBiasKey(settings.sourceModes[target]);
    next[bank][target]=atField(path+'.formula',()=>{
     const value=evaluate(numeric(timeBias(settings,segment,source),source+' bias'));
     if(Math.abs(value)>(bank==='currentBias'?1.05:210))invalidField(path+'.formula','Bias exceeds the SMU planning envelope');
     return String(Number(value.toPrecision(12)));
    });
   }
   return next;
  })};
 }
 // P1-04: independent measurement events on one instrument clock. The 4200A
 // samples every requested signal at the greatest common interval from the
 // earliest start; each event keeps its own start / interval / readings and
 // takes exactly its own instants from that hardware-timed grid.
 function timeEventSchedule(events){
  const us=(value,field,label)=>{const x=atField(field,()=>numeric(value,label));const n=Math.round(x*1e6);
   if(Math.abs(x*1e6-n)>1e-3)invalidField(field,'Use whole microseconds');return n;};
  const rows=events.map((e,i)=>({start:us(e.startS,'events.'+i+'.startS','Native WT'),interval:us(e.intervalS,'events.'+i+'.intervalS','Native IN'),
   points:atField('events.'+i+'.points',()=>positiveInt(e.points,4096,'Native NR'))}));
  const shared=rows.every(r=>r.start===rows[0].start&&r.interval===rows[0].interval&&r.points===rows[0].points);
  const window=events.map(e=>Number(e.averageS));
  if(window.some(w=>w!==window[0]))invalidField('events.1.averageS','Events share one instrument averaging window');
  if(shared)return {startS:rows[0].start/1e6,intervalS:rows[0].interval/1e6,count:rows[0].points,independent:false,
   events:rows.map(()=>({offset:0,stride:1,points:rows[0].points}))};
  if(rows.some(r=>r.interval<=0&&r.points>1))invalidField('events.0.intervalS','Independent events need a positive interval');
  const gcd=(a,b)=>b?gcd(b,a%b):a;
  const start=Math.min(...rows.map(r=>r.start));
  let base=0;for(const r of rows){base=gcd(base,r.start-start);if(r.points>1)base=gcd(base,r.interval);}
  if(!base)base=rows.find(r=>r.points>1)?.interval||1000;
  const count=Math.max(...rows.map(r=>(r.start-start)/base+(r.points>1?(r.points-1)*r.interval/base:0)+1));
  if(count>4096)invalidField('events.0.intervalS','Combined event grid exceeds 4096 instrument readings; align the intervals');
  if(base/1e6<Number(events[0].averageS))invalidField('events.0.averageS','The common event interval must not be shorter than the averaging window');
  return {startS:start/1e6,intervalS:base/1e6,count,independent:true,
   events:rows.map(r=>({offset:(r.start-start)/base,stride:r.points>1?r.interval/base:1,points:r.points}))};
 }
 // R-20261207-009: SMU time bias by segment duration (DKTSsmu/Smutimed).
 // Edges run on the instrument timer and have priority; readings sit at the
 // end of each segment on a fixed current range.
 const SMU_TIMED_MODE='smu-timed';
 // R-20261222-003: with listTable the terminals are simply the ones that have an SMU; nothing is chosen twice.
 const LIST_ORDER=Object.freeze(['G','B','D','S']);
 function smuListMembers(page){
  const resource=key=>page?.terminals?.find(row=>row.logical===key)?.resource||'';
  return LIST_ORDER.filter(key=>/^SMU[1-8]$/.test(resource(key)));
 }
 // R-20261223-001: what a step reads is a signal list, written like Outputs: "Ig, Id". Empty reads nothing.
 const readTokens=text=>[...new Set(String(text??'').split(/[\s,，;；]+/).filter(Boolean))];
 const readName=token=>/^[iv][gbds]$/i.test(token)?token[0].toUpperCase()+token[1].toLowerCase():null;
 const readChoices=keys=>keys.flatMap(key=>['I'+key.toLowerCase(),'V'+key.toLowerCase()]);
 function readSignals(text,keys=LIST_ORDER){
  const wanted=readTokens(text).map(readName);
  return readChoices(keys).filter(name=>wanted.includes(name));
 }
 const readsTerminal=(text,key)=>readSignals(text,[key]).length>0;
 const readUnknown=(text,keys)=>readTokens(text).find(token=>!readChoices(keys).includes(readName(token)));
 const readText=list=>list.join(', ');
 // The timing a run uses: terminals without an SMU keep their stored text but take no part.
 function smuListTiming(page){
  const t=page?.timing;
  if(page?.template!=='smu-list-pulse'||t?.listTable!==true)return t;
  const members=smuListMembers(page);
  if(!members.length)return t;
  const master=members.includes(t.listMaster)?t.listMaster:members[0],keep=bank=>Object.fromEntries(TIME_TERMINALS.map(key=>[key,members.includes(key)?bank?.[key]??'0':'0']));
  const segments=(t.segments||[]).map(row=>({...row,bias:keep(row.bias),currentBias:keep(row.currentBias)}));
  const wanted=smuListSignals(t,members);
  const events=(wanted.length?wanted:readChoices(members).slice(0,1)).map(name=>smuListEvent(t,name));
  const biasRelations=Object.fromEntries(Object.entries(t.biasRelations||{}).filter(([key,link])=>members.includes(key)&&key!==master&&link?.source===master));
  return {...t,listMaster:master,listFollowers:members.filter(key=>key!==master),segments,events,biasRelations};
 }
 // A step without ticks from an older page reads every selected signal, as it always did.
 const smuListEvent=(t,name)=>({...(t.events?.[0]||{}),terminal:name[1].toUpperCase(),quantity:name[0]==='V'?'Voltage':'Current'});
 const smuListEvents=t=>readText((t.events||[]).map(event=>(event.quantity==='Voltage'?'V':'I')+event.terminal.toLowerCase()));
 const smuListRead=(t,segment)=>segment?.read===undefined?smuListEvents(t):segment.read;
 const smuListSignals=(t,members)=>readChoices(members).filter(name=>(t.segments||[]).some(row=>readSignals(smuListRead(t,row),members).includes(name)));
 const segmentSilent=segment=>segment?.read!==undefined&&!readSignals(segment.read).length;
 function smuListPulseSelection(timing,page){
  if(page&&timing?.listTable===true)timing=smuListTiming({...page,timing});
  const table=timing?.listTable===true;
  const master=timing?.listMaster,followers=timing?.listFollowers,engine=timing?.listEngine;
  if(!['native-list','timed'].includes(engine))invalidField('listEngine','请选择原生列表或仪器定时时序');
  const delayMs=engine==='native-list'?atField('listDelayMs',()=>numeric(timing.listDelayMs,'列表稳定等待')):null;
  if(engine==='native-list'&&(!Number.isInteger(delayMs)||delayMs<0||delayMs>6553))
   invalidField('listDelayMs','原生列表稳定等待须为 0–6553 的整毫秒');
  if(timing?.mode!==SMU_TIMED_MODE)invalidField('mode','多 SMU 主从列表脉冲必须使用 SMU 定时模式');
  if(!TIME_TERMINALS.includes(master))invalidField('listMaster','请选择有效主通道');
  if(!Array.isArray(followers)||followers.length<(table?0:1)||followers.length>(table&&engine==='timed'?3:2)||
     followers.some(key=>!TIME_TERMINALS.includes(key)||key===master)||new Set(followers).size!==followers.length)
   invalidField('listFollowers',table?'「各端同一步切换」最多带 3 个 SMU 端子，请改回自动。':'请选择 1–2 个不同的从通道，不能与主通道重复');
  if(!Array.isArray(timing.segments)||timing.segments.length<1||timing.segments.length>64)
   invalidField('segments','时序表须有 1–64 步');
  for(const [target,link] of Object.entries(timing.biasRelations||{})){
   if(!followers.includes(target)||link?.source!==master)
    invalidField('biasRelations.'+target+'.source','从通道公式只能引用主通道');
   const unit=role=>timing.sourceModes?.[role]||'voltage';
   if(unit(target)!==unit(master))invalidField('biasRelations.'+target+'.source','公式不能混用电压和电流');
  }
  const terminals=[master,...followers];
  timing.segments.forEach((row,i)=>{
   const unknown=readUnknown(row?.read,LIST_ORDER);
   if(unknown)invalidField('segments.'+i+'.read','没有「'+unknown+'」这个信号，可选 '+readChoices(terminals).join('、')+'。');
  });
  if(page){
   const resources=terminals.map(role=>page.terminals.find(t=>t.logical===role)?.resource);
   if(resources.some(port=>!/^SMU[1-8]$/.test(port||''))||new Set(resources).size!==resources.length)
    invalidField('listFollowers','用到的每一端都要在上方分配一个不同的 SMU。');
  }
  return {master,followers:followers.slice(),terminals,engine,delayMs};
 }
 // Edge time per changed output, measured 2026-12-08 on 4200A 1498377: forcev 1.3 ms
 // (first edge with setup 3.6 ms, two outputs 6.6 ms); forcei into an open circuit 73 ms.
 const SMU_TIMED_EDGE_MS=3,SMU_TIMED_CURRENT_EDGE_MS=80,SMU_TIMED_MARGIN_MS=2,SMU_TIMED_MAX_ROWS=4096;
 // Automatic reading settings, slowest (least noise, fullest settling) first.
 // Shorter settling (delay factor 0.1) is the last resort for short segments.
 const SMU_TIMED_SETTINGS=Object.freeze([[1,1],[0.1,1],[0.01,1],[0.01,0.1]].map(([plc,delayFactor])=>Object.freeze({plc,delayFactor})));
 // Per-reading time (ms), measured 2026-12-08 on 4200A 1498377 (fixed range, open circuit):
 // steady 7.4 + 59.9 × PLC (0.01 PLC 8.0, 0.1 PLC 13.4, 1 PLC 67.3); the first reading of a run
 // is slower (0.01 PLC 10.9, 0.1 PLC 19.9). Estimate = the larger of steady + 20 % and first reading.
 // Delay factor 0.1 at 0.01 PLC: steady 3.8, first 6.4.
 // Low fixed current ranges settle longer before each reading. Extra time at delay factor 1 (ms),
 // measured 2026-12-08 (open circuit); it scales with the delay factor (1 nA: 66 ms at 1, 6.6 ms at 0.1).
 // pa: SMU with preamplifier (10 nA and above add nothing; 10 pA and 1 pA are not measured and
 // set high on purpose); plain: without preamplifier (10 µA and above add nothing).
 const SMU_TIMED_RANGE_MS=Object.freeze({pa:Object.freeze({'-9':66,'-10':385,'-11':1500,'-12':4000}),plain:Object.freeze({'-7':15,'-6':7})});
 function smuTimedRangeMs(range){
  if(!range)return 0;
  const exp=Math.round(Math.log10(range.rangeA)),pick=table=>table[exp]??0;
  return range.preamp===true?pick(SMU_TIMED_RANGE_MS.pa):range.preamp===false?pick(SMU_TIMED_RANGE_MS.plain):
   Math.max(pick(SMU_TIMED_RANGE_MS.pa),pick(SMU_TIMED_RANGE_MS.plain));
 }
 const smuTimedReadMs=(plc,delayFactor=1,range=null)=>Math.ceil((delayFactor<1?6.5:
  Math.max(1.2*(7.4+59.9*plc),plc<=0.1?10.9+100*(plc-0.01):0))+1.2*delayFactor*smuTimedRangeMs(range));
 // Current-source edge into an open circuit: 73 ms on 1 mA … 10 nA, up to 250 ms on 1 nA.
 const smuTimedCurrentEdgeMs=range=>!range||range.rangeA>=1e-8*0.999?SMU_TIMED_CURRENT_EDGE_MS:
  range.rangeA>=1e-9*0.999?300:1000;
 // Fixed range per SMU: the smallest decade that covers the compliance (voltage source) or the
 // largest current bias (current source); a SMU without preamplifier starts at 100 nA.
 function smuTimedRange(needA,preamp){
  if(!(needA>0))return null;
  const rangeA=Math.max(10**Math.ceil(Math.log10(needA)-1e-9),preamp===false?1e-7:1e-12);
  return {rangeA:Number(rangeA.toPrecision(3)),preamp:typeof preamp==='boolean'?preamp:null};
 }
 // Context for smuTimedPlan from a page: mapped SMUs and their fixed ranges. preampFor(resource)
 // returns true/false when the instrument is known; otherwise the slower case is assumed.
 function smuTimedContext(page,preampFor=()=>null){
  const terminals=smuTimedTerminals(page.timing,page),v=resolveTimeBias(smuListTiming(page),terminals),ranges={};
  for(const key of terminals){
   const term=page.terminals.find(row=>row.logical===key);
   const current=v.sourceModes?.[key]==='current',preamp=preampFor(term?.resource);
   const need=current?Math.max(0,...v.segments.map(segment=>Math.abs(Number(segment.currentBias?.[key])||0))):Number(term?.compliance);
   // A zero-current source is a valid bias, not missing compliance. Its fixed
   // range is the minimum supported by the identified SMU just as in the compiler.
   // With no identified preamp, use a provisional plain-SMU floor for editing;
   // the live compiler still requires the range to match actual inventory.
   const range=smuTimedRange(current&&need===0?(preamp===true?1e-12:1e-7):need,preamp);
   if(range)ranges[key]=range;
  }
  return {terminals,ranges};
 }
 function wholeMs(value,field,label){
  const ms=atField(field,()=>numeric(value,label))*1000,whole=Math.round(ms);
  if(!(whole>=1&&whole<=3600000)||Math.abs(ms-whole)>1e-6)invalidField(field,label+' must be whole milliseconds from 1 ms to 3600 s');
  return whole;
 }
 // A global B assignment isn't permission to drive B on unrelated old time pages.
 function smuTimedUsesBody(v){
  return Boolean(v.events.some(event=>event.terminal==='B')||v.biasRelations?.B||
   Object.values(v.biasRelations||{}).some(link=>link?.source==='B')||
   v.segments.some(segment=>Number(timeBias(v,segment,'B')??0)!==0));
 }
 function smuTimedTerminals(v,page){
  if(page?.template==='smu-list-pulse')return (v.listTable===true&&smuListMembers(page).length?smuListPulseSelection(v,page):smuListPulseSelection({...v,listTable:undefined,listFollowers:(v.listFollowers||[]).slice(0,2)})).terminals;
  if(page)return page.terminals.filter(term=>/^SMU[1-8]$/.test(term.resource)&&
   (term.logical!=='B'||smuTimedUsesBody(v))).map(term=>term.logical);
  const used=new Set(v.events.map(event=>event.terminal));
  for(const key of TIME_TERMINALS)if(v.segments.some(segment=>Number(timeBias(v,segment,key))!==0))used.add(key);
  if(smuTimedUsesBody(v))used.add('B');
  return [...used];
 }
 function smuTimedPlan(v,{terminals,ranges={},lenient=false}={}){
  v=resolveTimeBias(v,terminals);
  if(!Array.isArray(v.segments)||!v.segments.length||v.segments.length>64)invalidField('segments','Use 1–64 time segments');
  if(!Array.isArray(v.events)||!v.events.length||v.events.length>6)invalidField('events','Use 1–6 measured signals');
  const keys=terminals??smuTimedTerminals(v),signals=v.events.length;
  const durations=v.segments.map((segment,i)=>wholeMs(segment?.durationS,'segments.'+i+'.durationS','Segment duration'));
  const requestedStepMs=wholeMs(v.sampleStepS,'sampleStepS','Sampling interval');
  // Only outputs that change are reprogrammed; the first edge sets every output.
  const level=(i,key)=>Number(timeBias(v,v.segments[i],key));
  const edgeMs=key=>v.sourceModes?.[key]==='current'?smuTimedCurrentEdgeMs(ranges[key]):SMU_TIMED_EDGE_MS;
  const edges=durations.map((_,i)=>Math.max(SMU_TIMED_EDGE_MS,(i?keys.filter(key=>level(i,key)!==level(i-1,key)):keys).reduce((sum,key)=>sum+edgeMs(key),0)));
  // Each signal reads on the fixed range of its own SMU. Smutimed accepts
  // one whole-ms estimate per signal and schedules using readest * nsense;
  // use that same padded span throughout so its deadline check and the
  // planner agree, even when SMUs have different range-dependent delays.
  const span=({plc,delayFactor})=>Math.ceil(v.events.reduce((sum,event)=>sum+smuTimedReadMs(plc,delayFactor,ranges[event.terminal]),0)/signals)*signals;
  const silent=v.segments.map(segmentSilent);
  if(silent.every(Boolean))invalidField('segments','请至少在一步里选择要采集的信号。');
  const fits=setting=>durations.every((duration,i)=>silent[i]||edges[i]+span(setting)+SMU_TIMED_MARGIN_MS<=duration);
  const fixed=v.integrationPreset==='instrument'?null:SMU_INTEGRATION_PLC[v.integrationPreset];
  if(fixed===undefined)invalidField('integrationPreset','Select a supported SMU integration preset');
  const choices=fixed===null?SMU_TIMED_SETTINGS:[{plc:fixed,delayFactor:1}];
  const normal=choices.filter(item=>item.delayFactor===1);
  const setting=normal.find(item=>fits(item)&&span(item)<=requestedStepMs)??[...normal].reverse().find(fits)??choices.find(fits)??choices.at(-1);
  const {plc,delayFactor}=setting,readSpan=span(setting),readMs=Math.ceil(readSpan/signals);
  if(readMs>=1000)invalidField('sampleStepS','This current range reads too slowly for time bias; raise the compliance');
  const minimum=edges.map((edge,i)=>Math.ceil(edge+(silent[i]?0:readSpan)+SMU_TIMED_MARGIN_MS));
  if(!lenient)durations.forEach((duration,i)=>{if(duration<minimum[i])invalidField('segments.'+i+'.durationS','Segment duration must be at least '+minimum[i]+' ms');});
  // A shorter interval than one reading set means "as fast as possible".
  const stepMs=Math.max(requestedStepMs,Math.ceil(readSpan));
  let at=0,reads=0;
  const segments=durations.map((durationMs,i)=>{
   const edgeMs=edges[i],last=durationMs-SMU_TIMED_MARGIN_MS-readSpan;
   const readings=silent[i]?0:Math.max(0,Math.floor((last-edgeMs)/stepMs+1e-9)+1);
   const row={startMs:at,durationMs,edgeMs,firstReadMs:readings?Math.round((last-(readings-1)*stepMs)*1000)/1000:0,readings};
   at+=durationMs;reads+=readings;
   return row;
  });
  return {plc,delayFactor,readMs,marginMs:SMU_TIMED_MARGIN_MS,stepMs,requestedStepMs,minSegmentMs:Math.max(...minimum),terminals:keys,channels:keys.length,signals,
   ranges:Object.fromEntries(keys.filter(key=>ranges[key]).map(key=>[key,ranges[key]])),
   segments,cycleMs:at,readsPerCycle:reads};
 }

 // Saved native time profiles are not interchangeable with Smutimed. Keep
 // their original clock, events, integration and configured bias in storage.
 const isLegacyNativeTime=settings=>['native-fixed','native-list'].includes(settings?.mode);
 // Never complete an old schedule using a newer template's defaults. A
 // malformed archive is still exportable but has no editable numeric grid.
 function legacyTimeShape(t){
  const fields=(row,keys)=>row&&typeof row==='object'&&!Array.isArray(row)&&
   keys.every(key=>Object.hasOwn(row,key)&&['string','number'].includes(typeof row[key]));
  return isLegacyNativeTime(t)&&fields(t,['cycles','integrationPreset','integrationS','listDelayS'])&&
   (!Object.hasOwn(t,'reference')||typeof t.reference==='string')&&
   fields(t.sourceModes,TIME_TERMINALS)&&fields(t.voltageLimitsV,TIME_TERMINALS)&&
   Array.isArray(t.segments)&&t.segments.length>=1&&t.segments.length<=64&&
   (t.mode==='native-list'||t.segments.length===1)&&
   t.segments.every(row=>fields(row,['listPoints'])&&fields(row.bias,TIME_TERMINALS)&&fields(row.currentBias,TIME_TERMINALS))&&
   Array.isArray(t.events)&&t.events.length>=1&&t.events.length<=6&&
   t.events.every(row=>fields(row,['terminal','quantity','startS','intervalS','averageS','points']));
 }
 function legacyTimePlan(settings){
  if(!isLegacyNativeTime(settings))return null;
  if(!legacyTimeShape(settings))invalidField('mode','旧原生时序参数不完整；已保留原记录');
  // Recheck even off-screen drafts. Numeric underflow is not zero wait
  // and a sub-microsecond value must not silently round down to zero.
  const number=(text,path)=>{
   const value=atField(path,()=>numeric(text,path));
   if(value===0&&/[1-9]/.test(String(text).split(/e/i)[0]))invalidField(path,'数值过小，不能舍入为 0');
   return value;
  };
  for(const [i,row] of settings.segments.entries()){
   for(const key of TIME_TERMINALS){
    const bank=timeBiasKey(settings.sourceModes[key]);
    number(row[bank][key],'segments.'+i+'.'+bank+'.'+key);
   }
  }
  if(settings.mode==='native-list')number(settings.listDelayS,'listDelayS');
  else settings.events.forEach((row,i)=>{
   for(const key of ['startS','intervalS','averageS']){
    const path='events.'+i+'.'+key,value=number(row[key],path),us=value*1e6;
    if(value<0||!Number.isSafeInteger(Math.round(us)))
     invalidField(path,'旧时序时间须为非负且可表示的秒数');
    if(key!=='averageS'&&Math.abs(us-Math.round(us))>Number.EPSILON*Math.abs(us)*2)
     invalidField(path,'等待时间须为整微秒，不能自动舍入');
   }
  });
  // Some early saved pages predate Ref Node: as in their editor, an
  // omitted label means GNDU (or GND). Never rewrite the archived object.
  const s=timeSummary({reference:'',...settings}),fixed=s.nativeFixed;
  if(!fixed)return {mode:settings.mode,cycles:s.cycles,pointsPerCycle:s.samplePoints,points:s.points,
   settlingDelayS:s.settlingDelayS,groups:settings.segments.map(row=>Number(row.listPoints))};
  const schedule=timeEventSchedule(settings.events);
  const windowS=numeric(settings.events[0].averageS,'Legacy averaging window');
  if(windowS<0)invalidField('events.0.averageS','Invalid legacy averaging window');
  return {mode:settings.mode,cycles:s.cycles,pointsPerCycle:s.samplePoints,points:s.points,
   startS:schedule.startS,intervalS:schedule.intervalS,windowS,
   events:settings.events.map((row,i)=>({terminal:row.terminal,quantity:row.quantity,...schedule.events[i]}))};
 }
 function legacyPlanIssue(page){
  const policy=page?.dc?.strategy;
  if(page?.kind==='dc'&&policy?.limitPolicy==='legacy-review')
   return {field:'onLimit',message:'旧记录的「继续」无法确认是否可执行。请在策略中亲自重新选择超限处理。'};
  if(page?.kind!=='time'||!isLegacyNativeTime(page.timing))return null;
  const t=page.timing;
  try{
   // Never invent a timed conversion, override the stored output map, or
   // loosen today's bounded acquisition and routing checks.
   if(Object.keys(t.biasRelations||{}).length)invalidField('biasRelations','旧原生时序不支持偏置关系的自动套用');
   if(page.terminals.some(row=>row.logical==='B'&&row.resource!=='None'))
    invalidField('port.B','旧时间扫描未核验 B 端口，请确认并解除 B 的分配');
   if(page.previousPortMapping&&page.terminals.some(row=>row.resource!==page.previousPortMapping[row.logical]))
    invalidField('port.D','当前工程端口与旧测试的记录不同，不能用新映射直接执行');
   const p=legacyTimePlan(t);
   const mapped=key=>page.terminals.some(row=>row.logical===key&&/^SMU[1-9]$/.test(row.resource));
   if(!mapped('D'))invalidField('port.D','旧原生时序需要为 D 分配 SMU');
   if(!timeGroundNodes(page).includes(timeReference(page,t)))invalidField('reference','请使用 GND 或已接到 GNDU 的参考端子');
   for(const [i,event] of t.events.entries())if(!mapped(event.terminal))
    invalidField('events.'+i+'.terminal','测量端子未映射到 SMU，请核对保存的端口');
   for(const key of TIME_TERMINALS)if(!mapped(key)&&
    t.segments.some(segment=>Number(segment.bias[key])!==0||Number(segment.currentBias[key])!==0))
    invalidField('port.'+key,'接地或未映射端不得施加偏置');
   if(p.points>SMU_TIMED_MAX_ROWS)invalidField('cycles','兼容执行最多 '+SMU_TIMED_MAX_ROWS+' 点，已保留原方案但不能执行');
   return null;
  }catch(error){return {field:error.field||'mode',message:String(error.message||error)};}
 }
 const legacyTimeEditMessage='请在旧版原生时序页修改并应用；不自动切换为新版时钟。';
 // R-20261216-009: a human applies one complete, checked draft. Neither
 // partial keystrokes nor the general edit API can convert the time family.
 function applyLegacyTime(s,id,settings,ranges={}){
  s=validate(s);
  const page=s.pages.find(p=>p.id===id);
  if(!page||page.id!==s.activeId||page.kind!=='time'||!legacyTimeShape(page.timing)||!legacyTimeShape(settings))
   throw Error(legacyTimeEditMessage);
  const before=page.timing;
  const editable=['mode','reference','sourceModes','voltageLimitsV','listDelayS','cycles','integrationPreset','segments','events'];
  for(const key of new Set([...Object.keys(before),...Object.keys(settings)]))
   if(!editable.includes(key)&&JSON.stringify(settings[key])!==JSON.stringify(before[key]))
    invalidField(key,legacyTimeEditMessage);
  if(before.mode===settings.mode){
   const same=(a,b,key)=>{if(JSON.stringify(a)!==JSON.stringify(b))invalidField(key,legacyTimeEditMessage);};
   if(settings.mode==='native-fixed'){
    same(before.listDelayS,settings.listDelayS,'listDelayS');
    same(before.segments[0].listPoints,settings.segments[0].listPoints,'segments.0.listPoints');
   }
   for(const key of TIME_TERMINALS){
    const active=page.terminals.some(row=>row.logical===key&&/^SMU[1-9]$/.test(row.resource));
    if(!active)same(before.sourceModes[key],settings.sourceModes[key],'sourceModes.'+key);
    if(!active||settings.sourceModes[key]!=='current')
     same(before.voltageLimitsV[key],settings.voltageLimitsV[key],'voltageLimitsV.'+key);
    // Removing a row shifts indices. Its remaining siblings are literal
    // copies; never rebuild their alternate banks from template defaults.
    if(before.segments.length===settings.segments.length){
     for(const [i,row] of settings.segments.entries()){
      for(const bank of ['bias','currentBias'])if(!active||bank!==timeBiasKey(settings.sourceModes[key]))
       same(before.segments[i][bank][key],row[bank][key],'segments.'+i+'.'+bank+'.'+key);
      same(before.segments[i].durationS,row.durationS,'segments.'+i+'.durationS');
     }
    }
   }
  }
  page.timing=clone(settings);
  const issue=legacyPlanIssue(page);
  if(issue)invalidField(issue.field,issue.message);
  for(const [key,value] of Object.entries(ranges)){
   const terminal=page.terminals.find(row=>row.logical===key&&/^SMU[1-9]$/.test(row.resource));
   if(!terminal||settings.sourceModes[key]!=='voltage')invalidField('sourceModes.'+key,'请先核对最低电流档的端子');
   if(value==='auto')terminal.rangeMode='auto';
   else{
    if(!(numeric(value,'Minimum current range')>0))invalidField(key+'.minimumRangeA','最低电流档必须为正数');
    terminal.rangeMode='limited-auto';terminal.rangeValue=value;
   }
  }
  return validate(s);
 }

 function migrateTimeMode(v){
  if(!v||!['native-fixed','native-list'].includes(v.mode))return v;
  const out={...v,mode:SMU_TIMED_MODE,smuMode:'',integrationS:''};
  const toS=ms=>String(Math.max(1,Math.ceil(ms-1e-9))/1000);
  try{
   if(v.mode==='native-list'){
    const delay=Number(v.listDelayS)*1000;
    out.sampleStepS=toS(delay);
    out.segments=v.segments.map(segment=>({...segment,durationS:toS(Number(segment.listPoints)*delay)}));
   }else{
    const event=v.events[0],interval=Number(event.intervalS)*1000,count=Number(event.points);
    const total=Number(event.startS)*1000+count*interval;
    out.sampleStepS=toS(interval||total);
    out.segments=v.segments.map(segment=>({...segment,durationS:toS(total)}));
   }
  }catch{}
  return out;
 }
 function timeGrid(v,{allowLegacySampleGrid=false,terminals,ranges}={}){
  if(v.mode!==undefined&&!['linear-step','native-fixed','native-list',SMU_TIMED_MODE].includes(v.mode))invalidField('mode','Select a supported time sweep mode');
  if(v.mode===SMU_TIMED_MODE&&v.listEngine==='native-list'){
   const selection=smuListPulseSelection(v),count=v.segments.length;
   if(!Array.isArray(v.events)||v.events.length<1||v.events.length>6)invalidField('events','Use 1–6 measured signals');
   return {starts:v.segments.map((_,i)=>i),durationS:null,segmentCount:count,samplePoints:count,sampleStep:null,
    settlingDelayS:selection.delayMs/1000,nativeList:true,smuListPulse:true};
  }
  if(v.mode===SMU_TIMED_MODE){
   // Saved projects with too-short segments still open for repair.
   const plan=smuTimedPlan(v,{terminals,ranges,lenient:allowLegacySampleGrid});
   return {starts:plan.segments.map(row=>row.startMs/1000),durationS:plan.cycleMs/1000,segmentCount:plan.segments.length,
    samplePoints:plan.readsPerCycle,sampleStep:plan.stepMs/1000,smuTimed:plan};
  }
  if(v.mode==='native-list'){
   if(!Array.isArray(v.segments)||!v.segments.length||v.segments.length>64)throw Error('Use 1–64 bias segments');
   if(!Array.isArray(v.events)||v.events.length<1||v.events.length>6)throw Error('Use 1–6 measured signals');
   const delay=atField('listDelayS',()=>numeric(v.listDelayS,'Native list settling delay'));if(delay<0||delay>6.553)invalidField('listDelayS','DT must be between 0 and 6.553 s');
   let count=0;const starts=v.segments.map((s,i)=>{const start=count;count+=atField('segments.'+i+'.listPoints',()=>positiveInt(s.listPoints,4096,'Segment readings'));if(count>4096)invalidField('segments.'+i+'.listPoints','Native list supports up to 4096 readings per cycle');return start;});
   return {starts,durationS:null,segmentCount:v.segments.length,samplePoints:count,sampleStep:null,settlingDelayS:delay,nativeList:true};
  }
  if(v.mode==='native-fixed'){
   if(!Array.isArray(v.segments)||v.segments.length!==1)invalidField('mode','Native fixed bias requires one bias segment');
   if(!Array.isArray(v.events)||v.events.length<1||v.events.length>6)invalidField('mode','Native fixed bias requires 1–6 measurement signals');
   const schedule=timeEventSchedule(v.events);
   const count=schedule.count,start=schedule.startS,interval=schedule.intervalS;
   if(start<0||start>100)invalidField('events.0.startS','WT must be between 0 and 100 s');
   if(interval<0||interval>10)invalidField('events.0.intervalS','IN must be between 0 and 10 s');
   // This is a diagram scale only, not a claimed physical duration.
   return {starts:[0],durationS:Math.max(0.001,start+count*interval),segmentCount:1,samplePoints:count,sampleStep:interval,nativeFixed:true};
  }
  const switchStep=atField('switchStepS',()=>numeric(v.switchStepS,'Switching Step'));
  const sampleStep=atField('sampleStepS',()=>numeric(v.sampleStepS,'Sampling Step'));
  if(switchStep<=0)invalidField('switchStepS','Switching Step must be positive');
  if(sampleStep<=0)invalidField('sampleStepS','Sampling Step must be positive');
  if(!Array.isArray(v.segments)||!v.segments.length||v.segments.length>64)throw Error('Use 1–64 time segments');
  let durationS=0,segmentCount=0;
  const starts=v.segments.map((segment,index)=>{
   const field='segments.'+index+'.durationS';
   const start=durationS,duration=atField(field,()=>numeric(segment?.durationS,'Segment duration'));
   const ticks=duration/switchStep;
   if(duration<=0||Math.round(ticks)<1||!Number.isSafeInteger(Math.round(ticks))||Math.abs(ticks-Math.round(ticks))>1e-7)
    invalidField(field,'Segment duration must be a positive multiple of Switching Step');
   durationS+=duration;
   segmentCount+=Math.round(ticks);
   return start;
  });
  const sampleRatio=durationS/sampleStep;
  const wholeSamples=Math.round(sampleRatio);
  const samplePoints=Math.abs(sampleRatio-wholeSamples)<1e-7?wholeSamples:Math.floor(sampleRatio);
  if(!Number.isSafeInteger(segmentCount))
   invalidField('switchStepS','A cycle must have a finite number of switching steps');
  if(!Number.isSafeInteger(samplePoints)||(!allowLegacySampleGrid&&samplePoints>TIME_PLAN_MAX_POINTS))
   invalidField('sampleStepS','The planned sampling grid exceeds 65,536 points per cycle');
  if(!allowLegacySampleGrid&&samplePoints<1)
   invalidField('sampleStepS','The planned sampling grid needs at least one point per cycle');
  return {starts,durationS,segmentCount,samplePoints,sampleStep};
 }
 function timePreviewGrid(settings,axis,context){
  const grid=timeGrid(settings,context);
  if(grid.smuTimed){
   const {segments,stepMs}=grid.smuTimed;
   const readings=segments.flatMap((row,segment)=>Array.from({length:row.readings},(_,k)=>({at:(row.startMs+row.firstReadMs+k*stepMs)/1000,segment})));
   return {...grid,origin:0,pointsAxis:false,readings};
  }
  if(!grid.nativeFixed&&!grid.nativeList)return {...grid,origin:0,pointsAxis:false,readings:[]};
  const pointsAxis=axis!=='time',fixed=grid.nativeFixed;
  const wait=fixed?Number(settings.events[0].startS):grid.settlingDelayS;
  const interval=fixed?grid.sampleStep:grid.settlingDelayS;
  const readings=[];
  const starts=grid.starts.map((start,segment)=>{
   const end=grid.starts[segment+1]??grid.samplePoints;
   for(let index=start;index<end;index++)readings.push({at:pointsAxis?index+1:wait+index*interval,segment});
   return pointsAxis?start+1:start*interval;
  });
  return {...grid,starts,origin:pointsAxis?1:0,durationS:readings.at(-1).at,pointsAxis,readings};
 }
 function timeSummary(v,context){
  v=resolveTimeBias(v,context?.terminals);
  const grid=timeGrid(v,context),{durationS,sampleStep}=grid;
  if(!['','GND','S','D','G'].includes(v.reference))invalidField('reference','Select a ground reference');
  for(const key of TIME_TERMINALS){
   const mode=v.sourceModes[key];
   if(!['voltage','current'].includes(mode))invalidField('sourceModes.'+key,'Select voltage or current source mode');
   const current=mode==='current';
   if(current&&(grid.nativeFixed||grid.nativeList||grid.smuTimed)){const limit=atField('voltageLimitsV.'+key,()=>numeric(v.voltageLimitsV?.[key],key+' voltage compliance'));if(limit<=0||limit>210)invalidField('voltageLimitsV.'+key,'Current source requires a positive voltage compliance up to 210 V');}
   for(const [index,segment] of v.segments.entries()){
    const field='segments.'+index+'.'+timeBiasKey(mode)+'.'+key;
    const value=atField(field,()=>numeric(timeBias(v,segment,key),key+' bias'));
    if(Math.abs(value)>(current?1.05:210))invalidField(field,'Bias exceeds the SMU planning envelope');
   }
  }
  const cycles=atField('cycles',()=>positiveInt(v.cycles,10000,'Cycles'));
  if(!Object.hasOwn(SMU_INTEGRATION_PLC,v.integrationPreset))
   invalidField('integrationPreset','Select a supported SMU integration preset');
  if(grid.smuTimed){
   if(v.integrationS!=='')invalidField('integrationPreset','Select an instrument integration preset');
   const signals=new Set();
   for(const [i,e] of v.events.entries()){
    if(!TIME_TERMINALS.includes(e.terminal)||!['Current','Voltage'].includes(e.quantity))invalidField('events.'+i+'.terminal','Select a valid SMU measurement signal');
    const key=e.terminal+':'+e.quantity;
    if(signals.has(key))invalidField('events.'+i+'.quantity','Select each measurement signal only once');signals.add(key);
   }
   const points=grid.samplePoints*cycles;
   if(grid.smuTimed.cycleMs*cycles>86400000)invalidField('cycles','时间偏置单次最多 24 小时（包含全部循环）；请减少时长或循环次数。');
   if(points>SMU_TIMED_MAX_ROWS)invalidField('cycles','At most '+SMU_TIMED_MAX_ROWS+' readings per run');
   return {...grid,cycles,points,signalCount:signals.size};
  }
  if(grid.nativeFixed||grid.nativeList){
   if(v.integrationS!=='')invalidField('integrationPreset','Select an instrument integration preset');
   const event=v.events[0],signals=new Set();
   for(const [i,e] of v.events.entries()){
    if(!(grid.smuListPulse?smuListPulseSelection(v).terminals:['D','G','S']).includes(e.terminal)||!['Current','Voltage'].includes(e.quantity))invalidField('events.'+i+'.terminal','Select a valid SMU measurement signal');
    const key=e.terminal+':'+e.quantity;
    if(signals.has(key))invalidField('events.'+i+'.quantity','Select each measurement signal only once');signals.add(key);
    if(grid.nativeList&&!grid.smuListPulse)for(const field of ['startS','intervalS','points'])if(Number(e[field])!==Number(event[field]))invalidField('events.'+i+'.'+field,'Native list signals share start, wait and reading count');
   }
   if(grid.smuListPulse&&grid.samplePoints*cycles>4096)
    invalidField('cycles','原生列表一次最多 4096 个点，包含全部重复');
   if(!Number.isSafeInteger(grid.samplePoints*cycles))invalidField('cycles','Total readings exceed safe integer');
   return {...grid,cycles,points:grid.samplePoints*cycles,signalCount:signals.size};
  }
  const legacyIntegration=v.integrationS!==''?atField('integrationPreset',()=>numeric(v.integrationS,'Legacy integration time')):null;
  // Even at 60 Hz, a PLC preset has this minimum conversion time.
  // Instrument line frequency and settling time are verified separately.
  const integrationMinimumS=legacyIntegration??SMU_INTEGRATION_PLC[v.integrationPreset]/60;
  if((legacyIntegration!==null&&legacyIntegration<=0)||integrationMinimumS>sampleStep+1e-12)
   invalidField('integrationPreset','The SMU integration time must fit within a sampling step');
  if(!Array.isArray(v.events)||!v.events.length||v.events.length>16)throw Error('Use 1–16 measurement events');
  let points=0;
  for(const [index,event] of v.events.entries()){
   const field=key=>'events.'+index+'.'+key;
   if(!['D','G','S','B'].includes(event?.terminal)||!['Current','Voltage'].includes(event.quantity))
    invalidField(field('terminal'),'Select a valid measurement terminal and quantity');
   const start=atField(field('startS'),()=>numeric(event.startS,'Event start'));
   const interval=atField(field('intervalS'),()=>numeric(event.intervalS,'Event interval'));
   const average=atField(field('averageS'),()=>numeric(event.averageS,'Average time'));
   const count=atField(field('points'),()=>positiveInt(event.points,65536,'Event points'));
   if(start<0)invalidField(field('startS'),'Event start cannot be negative');
   if(interval<sampleStep)invalidField(field('intervalS'),'Event interval cannot be shorter than Sampling Step');
   if(average<=0||average>interval||integrationMinimumS>average+1e-12)
    invalidField(field('averageS'),'The averaging window must fit the measurement interval and integration time');
   if(start+(count-1)*interval+average>durationS+Math.max(1e-12,durationS*1e-9))
    invalidField(field('points'),'A measurement event exceeds the cycle duration');
   points+=count;
  }
  if(!Number.isFinite(durationS*cycles)||points*cycles>TIME_PLAN_MAX_POINTS)invalidField('cycles','Time plan exceeds the offline planning limit');
  return {...grid,cycles,points:points*cycles};
 }
 // R-20261209-013/015: which pulse columns are saved. Tokens: I<t>, V<t> and Index (pulse number);
 // without an I or V token both quantities are saved.
 // R-20261210-021/023: numbers are written like the user's reference file (C "%#.7g"): 7 significant
 // digits padded with zeros, fixed notation for 1e-4 ≤ |v| < 1e7 (-3.000000, -0.9500000, 0.05000000,
 // 0.000000), otherwise e notation with a two-digit exponent (1.923858e-13). Whole-number columns
 // (Index, Record, flags) stay plain integers.
 function formatSignificant(v){
  if(v===0)return '0.000000';
  const [mantissa,power]=v.toExponential(6).split('e'),e=Number(power);
  if(e<-4||e>=7)return mantissa+'e'+(e<0?'-':'+')+String(Math.abs(e)).padStart(2,'0');
  return v.toFixed(6-e);
 }
 function formatDataColumn(values){
  const list=Array.from(values||[]);
  const whole=list.every(v=>v==null||v===''||typeof v!=='number'||!Number.isFinite(v)||Number.isInteger(v));
  return list.map(v=>typeof v!=='number'?(v??''):!Number.isFinite(v)?'':whole?String(v):formatSignificant(v));
 }
 function pulseOutputQuantities(settings){
  const tokens=String(settings?.outputs||'').split(/[\s,，;；]+/).filter(Boolean);
  const picked=new Set(tokens.map(token=>/^index$/i.test(token)?'N':/^([IV])[dgsb]$/i.exec(token)?.[1]?.toUpperCase()).filter(Boolean));
  const measured=picked.has('V')||picked.has('I');
  return {V:!measured||picked.has('V'),I:!measured||picked.has('I'),N:picked.has('N')};
 }
 // R-20261209-031: on a time page, 时间偏置 · SMU and 线性步进 · 计划 are separate tests. Their segments,
 // read events, cycles and timing fields are swapped as a whole; the one not shown waits in modeSettings.
 // (分段脉冲 · PMU keeps its own settings in pmu.)
 const TIME_MODE_FIELDS=Object.freeze(['smuMode','reference','sourceModes','voltageLimitsV','switchStepS','sampleStepS','listDelayS',
  'cycles','integrationPreset','integrationS','segments','events']);
 function switchTimeMode(settings,mode){
  if(isLegacyNativeTime(settings)||isLegacyNativeTime({mode}))throw Error(legacyTimeEditMessage);
  const family=m=>m===SMU_TIMED_MODE?'smu':m===TIME_PMU_MODE?'pmu':'plan';
  const next={...settings,mode};
  const target=family(mode);
  if(target==='pmu'){next.pmu??=defaultPmuTimeSettings();return next;}
  const stash={...(settings.modeSettings||{})};
  const current=stash.current||(family(settings.mode)==='pmu'?'plan':family(settings.mode));
  if(current!==target){
   stash[current]=clone(Object.fromEntries(TIME_MODE_FIELDS.map(key=>[key,settings[key]])));
   Object.assign(next,stash[target]||clone(Object.fromEntries(TIME_MODE_FIELDS.map(key=>[key,TIMED_DEFAULTS.time[key]]))));
   delete stash[target];
  }
  next.modeSettings={...stash,current:target};
  return next;
 }
 function timingSettings(kind,settings){
  const values={...clone(TIMED_DEFAULTS[kind]),...settings};
  if(kind==='time'){
   if(values.mode===TIME_PMU_MODE||values.pmu!=null){
    values.pmu=timingSettings('pulse',{...defaultPmuTimeSettings(),...values.pmu,testMode:'bias-steps'});
   }
   values.sourceModes={...timeTerminalDefaults('voltage'),...values.sourceModes};
   values.voltageLimitsV={...timeTerminalDefaults(''),...values.voltageLimitsV};
   if(Array.isArray(values.segments))values.segments=values.segments.map(segment=>segment&&({
    ...segment,listPoints:segment.listPoints??'1',bias:{...timeTerminalDefaults('0'),...segment.bias},currentBias:{...timeTerminalDefaults('0'),...segment.currentBias}
   }));
  }
  if(kind==='pulse'){
   if(settings?.testMode===undefined&&settings?.arb!=null)values.testMode='sequence';
   if(!['sweep','sequence','bias-steps','smu-sweep'].includes(values.testMode))throw Error('Invalid pulse test mode');
   if(values.smu!=null||values.testMode==='smu-sweep')values.smu={...SMU_PULSE_DEFAULTS,...values.smu};
   if(values.testMode==='sweep'||values.testMode==='smu-sweep')values.sweepMode=values.testMode;
   else if(values.sweepMode!=='smu-sweep')values.sweepMode='sweep';
   if(values.testMode==='sequence'&&values.arb==null)throw Error('Missing custom sequence');
  }
  if(kind==='pulse'&&Object.hasOwn(values,'windowStopUs')){
   values.windowTimeUs=String(numeric(values.windowStopUs,'Window stop')-numeric(values.windowStartUs,'Window start'));
   delete values.windowStopUs;
  }
  return values;
 }
 function pulseCompanion(values,terminal,role){
  const keys=['channel','rangeV','loadOhms','fixedV','start','stop','step','widthUs','riseUs','fallUs','delayUs',
   'windowStartUs','windowTimeUs','currentRangeA','sweep','basePeakV','rangePolicy','prePercent','postPercent'];
  const initial=Object.fromEntries(keys.map(key=>[key,String(values[key])]));
  return {...initial,terminal,role,conditionV:'0',llec:'off',stop:String(values.start),step:'0',currentRangeA:''};
 }
 const PULSE_SEGMENT_FIELDS=['start','stop','step','fixedV','basePeakV'];
 const SMU_SEGMENT_FIELDS=['start','stop','step'];
 function pulseSweepSegments(v,extras=v.xSegments,fields=PULSE_SEGMENT_FIELDS){
  const first=Object.fromEntries(fields.map(key=>[key,v[key]??'']));
  return [first,...(extras||[])];
 }
 // R-20261209-006: dual sweep. The segments run to the end, then back along the same levels;
 // the turning point is measured once. A one-point last segment only supplies that turning point.
 function dualSegmentRows(rows){
  const tidy=value=>String(Number(Number(value).toPrecision(12)));
  const back=[];let turning=true;
  for(const row of rows.slice().reverse()){
   const start=Number(row.start),stop=Number(row.stop),step=Number(row.step);
   if(![start,stop,step].every(Number.isFinite)){back.push({...row,start:row.stop,stop:row.start,step:row.step});turning=false;continue;}
   const reversed={...row,start:tidy(stop),stop:tidy(start),step:tidy(-step)};
   if(!turning){back.push(reversed);continue;}
   // The turning level is already measured: skip it, and any one-point segments that only repeat it.
   if(start===stop||step===0||Math.abs(stop-start)<Math.abs(step)*(1-1e-9))continue;
   back.push({...reversed,start:tidy(stop-step)});turning=false;
  }
  return [...rows,...back];
 }
 // R-20261210-007: a bipolar cycle from one segment s→e: s→e, e→−e, −e→s, mirrored about zero
 // (−3→3 adds 3→−3; 0→3 adds 3→−3 and −3→0). Each added segment starts one step past the
 // turning level, which is already measured; a zero-length leg is left out.
 const SWEEP_DIRECTIONS=Object.freeze(['forward','forward-reverse','bipolar']);
 function bipolarSegmentRows(rows){
  const [row]=rows,start=Number(row?.start),stop=Number(row?.stop),step=Math.abs(Number(row?.step));
  if(rows.length!==1||![start,stop,step].every(Number.isFinite)||step===0)return rows;
  const tidy=value=>String(gridLevel(Number(value),step));
  const leg=(from,to)=>{
   const span=Math.abs(to-from);
   if(span<=step*1e-9)return null;
   // A leg off the step grid is an error, never a silently dropped leg (−1→0.25 by 1.25).
   if(Math.abs(Math.round(span/step)*step-span)>Math.max(1e-15,step*1e-8)||Math.round(span/step)<1)
    throw Error('SWEEP_STEP: 正负循环的起止值与步长不匹配');
   const signed=Math.sign(to-from)*step;
   return {...row,start:tidy(from+signed),stop:tidy(to),step:tidy(signed)};
  };
  return [row,leg(stop,-stop),leg(-stop,start)].filter(Boolean);
 }
 const sweepRows=(direction,rows)=>direction==='bipolar'?bipolarSegmentRows(rows):direction==='forward-reverse'?dualSegmentRows(rows):rows;
 function pulseDualSettings(v){
  let out=v;
  // R-20261209-027: dual sweep only for a single segment; extra segments switch it off.
  if(['forward-reverse','bipolar'].includes(v.direction)&&!(v.xSegments||[]).length){
   const [first,...extras]=sweepRows(v.direction,pulseSweepSegments(v,v.xSegments));
   out={...out,...first,xSegments:extras};
  }
  out={...out,direction:'forward'};
  const p=out.secondary;
  if(p&&p.role!=='condition'&&['forward-reverse','bipolar'].includes(p.direction)&&!(p.segments||[]).length){
   const [first,...extras]=sweepRows(p.direction,pulseSweepSegments(p,p.segments??[]));
   out={...out,secondary:{...p,...first,segments:extras,direction:'forward'}};
  }
  return out;
 }
 function pulseSegmentRows(v,extras,fields,path){
  if(!Array.isArray(extras)||extras.length>15)invalidField(path,'Pulse I–V supports up to 16 sweep segments');
  return pulseSweepSegments(v,extras,fields).map((levels,i)=>{
   if(i&&(!levels||Object.keys(levels).length!==fields.length||fields.some(key=>typeof levels[key]!=='string')))
    invalidField(path,'Invalid pulse segment');
   return levels;
  });
 }
 function pmuSweepRequirement(v){
  if(Array.isArray(v.xSegments)&&v.xSegments.some(row=>Number(row?.fixedV)!==0))return 'shape';
  if(v.terminal!=='D')return 'terminal';
  if(v.secondary&&(v.secondary.terminal!=='G'||v.secondary.role!=='condition'))return 'companion';
  if(v.sweep!=='amplitude'||v.mode!=='spot'||(v.spotWindows??'high')!=='high'||Number(v.fixedV)!==0||Number(v.pulseCount)!==1)return 'shape';
  const defaults=TIMED_DEFAULTS.pulse;
  const timing=['widthUs','periodUs','riseUs','fallUs','delayUs','holdUs','baseDelayUs','windowStartUs','windowTimeUs',
   'rateHz','sampleStepUs','prePercent','postPercent'];
  return timing.some(key=>v[key]!==defaults[key]&&(
   String(v[key]).trim()===''||String(defaults[key]).trim()===''||Number(v[key])!==Number(defaults[key])
  ))?'timing':'';
 }
 function pulseSweepSettings(values,mode){
  if(values.testMode===mode)return values;
  if(mode==='smu-sweep'){
   const gate=values.secondary?.terminal==='G'&&values.secondary.role==='condition';
   const smu={...SMU_PULSE_DEFAULTS,...values.smu,start:values.start,stop:values.stop,step:values.step,
    segments:values.xSegments.map(row=>Object.fromEntries(SMU_SEGMENT_FIELDS.map(key=>[key,row[key]]))),
    gateRole:gate?'condition':'off',direction:SWEEP_DIRECTIONS.includes(values.direction)?values.direction:'forward'};
   if(gate)smu.gateV=values.secondary.conditionV;
   return {...values,testMode:mode,sweepMode:mode,smu};
  }
  const {start,stop,step,gateRole,gateV,segments,direction}={...SMU_PULSE_DEFAULTS,...values.smu};
  const secondary=gateRole==='condition'?{
   ...(values.secondary?.terminal==='G'?values.secondary:pulseCompanion(values,'G','condition')),
   role:'condition',conditionV:gateV
  }:null;
  const xSegments=segments.map(row=>({...row,fixedV:'0',basePeakV:''}));
  return {...values,testMode:mode,sweepMode:mode,terminal:'D',start,stop,step,secondary,xSegments,direction};
 }
 function pulseSecondarySettings(v){
  const secondary=v.secondary;
  const settings={...v,...secondary,secondary:null,direction:'forward',sweep:secondary?.sweep??'amplitude',
   xSegments:[],
   basePeakV:secondary?.basePeakV??'',rangePolicy:secondary?.rangePolicy??'fixed',llec:secondary?.llec??'off',
   periodUs:v.periodUs,pulseCount:v.pulseCount,widthUs:v.widthUs,riseUs:v.riseUs,fallUs:v.fallUs,delayUs:v.delayUs,
   windowStartUs:v.windowStartUs,windowTimeUs:v.windowTimeUs,spotWindows:v.spotWindows??'high',prePercent:v.prePercent??'0',postPercent:v.postPercent??'0'};
  if(secondary?.role==='condition')Object.assign(settings,{
   sweep:'amplitude',fixedV:secondary.conditionV,start:'0',stop:'0',step:'0'
  });
  return settings;
 }
 function smuPulseSummary(settings){
  let v={...SMU_PULSE_DEFAULTS,...settings};
  if(['forward-reverse','bipolar'].includes(v.direction)&&!(v.segments||[]).length){
   const [first,...extras]=sweepRows(v.direction,pulseSweepSegments(v,v.segments,SMU_SEGMENT_FIELDS));
   v={...v,...first,segments:extras};
  }
  const n=key=>atField('smu.'+key,()=>numeric(v[key],key));
  const parts=pulseSegmentRows(v,v.segments,SMU_SEGMENT_FIELDS,'smu.segments').map((row,index)=>{
   const prefix=index?'smu.segments.'+(index-1)+'.':'smu.';
   const [start,stop,step]=SMU_SEGMENT_FIELDS.map(key=>atField(prefix+key,()=>numeric(row[key],key)));
   for(const [key,voltage] of [['start',start],['stop',stop]])
    if(Math.abs(voltage)>21)invalidField(prefix+key,'SMU pulse levels must be within ±21 V');
   return {start,stop,step,points:atField(prefix+'step',()=>segmentPoints({start,stop,step}))};
  });
  const {start,stop,step}=parts[0];
  const points=parts.reduce((count,part)=>count+part.points,0);
  if(points>256)invalidField('smu.step','SMU pulse supports up to 256 points per run');
  const onMs=n('onMs'),offMs=n('offMs');
  for(const [key,time] of [['onMs',onMs],['offMs',offMs]])
   if(!Number.isInteger(time)||time<5||time>20000)invalidField('smu.'+key,'SMU pulse timing requires 5–20000 whole milliseconds');
  if(points*(onMs+offMs)>120000)invalidField('smu.offMs','SMU pulse programmed waits exceed 120 s per run');
  if(!['off','condition'].includes(v.gateRole))invalidField('smu.gateRole','Invalid SMU gate role');
  if(!SWEEP_DIRECTIONS.includes(v.direction))invalidField('smu.direction','Invalid sweep direction');
  const gate=v.gateRole==='condition',gateV=gate?n('gateV'):0;
  if(Math.abs(gateV)>21)invalidField('smu.gateV','SMU pulse levels must be within ±21 V');
  const drainLimitA=n('drainLimitA'),gateLimitA=gate?n('gateLimitA'):0;
  if(drainLimitA<=0||drainLimitA>1)invalidField('smu.drainLimitA','SMU pulse compliance must be greater than zero and at most 1 A');
  if(gate&&(gateLimitA<=0||gateLimitA>1))invalidField('smu.gateLimitA','SMU pulse compliance must be greater than zero and at most 1 A');
  return {points,start,stop,step,onMs,offMs,gate,gateV,drainLimitA,gateLimitA,
   ...(parts.length>1?{segments:parts}:{})};
 }
 function pulseAxisParts(config,extras,path,firstPath,context){
  return pulseSegmentRows(config,extras,PULSE_SEGMENT_FIELDS,path).map((levels,i)=>{
   try{return {levels,summary:timedSummary('pulse',{...config,...levels,xSegments:[]},context)};}
   catch(error){
    if(PULSE_SEGMENT_FIELDS.includes(error.field))error.field=i?path+'.'+(i-1)+'.'+error.field:firstPath+error.field;
    throw error;
   }
  });
 }
 function validatePulseSecondary(v){
  const p=v.secondary;
  if(p===null)return;
  if(!p||typeof p!=='object'||Array.isArray(p)||p.terminal===v.terminal||!['S','D','G','B'].includes(p.terminal))throw Error('Select a distinct second pulse terminal');
  const required=['terminal','channel','rangeV','loadOhms','fixedV','start','stop','step','widthUs','riseUs','fallUs','delayUs','windowStartUs','windowTimeUs','currentRangeA'];
  const optional=['sweep','basePeakV','rangePolicy','llec','prePercent','postPercent','role','conditionV','direction'];
  if(Object.keys(p).some(key=>key==='segments'?!Array.isArray(p[key]):![...required,...optional].includes(key)||typeof p[key]!=='string')||
     required.some(key=>typeof p[key]!=='string'))throw Error('Invalid second pulse terminal parameters');
  if(p.role!==undefined&&!['psweep','condition'].includes(p.role))throw Error('Invalid second pulse terminal role');
  if(p.direction!==undefined&&!SWEEP_DIRECTIONS.includes(p.direction))throw Error('Invalid second pulse sweep direction');
 }
 // The host schedules powered intervals. Each interval can contain one or more sampled windows.
 function retentionWindowPlan(v){
  const number=(key,min,max=Infinity)=>{
   const n=atField(key,()=>numeric(v[key],key));
   if(n<min||n>max)invalidField(key,'参数超出允许范围：'+key);
   return n;
  };
  if(!['scheduled','timeline'].includes(v.readType)||!['smu','pmu'].includes(v.instrument)||
   !['voltage','current'].includes(v.sourceMode)||!['mean','raw'].includes(v.resultMode))
   invalidField('readType','请选择读出类型、仪器与输出模式');
  const pmu=v.instrument==='pmu',sourceMode=pmu?'voltage':v.sourceMode;
  const readV=sourceMode==='voltage'?number('readV',-21,21):0;
  const readA=sourceMode==='current'?number('readA',-0.1,0.1):0;
  const complianceA=!pmu&&sourceMode==='voltage'?number('complianceA',1e-10,1.05):0;
  const complianceV=sourceMode==='current'?number('complianceV',0.001,21):0;
  const rateKey=pmu?'pmuRateHz':'rateHz',rateHz=number(rateKey,pmu?1000:0.001,pmu?200e6:1000);
  if(pmu&&!Number.isInteger(rateHz))invalidField(rateKey,'PMU 采样率须为整数');
  const settle=number('readSettleS',0,100),hold=v.hold;
  const groups=[],windows=[];
  const seconds=value=>Number(value.toFixed(9));
  const group=(startS,endS)=>{const entry={startS,endS,windows:[]};groups.push(entry);return entry;};
  const add=(entry,startS,endS,field)=>{
   const width=seconds(endS-startS),count=Math.ceil(width*rateHz-1e-8);
   if(!(width>0)||count<1)invalidField(field,'读出阶段须剩余至少一个采样点');
   const window={index:windows.length+1,startS,endS,count};
   entry.windows.push(window);windows.push(window);
  };
  let durationS=0;
  if(v.readType==='scheduled'){
   const points=atField('points',()=>positiveInt(v.points,4096,'Read windows'));
   const first=number('firstS',0),last=number('lastS',first),width=number('windowS',1e-8);
   if(!['off','on'].includes(hold)||!['log','linear'].includes(v.spacing)||v.spacing==='log'&&first<=0||points===1&&first!==last||points>1&&first===last)
    invalidField('lastS','请核对首末读出时间及读出次数');
   const held=hold==='on',shared=held?group(0,0):null;
   let previousEnd=0;
   for(let i=0;i<points;i++){
    const f=i/Math.max(1,points-1);
    const scheduled=i===0?first:i===points-1?last:v.spacing==='linear'?first+f*(last-first):Math.exp(Math.log(first)+f*(Math.log(last)-Math.log(first)));
    const start=seconds(held?scheduled:scheduled+settle),end=seconds(start+width);
    if((held?start:scheduled)<previousEnd-1e-9||held&&start<settle)
     invalidField('windowS','读出窗口重叠或未等偏置稳定，请调整时间或窗口长度');
    add(shared||group(scheduled,end),start,end,'windowS');
    previousEnd=end;
   }
   durationS=previousEnd;
   if(shared)shared.endS=durationS;
  }else{
   if(!Array.isArray(v.timeline)||!v.timeline.length||v.timeline.length>64)invalidField('timeline','时间表支持 1–64 个阶段');
   let powered=null;
   for(const [i,row] of v.timeline.entries()){
    const field='timeline.'+i+'.durationS',width=atField(field,()=>numeric(row.durationS,field));
    if(width<=0||!['off','bias','read'].includes(row.kind))invalidField(field,'阶段时长须大于零');
    const end=seconds(durationS+width);
    if(row.kind==='off')powered=null;
    else{
     powered=powered||group(durationS,end);
     powered.endS=end;
     if(row.kind==='read')add(powered,seconds(Math.max(durationS,powered.startS+settle)),end,field);
    }
    durationS=end;
   }
  }
  if(!windows.length)invalidField('timeline','请加入至少一个读出阶段');
  const totalPoints=windows.reduce((sum,row)=>sum+row.count,0);
  if(!Number.isSafeInteger(totalPoints)||totalPoints>16*65536||!Number.isSafeInteger(Math.round(durationS*1e8)))
   invalidField(rateKey,'计划数据过多或时间过长，请降低采样率或分次测量');
  const shortest=Math.min(...windows.map(row=>seconds(row.endS-row.startS)));
  const mean=v.resultMode==='mean',averageStartS=mean?number('averageStartS',0):0;
  const averageEndS=mean&&String(v.averageEndS).trim()?number('averageEndS',averageStartS):null;
  if(mean&&((averageEndS??shortest)<=averageStartS||averageEndS!==null&&averageEndS>shortest+1e-9))
   invalidField('averageEndS','平均区间须落在每个读出窗口内');
  return {instrument:v.instrument,sourceMode,readV,readA,complianceA,complianceV,hold,readSettleS:settle,
   rateHz,groups,windows,durationS,totalPoints,points:windows.length,firstS:windows[0].startS,lastS:windows.at(-1).startS,
   schedule:windows.map(row=>row.startS),resultMode:v.resultMode,averageStartS,averageEndS};
 }
 function timedSummary(kind,settings,context){
  const defaults=TIMED_DEFAULTS[kind];
  if(!defaults)return null;
  let v=timingSettings(kind,settings);
  if(kind==='pulse'){
   const tokens=String(v.outputs||'').split(/[\s,，;；]+/).filter(Boolean);
   if(tokens.some(token=>!/^[IV][dgsb]$/i.test(token)&&!/^index$/i.test(token)))invalidField('outputs','Outputs accepts Id, Vd and Index');
   if(tokens.length&&!tokens.some(token=>/^[IV][dgsb]$/i.test(token)))invalidField('outputs','Outputs needs a current or voltage');
  }
  if(kind==='time')return v.mode===TIME_PMU_MODE?timedSummary('pulse',v.pmu,context):timeSummary(v,context);
  if(kind==='pulse'&&v.testMode==='smu-sweep'){
   if(v.terminal==='B')invalidField('terminal','Body pulse requires a PMU port');
   return smuPulseSummary(v.smu);
  }
  if(kind==='pulse'&&v.testMode==='sweep'){
   validatePulseSecondary(v);
   if(!SWEEP_DIRECTIONS.includes(v.direction))invalidField('direction','Invalid sweep direction');
   v=pulseDualSettings(v);
   if(!Array.isArray(v.xSegments)||v.xSegments.length>15)invalidField('xSegments','Pulse I–V supports up to 16 sweep segments');
   const psweep=v.secondary&&v.secondary.role!=='condition';
   const pExtras=psweep?v.secondary.segments??[]:[];
   if(v.xSegments.length||pExtras.length){
    if(psweep&&v.mode!=='spot')invalidField(pExtras.length?'secondary.segments':'xSegments','Segmented dual-axis pulse requires Spot Mean');
    const segments=pulseAxisParts(psweep?{...v,secondary:null}:v,v.xSegments,'xSegments','',context);
    const points=segments.reduce((count,{summary})=>count+summary.points,0);
    const result={...segments[0].summary,points,totalSweepPoints:points,peakV:Math.max(...segments.map(item=>item.summary.peakV)),segments};
    if(psweep){
     const outer=pulseAxisParts(pulseSecondarySettings(v),pExtras,'secondary.segments','secondary.',context);
     const pPoints=outer.reduce((count,{summary})=>count+summary.points,0);
     if(pPoints*segments.length>4096)invalidField('secondary.segments','Segmented dual-axis pulse exceeds 4096 instrument runs');
     if(points*pPoints*segments[0].summary.pulseCount>16*65536)invalidField('pulseCount','Segmented dual-axis pulse exceeds the total readout limit');
     result.secondary={...outer[0].summary,points:pPoints,peakV:Math.max(...outer.map(item=>item.summary.peakV)),segments:outer};
     result.totalSweepPoints=points*pPoints;
    }
    return result;
   }
  }
  if(kind==='pulse'&&['sequence','bias-steps'].includes(v.testMode)){
   const capabilities=window.DKDSPluginModules.require('com.dkts.keithley-4200','dkts-capabilities');
   if(v.interleave)interleavePlan(v);
   if(v.corun){const c=v.corun;const n=(key,min,max,int=false)=>{const x=Number(c[key]);if(!String(c[key]??'').trim()||!Number.isFinite(x)||x<min||x>max||(int&&!Number.isInteger(x)))invalidField('corun.'+key,'并行采集参数无效：'+key);return x};n('firstMs',0,604800000);const interval=n('intervalMs',1,604800000);n('pairs',1,888,true);n('plc',.01,10);if(n('graceMs',0,interval)>=interval)invalidField('corun.graceMs','允许迟到须小于读数间隔');if(v.sequenceDrainBias?.currentRangeA==='auto')invalidField('sequenceDrainBias.currentRangeA','并行采集必须使用固定 SMU 电流量程');}
   if(v.sequenceDrainBias){
    const bias=v.sequenceDrainBias;
    if(bias.postBurstDelayMs!==undefined&&(!String(bias.postBurstDelayMs).trim()||!Number.isInteger(Number(bias.postBurstDelayMs))||
      Number(bias.postBurstDelayMs)<0||Number(bias.postBurstDelayMs)>60000))
     invalidField('sequenceDrainBias.postBurstDelayMs','段后等待读数须为 0–60000 整毫秒。');
    const currentRange=bias.currentRangeA===undefined?'auto':bias.currentRangeA;
    if(currentRange!=='auto'&&(typeof currentRange!=='string'||!(Number(currentRange)>0&&Number(currentRange)<=0.1)))
     invalidField('sequenceDrainBias.currentRangeA','漏极 SMU 电流量程无效。');
    if(bias.preTriggerSnapshot!==undefined&&typeof bias.preTriggerSnapshot!=='boolean')
     invalidField('sequenceDrainBias.preTriggerSnapshot','漏极触发前快照设置无效。');
    if(bias.preTriggerSnapshot&&(Math.abs(Number(bias.voltageV))>1||!(Number(bias.complianceA)>0&&Number(bias.complianceA)<=0.01)))
     invalidField('sequenceDrainBias.preTriggerSnapshot','漏极触发前快照仅支持 |D| ≤ 1 V 且限流 ≤ 10 mA。');
    if(v.testMode!=='sequence'||v.terminal!=='G'||v.arbPartner?.terminal!=='B')
     invalidField('sequenceDrainBias.voltageV','双栅同步需要 G 和 B 各占一个 PMU 通道。');
    if(!String(bias.voltageV??'').trim()||!Number.isFinite(Number(bias.voltageV))||Math.abs(Number(bias.voltageV))>21)
     invalidField('sequenceDrainBias.voltageV','漏极偏置须在 ±21 V 以内。');
    if(!(Number(bias.complianceA)>0&&Number(bias.complianceA)<=0.1))
     invalidField('sequenceDrainBias.complianceA','漏极固定偏置限流须大于 0 且不超过 0.1 A。');
   }
   v=resolveTimingVoltages(v);
   return v.testMode==='sequence'||v.biasPartner?capabilities.normalizeArbPair(v,context):capabilities.normalizeSegmentArb(v,context);
  }
  if(!['S','D','G'].includes(v.terminal)&&!(kind==='pulse'&&v.terminal==='B'&&v.testMode==='sweep'))
   throw Error('Select a valid pulse terminal');
  const n=key=>numeric(v[key],key);
  if(kind==='retention'){
   if(v.readType!=='legacy')return retentionWindowPlan(v);
   const points=atField('points',()=>positiveInt(v.points,4096,'Read points'));
   const first=atField('firstS',()=>n('firstS')),last=atField('lastS',()=>n('lastS'));
   const settle=atField('readSettleS',()=>n('readSettleS'));
   if(first<0||v.spacing==='log'&&first<=0)invalidField('firstS','Logarithmic retention requires a positive first time');
   if(!['log','linear'].includes(v.spacing)||!Number.isFinite(last*1000)||last<first||
      (points>1&&last===first)||(points===1&&last!==first))
    invalidField('lastS','Enter a valid retention schedule. For one point, use the same first and last time.');
   const readV=atField('readV',()=>n('readV')),complianceA=atField('complianceA',()=>n('complianceA'));
   if(settle<0||settle>100)invalidField('readSettleS','WT must be between 0 and 100 s');
   if(!readV||Math.abs(readV)>21)invalidField('readV','Retention read voltage must be nonzero and within ±21 V');
   if(complianceA<=0||complianceA>1.05)invalidField('complianceA','Retention bias or compliance exceeds the SMU planning envelope');
   const schedule=Array.from({length:points},(_,i)=>{
    if(i===0)return first;
    if(i===points-1)return last;
    const f=i/(points-1);
    return v.spacing==='linear'?first+(last-first)*f:Math.exp(Math.log(first)+(Math.log(last)-Math.log(first))*f);
   });
   if(schedule.some((value,i)=>i>0&&value<=schedule[i-1]))invalidField('points','Retention times must be distinct');
   // R-20261211-019: 断电 (off) turns the output off between reads; 不断电 (on) holds the read bias throughout.
   const hold=v.hold??'off';
   if(!['off','on'].includes(hold))invalidField('hold','Select whether the bias stays on between reads');
   return {points,firstS:first,lastS:last,readSettleS:settle,readV,complianceA,schedule,hold};
  }
  const rangeV=n('rangeV'),fixedV=n('fixedV'),start=n('start'),stop=n('stop'),step=n('step');
  if(![10,40].includes(rangeV)||!['1','2'].includes(v.channel)||!['amplitude','base'].includes(v.sweep)||!['spot','waveform'].includes(v.mode))
   throw Error('Invalid PMU range, sweep or acquisition mode');
  const points=atField('step',()=>segmentPoints({start,stop,step}));
  const basePeakV=v.sweep==='base'?(v.basePeakV===''?(points===1?start+fixedV:NaN):n('basePeakV')):null;
  if(v.sweep==='base'&&!Number.isFinite(basePeakV))invalidField('basePeakV','Enter the fixed absolute peak voltage for a multi-point base sweep');
  const peakV=v.sweep==='amplitude'?Math.max(Math.abs(fixedV+start),Math.abs(fixedV+stop),Math.abs(fixedV)):Math.max(Math.abs(basePeakV),Math.abs(start),Math.abs(stop));
  if(peakV>rangeV)throw Error('Pulse base or top exceeds the selected voltage range');
  if(v.loadOhms!==''&&v.loadOhms!=='auto'&&(n('loadOhms')<1||n('loadOhms')>1000000))throw Error('Load must be between 1 Ω and 1 MΩ');
  const rise=n('riseUs'),fall=n('fallUs'),period=n('periodUs'),width=n('widthUs'),delay=n('delayUs');
  const startUs=v.windowStartUs===''?0:n('windowStartUs');
  const windowUs=v.windowTimeUs===''?width-startUs:n('windowTimeUs');
  const hold=n('holdUs'),baseDelay=n('baseDelayUs');
  if(hold<0||baseDelay<0)throw Error('Hold Time and Base Delay must be non-negative');
  if(rise<=0||fall<=0||width<=0||delay<0||period<rise+width+fall||
     startUs<0||windowUs<=0||startUs+windowUs>width+1e-9)
   throw Error('Fit the rise, flat top and fall within the period, and the measurement window within the flat top');
  const pulseCount=positiveInt(v.pulseCount,65536,'Pulse count'),rateHz=positiveInt(v.rateHz,200000000,'Sample rate');
  if(rateHz<1000)throw Error('Sample rate is below 1 kSa/s');
  if(v.currentRangeA!==''&&n('currentRangeA')<=0)throw Error('Current range must be positive');
  if(!['fixed','limited-auto'].includes(v.rangePolicy))throw Error('Invalid current range policy');
  if(!['off','on'].includes(v.llec??'off'))throw Error('Invalid load-line compensation');
  const pre=n('prePercent'),post=n('postPercent'),duration=rise+width+fall;
  if(pre<0||pre>1||post<0||post>1)throw Error('Waveform pre/post fraction must be between 0 and 1');
  if(v.mode==='waveform'&&(pre*duration>delay+1e-9||post*duration>period-delay-duration+1e-9))throw Error('Waveform pre/post capture exceeds available base time');
  if(!['high','both'].includes(v.spotWindows??'high'))invalidField('spotWindows','Select high or high + low pulse levels');
  const both=v.mode==='spot'&&v.spotWindows==='both';
  // Rev F 7-34/35: the same fractional window applies to the flat amplitude and base levels.
  const lowWindowUs=both?(period-duration)*windowUs/width:0;
  if(both&&!(lowWindowUs>0))invalidField('periodUs','Dual-window capture needs a nonzero flat base');
  const captureWindowS=v.mode==='waveform'?duration*(1+pre+post)*1e-6:(windowUs+lowWindowUs)*1e-6;
  const shortestWindowS=both?Math.min(windowUs,lowWindowUs)*1e-6:captureWindowS;
  const result={points,pulseCount,rateHz,rangeV,peakV,basePeakV,captureWindowS,shortestWindowS,windowS:windowUs*1e-6,
   // R-20261212-012 item 9: an automatic load plans against 1 MΩ; the run measures the real value first.
   loadOhms:v.loadOhms===''?null:v.loadOhms==='auto'?1000000:n('loadOhms'),autoLoad:v.loadOhms==='auto'};
  if(v.secondary!==null){
   if(v.secondary.role==='condition')atField('secondary.conditionV',()=>{
    const voltage=numeric(v.secondary.conditionV,'Fixed bias');
    if(Math.abs(voltage)>Number(v.secondary.rangeV))throw Error('Fixed bias exceeds the selected PMU voltage range');
   });
   const outer=timedSummary('pulse',pulseSecondarySettings(v));
   if(v.mode==='waveform'&&outer.points!==1&&outer.points!==points)throw Error('Dual waveform requires equal-length simultaneous sweeps or a fixed companion pulse train');
   if(v.mode==='spot'&&outer.points>1&&points===1)throw Error('Psweep requires a multi-point Xsweep');
   result.secondary=outer;result.totalSweepPoints=v.mode==='waveform'?points:points*outer.points;
  }
  return result;
 }
 function segmentPoints(seg){
  const a=Number(seg.start),b=Number(seg.stop),step=Number(seg.step);
  if(a===b){
   if(step!==0)throw Error('SWEEP_STEP: identical endpoints require zero step');
   return 1;
  }
  if(step===0||Math.sign(b-a)!==Math.sign(step))
   throw Error('SWEEP_DIRECTION: step direction differs from endpoint');
  // Mirror the standalone KXCI planner: no silently shortened final step.
  const interval=(b-a)/step,nearest=Math.round(interval);
  if(!Number.isSafeInteger(nearest)||nearest<1||
      Math.abs(interval-nearest)>1e-8*Math.max(1,Math.abs(interval)))
   throw Error('SWEEP_ENDPOINT: step cannot exactly reach requested stop');
  if(nearest+1>4096)throw Error('SWEEP_POINTS: KXCI segment exceeds 4096 points');
  return nearest+1;
 }
 function validateSweep(p){
  const defaults=defaultSweep();
  const legacy=!p.sweep||p.sweep.contractVersion===undefined;
  p.sweep={...defaults,...(p.sweep||{})};
  const sw=p.sweep;
  if(sw.contractVersion!==2)throw Error('Unsupported sweep contract version');
  if(legacy){
   // v0.8.0 created a one-point append with a nonzero default step.
   // Normalize only snapshots without an explicit contract version.
   for(const key of ['xSegments','pSegments'])
    if(Array.isArray(sw[key]))for(const row of sw[key]){
     if(row&&Number.isFinite(Number(row.start))&&
         Number(row.start)===Number(row.stop))row.step='0';
    }
  }
  for(const key of ['loops','xRepeats','pRepeats'])positiveInt(sw[key],10000,key);
  if(typeof sw.pEnabled!=='boolean')throw Error('Invalid Psweep enable state');
  if(!['linear','bidirectional','hysteresis'].includes(sw.mode))throw Error('Invalid scan mode');
  if(!['Fast','Normal','Quiet'].includes(sw.speed))throw Error('Invalid measurement speed');
  const pointDelay=numeric(sw.pointDelay,'point delay');
  if(pointDelay<0||pointDelay>6553)throw Error('Invalid sweep delay (0..6553 ms)');
  for(const axis of ['X','P']){
   const key=axis==='X'?'xSegments':'pSegments',list=sw[key];
   if(!Array.isArray(list)||!list.length||list.length>64)throw Error('Invalid '+axis+' segment count');
   const terminal=p.terminals.find(t=>t.role===axis&&t.resource!=='None');
   const voltageSource=terminal?.sourceMode!=='current';
   const sourceMax=voltageSource?210:1.05;
   const rangeMax=voltageSource?1.05:210;
   for(const [i,row] of list.entries()){
    if(!row||typeof row!=='object'||Array.isArray(row))throw Error('Invalid '+axis+' segment');
    for(const key of ['start','stop','step','delayMs'])numeric(row[key],axis+'['+i+'].'+key);
    if(Number(row.delayMs)<0||Number(row.delayMs)>6553)
     throw Error('Invalid sweep delay (0..6553 ms)');
    if(!['Fast','Normal','Quiet'].includes(row.speed||'Normal'))
     throw Error('Invalid segment speed');
    if(Math.max(Math.abs(Number(row.start)),Math.abs(Number(row.stop)))>sourceMax)
     throw Error('HARDWARE_ENVELOPE: scan source exceeds theoretical SMU envelope');
    if(terminal&&Math.max(Math.abs(Number(row.start)),Math.abs(Number(row.stop)))>
        (voltageSource?21:0.105)&&Number(terminal.compliance)>(voltageSource?0.105:21))
     throw Error('HARDWARE_POWER_ENVELOPE: scan source and compliance conflict');
    if(row.range!=='auto'){
     const range=numeric(row.range,axis+'['+i+'].range');
     if(range<=0||range>rangeMax)throw Error('HARDWARE_RANGE_ENVELOPE: scan measurement range');
    }
    segmentPoints(row);
   }
  }
 }
 function summary(p){
  const scan=p.sweep||defaultSweep();
  const x=p.terminals.find(t=>!['None','GNDU'].includes(t.resource)&&t.role==='X');
  const second=scan.pEnabled;
  const parallel=p.terminals.find(t=>!['None','GNDU'].includes(t.resource)&&t.role==='P');
  if(!x)return {ready:false,reason:'请先分配 Xsweep 的 SMU 端口'};
  if(second&&!parallel)return {ready:false,reason:'Psweep 已启用，请分配独立的 SMU 端口'};
  const xPoints=scan.xSegments.reduce((n,row)=>n+segmentPoints(row),0);
  const pPoints=second?scan.pSegments.reduce((n,row)=>n+segmentPoints(row),0):1;
  const total=xPoints*positiveInt(scan.xRepeats,10000,'Xsweep repeats')*
    pPoints*(second?positiveInt(scan.pRepeats,10000,'Psweep repeats'):1)*
    positiveInt(scan.loops,10000,'cycles');
  if(!Number.isSafeInteger(total))return {ready:false,reason:'总扫描点数超过可精确表示范围'};
  return {ready:true,mode:'offline-only',xTerminal:x.logical,pTerminal:second?parallel.logical:null,
   xPoints,pPoints,total,loops:Number(scan.loops),xRepeats:Number(scan.xRepeats),
   pRepeats:second?Number(scan.pRepeats):0};
 }
 // Deterministic, zero-allocation-at-scale *offline* planning cursor.
 // X steps form the innermost loop, followed by X repeats, P steps,
 // P repeats, and finally whole-page loops. Not an instrument runner.
 function segmentAt(segments,index){
  let cursor=index;
  for(let i=0;i<segments.length;i++){
   const seg=segments[i],length=segmentPoints(seg);
   if(cursor<length){
    const value=cursor===length-1?Number(seg.stop):
     gridLevel(Number(seg.start)+cursor*Number(seg.step),Number(seg.step));
    return Object.freeze({segment:i+1,step:cursor+1,value,
     delayMs:Number(seg.delayMs),range:seg.range,speed:seg.speed||'Normal'});
   }
   cursor-=length;
  }
  throw new RangeError('Sweep cursor outside segment list');
 }
 function pointAt(page,index){
  // Validate a copy: cursor reads must not mutate persisted project state.
  if(!page||!['iv','transfer','output'].includes(page.kind))
   throw Error('Only DC sweep pages have an offline X/P scan cursor');
  const p={...page,sweep:clone(page.sweep||defaultSweep())};
  validateSweep(p);
  const info=summary(p);
  if(!info.ready)throw Error(info.reason);
  if(!Number.isSafeInteger(index)||index<0||index>=info.total)
   throw new RangeError('Sweep cursor index out of bounds');
  const sw=p.sweep;
  const xBlock=info.xPoints*info.xRepeats;
  const pBlock=info.pPoints*(sw.pEnabled?info.pRepeats:1);
  const cyclePoints=xBlock*pBlock;
  const inner=index%cyclePoints;
  const pBlockOffset=Math.floor(inner/xBlock);
  const xOffset=inner%xBlock;
  const xTerminal=p.terminals.find(t=>t.logical===info.xTerminal);
  const pTerminal=sw.pEnabled?p.terminals.find(t=>t.logical===info.pTerminal):null;
  const x=Object.freeze({...segmentAt(sw.xSegments,xOffset%info.xPoints),
   logical:xTerminal.logical,resource:xTerminal.resource,mode:xTerminal.sourceMode,
   repeat:Math.floor(xOffset/info.xPoints)+1});
  const outer=sw.pEnabled?Object.freeze({
   ...segmentAt(sw.pSegments,pBlockOffset%info.pPoints),
   logical:pTerminal.logical,resource:pTerminal.resource,mode:pTerminal.sourceMode,
   repeat:Math.floor(pBlockOffset/info.pPoints)+1}):null;
  const fixed=Object.freeze(p.terminals.filter(t=>!['None','GNDU'].includes(t.resource)&&
   (t.role==='CONDITION'||(!sw.pEnabled&&t.role==='P')))
   .map(t=>Object.freeze({logical:t.logical,resource:t.resource,
    mode:t.sourceMode,value:Number(t.bias)})));
  return Object.freeze({index,loop:Math.floor(index/cyclePoints)+1,
   x,p:outer,fixed,provenance:'planned-only',executable:false,hardwareVerified:false});
 }
 const ports=()=>[
  {logical:'D',resource:'SMU1',sourceMode:'voltage',role:'X'},
  {logical:'G',resource:'SMU2',sourceMode:'voltage',role:'CONDITION'},
  {logical:'S',resource:'GNDU',sourceMode:'voltage',role:'CONDITION'},
  {logical:'B',resource:'None',sourceMode:'voltage',role:'CONDITION'}
 ].map(row=>({...row,bias:'0',start:'0',stop:'2',step:'0.1',compliance:'0.01',complianceMode:'follow-range',rangeMode:'auto',rangeValue:'1e-6'}));
 const logicalsList=['S','D','G','B'];
 const validResource=value=>/^(?:None|GNDU|SMU[1-9]|PMU[1-9](?:-[12])?)$/.test(value);
 const mappingOf=terminals=>Object.fromEntries(terminals.map(({logical,resource})=>[logical,resource]));
 const page=(kind='iv',id='page-1',routineId='routine-1')=>{
  const type=KINDS.find(x=>x.id===kind);if(!type)throw Error('Unknown test type');
  return {id,routineId,kind,name:type.label,testType:type.testType,note:'',
   terminals:ports(),sweep:defaultSweep(),
   ...(kind==='time'?{timing:{...clone(TIMED_DEFAULTS.time),mode:SMU_TIMED_MODE}}:{}),
   target:{name:'Id',logical:'D',quantity:'Current',range:'auto'},
   targets:[{id:'target-1',name:'Id',logical:'D',quantity:'Current',range:'auto'}],variables:[]};
 };

 const DC_PRESETS=Object.freeze(['optimized','point-by-point']);
 const ROUTINE_DEFAULTS=Object.freeze(['dc','time']);
 const DC_METHODS=Object.freeze({
  constant:'Constant',step:'Linear Step',points:'Linear Points',log:'Log Points',list:'List',generator:'Generator'
 });
 const dcResource=t=>t?.resource==='GNDU'||/^SMU[1-9]$/.test(t?.resource||'');
 const validDcBody=value=>value==='None'||dcResource({resource:value});
 // A body on a PMU channel is left out of a DC program: say so instead of running with B unconnected.
 function dcBodyIssue(page){
  const port=page?.kind==='dc'&&page.terminals.find(row=>row.logical==='B')?.resource||'';
  return port.startsWith('PMU')?{field:'port.B',port}:null;
 }
 function dcTerminals(p,settings=p.dc){
  return ['D','G','S','B'].map(key=>{
   const terminal=p.terminals.find(t=>t.logical===key);
   return key==='B'&&settings?{...terminal,resource:settings.bodyResource}:terminal;
  }).filter(dcResource);
 }
 function defaultDc(p){
  const visible=dcTerminals(p),smus=visible.filter(t=>t.resource!=='GNDU');
  const ground=visible.find(t=>t.resource==='GNDU')?.logical||'GND';
  const axis=smus.find(t=>t.logical==='D')?.logical||smus[0]?.logical||'D';
  const output=smus.find(t=>t.logical==='D')?.logical||axis;
  const lastPort=p.terminals.find(t=>t.logical==='B').resource;
  const bodyResource=validDcBody(lastPort)?lastPort:'None';
  return {preset:'optimized',group:'',polarity:'NMOS',bodyResource,reference:ground,referenceV:'0',outputs:'I'+output.toLowerCase(),
   terminals:Object.fromEntries(['D','G','S','B'].map(key=>[key,{
    mode:'voltage',role:key===axis?'X':'CONDITION',ref:key===ground?'GND':ground,
    limitI:'0.01',limitV:'1',segments:[{method:key===axis?'step':'constant',
     value:'0',start:'0',stop:'1',step:'0.1',points:'11',list:'0, 0.1, 0.2',formula:'getx()',range:'auto'}]
   }])),target:{formula:'',x:'',y:'',h:'',p:''},
   strategy:{mode:'global',integrationPreset:'normal',integration:'',delay:'',hold:'',onLimit:'skip',limitPolicy:3,direction:'forward',directionP:'forward',markCompliance:false},specIds:p.associateSpecId?[p.associateSpecId]:[]};
 }
 function dcOutputs(p,settings=p.dc){
  return dcTerminals(p,settings).filter(t=>t.resource!=='GNDU').flatMap(t=>
   ['I','V'].map(prefix=>prefix+t.logical.toLowerCase()));
 }

 // Target functions operate on complete, ordered acquisition groups. They are
 // intentionally separate from the scalar Generator evaluator.
 const TARGET_VECTOR_ARITY=Object.freeze({linsweep:3,linrange:3,logsweep:3,range:-1,sum:-1,dydx:2,d2ydx2:2,d3ydx3:2,dxdy:2,d2xdy2:2,d3xdy3:2,integ:2});
 function targetUsesVector(ast){
  const [op,a,b]=ast;
  if(op==='f')return Object.hasOwn(TARGET_VECTOR_ARITY,a)||b.some(targetUsesVector);
  if(op==='n'||op==='v')return false;
  return targetUsesVector(a)||(op!=='neg'&&targetUsesVector(b));
 }
 function vectorNumber(v){return v==null||v===''?NaN:Number(v);}
 function vectorLength(n){if(!Number.isSafeInteger(n)||n<1||n>250000)throw Error('Target vector length must be 1–250000');return n;}
 function vectorPair(x,y){
  if(!Array.isArray(x)||!Array.isArray(y)||x.length!==y.length)throw Error('Target requires equal length X/Y vectors');
  return x.length;
 }
 function vectorDerivative(x,y){
  const n=vectorPair(x,y),out=Array(n).fill(NaN);
  const slope=(a,b)=>Number.isFinite(x[a])&&Number.isFinite(x[b])&&Number.isFinite(y[a])&&Number.isFinite(y[b])&&x[b]!==x[a]?(y[b]-y[a])/(x[b]-x[a]):NaN;
  for(let i=0;i<n;i++){
   if(!Number.isFinite(x[i])||!Number.isFinite(y[i]))continue;
   const l=i>0?slope(i-1,i):NaN,r=i+1<n?slope(i,i+1):NaN;
   if(i>0&&i+1<n&&Number.isFinite(l)&&Number.isFinite(r)){
    const dl=x[i]-x[i-1],dr=x[i+1]-x[i];
    if(Math.sign(dl)===Math.sign(dr))out[i]=(dr*l+dl*r)/(dl+dr);
   }else if(i===0)out[i]=r;
   else if(i===n-1)out[i]=l;
  }return out;
 }
 function vectorFunction(name,args){
  if(name==='range'){if(args.some(Array.isArray))throw Error('range requires scalar values');return args.slice();}
  if(name==='sum'){const a=args.flat();return a.every(Number.isFinite)?a.reduce((s,v)=>s+v,0):NaN;}
  if(['linsweep','linrange','logsweep'].includes(name)){
   if(args.some(v=>!Number.isFinite(v)))throw Error('Target sweep requires finite scalars');
   const [a,b,c]=args;
   if(name==='linsweep'){
    if(a===b){if(c!==0)throw Error('Single-point linsweep requires zero step');return [a];}
    if(c===0||Math.sign(c)!==Math.sign(b-a))throw Error('Invalid linsweep direction');
    const q=(b-a)/c,n=vectorLength(Math.round(q)+1);
    if(Math.abs(q-Math.round(q))>1e-8*Math.max(1,q))throw Error('linsweep endpoint is not reachable');
    return Array.from({length:n},(_,i)=>i===n-1?b:gridLevel(a+i*c,c));
   }
   const n=vectorLength(c);if(n===1){if(a!==b)throw Error('Single-point range endpoints must match');return [a];}
   if(name==='logsweep'&&(a<=0||b<=0))throw Error('logsweep requires positive endpoints');
   return Array.from({length:n},(_,i)=>i===0?a:i===n-1?b:name==='logsweep'?Math.exp(Math.log(a)+(Math.log(b)-Math.log(a))*i/(n-1)):a+(b-a)*i/(n-1));
  }
  const [x,y]=args;
  if(name==='integ'){
   const n=vectorPair(x,y),out=Array(n).fill(NaN);
   if(n&&Number.isFinite(x[0])&&Number.isFinite(y[0]))out[0]=0;
   for(let i=1;i<n;i++)if([out[i-1],x[i-1],x[i],y[i-1],y[i]].every(Number.isFinite))out[i]=out[i-1]+(x[i]-x[i-1])*(y[i]+y[i-1])/2;
   return out;
  }
  const reverse=name.includes('xdy'),order=name.startsWith('d3')?3:name.startsWith('d2')?2:1,independent=reverse?y:x;
  let result=reverse?x:y;for(let i=0;i<order;i++)result=vectorDerivative(independent,result);return result;
 }
 function vectorValue(ast,env,polarity){
  const [op,a,b]=ast;
  if(op==='n')return a;if(op==='v')return env[a];
  const scalar=(args,fn)=>{
   const vectors=args.filter(Array.isArray);if(!vectors.length)return fn(...args);
   const n=vectors[0].length;if(vectors.some(v=>v.length!==n))throw Error('Target vector lengths differ');
   return Array.from({length:n},(_,i)=>fn(...args.map(v=>Array.isArray(v)?v[i]:v)));
  };
  if(op==='neg')return scalar([vectorValue(a,env,polarity)],v=>-v);
  if(op==='f'){
   const args=b.map(v=>vectorValue(v,env,polarity));
   if(Object.hasOwn(TARGET_VECTOR_ARITY,a))return vectorFunction(a,args);
   return scalar(args,(...values)=>targetValue(['f',a,values.map(v=>['n',v])],{},polarity));
  }
  return scalar([vectorValue(a,env,polarity),vectorValue(b,env,polarity)],(x,y)=>targetValue([op,['n',x],['n',y]],{},polarity));
 }
 const TARGET_GROUP_KEYS=['routineCycle','stageIndex','cycle','pPoint','pRepeat','xRepeat','pulseResource','sweepDirection'];
 function targetVectorRows(target,rows){
  if(rows.length>250000)throw Error('Target vector calculation exceeds the 250000-row software budget');
  const out=Array(rows.length).fill(null);let start=0;
  const key=row=>JSON.stringify(TARGET_GROUP_KEYS.map(k=>row[k]??null));
  while(start<rows.length){
   let end=start+1;const group=key(rows[start]);
   while(end<rows.length&&key(rows[end])===group&&
    (rows[end].sequence==null||rows[end-1].sequence==null||Number(rows[end].sequence)===Number(rows[end-1].sequence)+1))end++;
   const block=rows.slice(start,end),env=Object.assign(Object.create(null),target.variables||{});
   for(const [k,c] of Object.entries(target.inputs))env[k]=block.map(row=>vectorNumber(row[c.key]));
   for(const z of target.formulas)env[z.name]=vectorValue(z.ast,env,target.polarity);
   const axisValue=axis=>{if(!axis)return null;const v=vectorValue(axis.ast,env,target.polarity);if(Array.isArray(v)&&v.length!==block.length)throw Error('Target plot vector must align with acquired rows');return v;};
   const x=axisValue(target.x),y=axisValue(target.y),h=axisValue(target.h);
   const at=(v,i)=>Array.isArray(v)?v[i]:v;
   for(let i=0;i<block.length;i++){
    if(!targetPassesP(target,block[i]))continue;
    const vx=at(x,i),vy=at(y,i),vh=at(h,i);
    out[start+i]={x:Number.isFinite(vx)?vx:null,y:Number.isFinite(vy)?vy:null,h:Number.isFinite(vh)?vh:null};
   }
   start=end;
  }return out;
 }

function targetExpression(input,known,deps,options={}){
 const s=String(input).trim();if(!s||s.length>512)throw Error('Target expression length must be 1–512');
 const re=/\s*([0-9]+(?:\.[0-9]*)?(?:[eE][+-]?\d+)?|\.[0-9]+(?:[eE][+-]?\d+)?|[A-Za-z][A-Za-z0-9_]*|[()+*/,^-])/y;
 const t=[];for(let p=0;p<s.length;p=re.lastIndex){re.lastIndex=p;const a=re.exec(s);if(!a)throw Error('Invalid Target expression');t.push(a[1]);}
 let i=0;const arity={abs:1,sqrt:1,ln:1,lg:1,sin:1,cos:1,tan:1,asin:1,acos:1,atan:1,sinh:1,cosh:1,tanh:1,sgn:1,pow:2,mod:2,pi:0,e:0,scale:0};
 function atom(){const a=t[i++];if(a==='('){const n=sum();if(t[i++]!==')')throw Error('Unclosed Target expression');return n;}if(/^[\d.]/.test(a||'')){const n=Number(a);if(!Number.isFinite(n))throw Error('Invalid Target number');return ['n',n];}if(!a||! /^[A-Za-z]/.test(a))throw Error('Expected Target value');
 const k=a.toLowerCase();if(t[i]==='('){i++;const args=[];if(t[i]!==')'){args.push(sum());while(t[i]===','){i++;args.push(sum());}}if((k==='getx'||k==='getp')&&options.generator&&args.length===0){if(t[i++]!==')'||k==='getp'&&!options.outer)throw Error('Generator has no Psweep');return ['v',k];}if(t[i++]!==')'||!(Object.hasOwn(arity,k)&&args.length===arity[k]||!options.generator&&Object.hasOwn(TARGET_VECTOR_ARITY,k)&&(TARGET_VECTOR_ARITY[k]===-1?args.length>0:args.length===TARGET_VECTOR_ARITY[k])))throw Error('Unsupported Target function: '+a);return ['f',k,args];}if(!known.has(k))throw Error('Unknown Target variable: '+a);deps.add(k);return ['v',k];}
 function power(){const a=atom();if(t[i]==='^'){i++;return ['^',a,unary()];}return a;}
 function unary(){if(t[i]==='+'||t[i]==='-'){const op=t[i++];return op==='+'?unary():['neg',unary()];}return power();}
 function product(){let a=unary();while(t[i]==='*'||t[i]==='/'){const op=t[i++];a=[op,a,unary()];}return a;}
 function sum(){let a=product();while(t[i]==='+'||t[i]==='-'){const op=t[i++];a=[op,a,product()];}return a;}
 const ast=sum();if(i!==t.length)throw Error('Unexpected Target token');return ast;
}
function targetValue(ast,env,polarity){
 const [op,a,b]=ast;if(op==='n')return a;if(op==='v')return env[a];if(op==='neg')return -targetValue(a,env,polarity);
 if(op==='f'){const fn={abs:Math.abs,sqrt:x=>Math.sqrt(Math.abs(x)),ln:Math.log,lg:Math.log10,sin:Math.sin,cos:Math.cos,tan:Math.tan,asin:Math.asin,acos:Math.acos,atan:Math.atan,sinh:Math.sinh,cosh:Math.cosh,tanh:Math.tanh,sgn:Math.sign,pow:Math.pow,mod:(x,y)=>x%y,pi:()=>Math.PI,e:()=>Math.E,scale:()=>polarity==='PMOS'?-1:1}[a];return fn(...b.map(x=>targetValue(x,env,polarity)));}
 const x=targetValue(a,env,polarity),y=targetValue(b,env,polarity);return op==='+'?x+y:op==='-'?x-y:op==='*'?x*y:op==='/'?x/y:x**y;
}
function dcTargetColumns(page,dc=page.dc){
 const mapped=dcOutputs(page,dc),roleNames={d:'drain',g:'gate',s:'source',b:'body'},signals=[...mapped,'Time'];
 const raw=Object.fromEntries(signals.map(v=>[v.toLowerCase(),{signal:v,key:v==='Time'?'timeS':roleNames[v[1]]+(v[0]==='I'?'CurrentA':'VoltageV'),unit:v==='Time'?'s':v[0]==='I'?'A':'V'}]));
 const variables=Object.create(null);for(const v of page.variables||[]){const k=String(v.name).toLowerCase();if(Object.hasOwn(raw,k)||Object.hasOwn(variables,k))throw Error('Duplicate Target variable: '+v.name);variables[k]=Number(v.value);}
 const known=new Set([...Object.keys(raw),...Object.keys(variables)]),deps=new Set(),formulas=[];
 const formula=String(dc.target.formula||'').trim();if(formula.length>8192)throw Error('Target formula too long');
 if(formula)for(const line of formula.split(/[;\r\n]+/).map(x=>x.trim()).filter(Boolean)){const match=/^set\s+([A-Za-z][A-Za-z0-9_]*)\s*=\s*(.+)$/i.exec(line);if(!match)throw Error('Target formula requires set name = expression');const k=match[1].toLowerCase();if(known.has(k))throw Error('Duplicate Target assignment: '+match[1]);formulas.push({name:k,ast:targetExpression(match[2],known,deps)});known.add(k);}
 const term=dcTerminals(page,dc).find(t=>dc.terminals[t.logical].role==='X'&&t.resource!=='GNDU');
 const fallbackX=term?(dc.terminals[term.logical].mode==='current'?'I':'V')+term.logical.toLowerCase():'Vd',requested=dc.outputs.trim().split(/[\s,]+/);
 const resolve=(name,fallback)=>{const v=String(name||'').trim()||fallback,parts=v.split(':'),expression=parts.length===2?parts[1].trim():v;if(parts.length>2||parts.length===2&&!parts[0].trim())throw Error('Invalid Target alias');const key=expression.toLowerCase(),direct=raw[key],ast=targetExpression(expression,known,deps);return {...(direct||{key:'derived:'+expression,unit:''}),signal:parts.length===2?parts[0].trim():direct?.signal||expression,ast};};
 const x=resolve(dc.target.x,fallbackX),fallbackY=requested.find(v=>mapped.includes(v)&&v!==x.signal)||mapped.find(v=>v!==x.signal),y=resolve(dc.target.y,fallbackY);
 if(x.key===y.key)invalidField('target.y','X and Y must be distinct signals');
 const h=String(dc.target.h||'').trim()?resolve(dc.target.h,''):null;
 const outer=dcTerminals(page,dc).find(t=>dc.terminals[t.logical].role==='P'&&t.resource!=='GNDU');
 const filterText=String(dc.target.p||'').trim();let pFilter=null;
 if(filterText){if(!outer)invalidField('target.p','P filter requires Psweep');const values=filterText.split(/[,;\s]+/).map(x=>Number(x));if(!values.length||values.some(v=>!Number.isFinite(v))||values.length>4096)invalidField('target.p','P filter requires comma-separated finite source levels');pFilter={key:dc.terminals[outer.logical].mode==='current'?'plannedPCurrentA':'plannedPVoltageV',values:[...new Set(values)]};}
 const inputs=Object.fromEntries([...deps].filter(k=>Object.hasOwn(raw,k)).map(k=>[k,raw[k]]));
 if(!Object.keys(inputs).length)throw Error('Target requires at least one acquired signal');
 const needsVector=[x.ast,y.ast,...(h?[h.ast]:[]),...formulas.map(z=>z.ast)].some(targetUsesVector);
 return {x,y,h,pFilter,needsVector,signals,inputs,rawSignals:Object.values(inputs).map(v=>v.signal),variables,formulas,polarity:dc.polarity};
}
function targetPassesP(target,row){const p=target.pFilter;if(!p)return true;const raw=row[p.key];if(raw==null||raw==='')return false;const value=Number(raw);return Number.isFinite(value)&&p.values.some(z=>Math.abs(value-z)<=Math.max(1e-15,Math.abs(z)*1e-9));}
function evaluateTargetPoint(target,row){
 if(target.needsVector||!targetPassesP(target,row))return null;
 const env=Object.assign(Object.create(null),target.variables||{});for(const [k,c] of Object.entries(target.inputs||{})){const v=row[c.key];env[k]=v==null||v===''?NaN:Number(v);}
 for(const z of target.formulas||[])env[z.name]=targetValue(z.ast,env,target.polarity);
 const x=targetValue(target.x.ast,env,target.polarity),y=targetValue(target.y.ast,env,target.polarity);return Number.isFinite(x)&&Number.isFinite(y)?{x,y}:null;
}
 function targetForAxis(target,axis){if(axis==='target-h'){if(!target.h)throw Error('H expression is empty');return {...target,y:target.h};}return target;}
 function targetExportRows(target,rows){const vectors=target.needsVector?targetVectorRows(target,rows):null;const out=[];for(const [i,row] of rows.entries()){if(!targetPassesP(target,row))continue;const point=vectors?vectors[i]:evaluateTargetPoint(target,row),hp=vectors?(point?{x:point.x,y:point.h}:null):target.h?evaluateTargetPoint(targetForAxis(target,'target-h'),row):null;out.push({sourceRow:row.sequence??i+1,cycle:row.cycle??null,pPoint:row.pPoint??null,plannedPVoltageV:row.plannedPVoltageV??null,plannedPCurrentA:row.plannedPCurrentA??null,computedX:point?.x??hp?.x??null,computedY:point?.y??null,computedH:hp?.y??null,xExpression:target.x.signal,yExpression:target.y.signal,hExpression:target.h?.signal??''});}return out;}
 function dcMethods(role){
  return role==='CONDITION'?['constant','generator']:['step','points','log','list'];
 }
function dcAffine(raw,variables,polarity){
 const input=String(raw??'').trim();
 if(!input||input.length>256)throw Error('Generator expression length must be 1–256');
 const re=/\s*([0-9]+(?:\.[0-9]*)?(?:[eE][+-]?\d+)?|\.[0-9]+(?:[eE][+-]?\d+)?|[A-Za-z][A-Za-z0-9_]*|[()+*/-])/y;
 const tokens=[];for(let p=0;p<input.length;p=re.lastIndex){re.lastIndex=p;const m=re.exec(input);if(!m)throw Error('Invalid Generator expression');tokens.push(m[1]);}
 let i=0;const constant=b=>[0,b],scale=(a,b)=>a.map(v=>v*b);
 function atom(){const t=tokens[i++];if(t==='-'||t==='+')return scale(atom(),t==='-'?-1:1);if(t==='('){const v=sum();if(tokens[i++]!==')')throw Error('Unclosed Generator expression');return v;}
  if(/^(?:[0-9]|\.)/.test(t||''))return constant(Number(t));
  if(tokens[i]==='('&&tokens[i+1]===')'){i+=2;if(t==='getx')return [1,0];if(t==='scale')return constant(polarity==='PMOS'?-1:1);throw Error('Native Generator supports getx() and scale(), not '+t+'()');}
  if(Object.hasOwn(variables,t))return constant(Number(variables[t]));throw Error('Unknown Generator variable '+t);}
 function product(){let a=atom();while(['*','/'].includes(tokens[i])){const op=tokens[i++],b=atom();if(op==='/'){if(b[0]!==0||b[1]===0)throw Error('Native Generator requires a nonzero constant divisor');a=scale(a,1/b[1]);}else{if(a[0]!==0&&b[0]!==0)throw Error('Native Generator must be affine in getx()');a=a[0]===0?scale(b,a[1]):scale(a,b[1]);}}return a;}
 function sum(){let a=product();while(['+','-'].includes(tokens[i])){const op=tokens[i++],b=scale(product(),op==='-'?-1:1);a=[a[0]+b[0],a[1]+b[1]];}return a;}
 const [ratio,offset]=sum();if(i!==tokens.length||!Number.isFinite(ratio)||!Number.isFinite(offset))throw Error('Invalid Generator expression');if(Math.abs(ratio)>10||Math.abs(offset)>210)throw Error('Native Generator ratio/offset exceed RT/FS limits');return {ratio,offset};
}
 function generatorEvaluator(raw,variables,polarity,outer){const env=Object.assign(Object.create(null),Object.fromEntries(Object.entries(variables).map(([k,v])=>[k.toLowerCase(),Number(v)])));const ast=targetExpression(raw,new Set(Object.keys(env)),new Set(),{generator:true,outer});return (x,p)=>{const value=targetValue(ast,{...env,getx:x,getp:p},polarity);if(!Number.isFinite(value))throw Error('Generator output is not finite');return value;};}
function dcExpression(raw,variables,polarity,{generator=false,outer=false}={}){
  if(generator){generatorEvaluator(raw,variables,polarity,outer);return NaN;}
  const input=String(raw??'').trim();
  if(!input||input.length>256)throw Error('Enter an expression of 1–256 characters');
  const tokenPattern=/\s*([0-9]+(?:\.[0-9]*)?(?:[eE][+-]?\d+)?|\.[0-9]+(?:[eE][+-]?\d+)?|[A-Za-z][A-Za-z0-9_]*|[()+*/-])/y;
  const tokens=[];
  for(let position=0;position<input.length;position=tokenPattern.lastIndex){
   tokenPattern.lastIndex=position;
   const match=tokenPattern.exec(input);
   if(!match)throw Error('Invalid expression: '+input);
   tokens.push(match[1]);
  }
  let index=0;
  function atom(){
   const token=tokens[index++];
   if(token==='-'||token==='+')return (token==='-'?-1:1)*atom();
   if(token==='('){
    const value=sum();
    if(tokens[index++]!==')')throw Error('Unclosed expression: '+input);
    return value;
   }
   if(/^(?:[0-9]|\.)/.test(token||''))return numeric(token,'DC expression');
   if(tokens[index]==='('&&tokens[index+1]===')'){
    index+=2;
    if(token==='scale')return polarity==='PMOS'?-1:1;
    if(generator&&(token==='getx'||(token==='getp'&&outer)))return NaN;
    throw Error('Unsupported function: '+token+'()');
   }
   if(Object.hasOwn(variables,token))return variables[token];
   throw Error('Unknown value or function: '+(token||input));
  }
  function product(){
   let result=atom();
   while(['*','/'].includes(tokens[index])){
    const op=tokens[index++],value=atom();
    if(op==='/'&&value===0)throw Error('Division by zero: '+input);
    result=op==='*'?result*value:result/value;
   }
   return result;
  }
  function sum(){
   let result=product();
   while(['+','-'].includes(tokens[index])){
    const op=tokens[index++],value=product();
    result=op==='+'?result+value:result-value;
   }
   return result;
  }
  const result=sum();
  if(index!==tokens.length||(!Number.isFinite(result)&&!(generator&&Number.isNaN(result))))
   throw Error('Invalid expression: '+input);
  return result;
 }
 // Preserve the roles, range values and expression polarity of saved DC pages.
 function migrateDcPreset(dc,legacyProject=false){
  if(dc.preset===undefined)dc.preset='optimized';
  if(dc.strategy){
   if(dc.strategy.integrationPreset===undefined)dc.strategy.integrationPreset=dc.strategy.integration?.trim()?'legacy':'normal';
   if(dc.strategy.hold===undefined)dc.strategy.hold='';
   // New DC plans continue by default. An existing .106 Stop must remain
   // Stop, whether it was chosen or was the effective default at the time.
   const {limitPolicy:policy,onLimit}=dc.strategy;
   const legacy=policy===undefined&&(legacyProject||
    !Object.hasOwn(dc.strategy,'directionP')&&!Object.hasOwn(dc.strategy,'markCompliance'));
   if(legacy&&onLimit==='skip')dc.strategy.limitPolicy='legacy-review';
   else if(policy!==3&&policy!=='legacy-review'){
    dc.strategy.onLimit=((legacy||policy===2)&&onLimit==='stop')||
     (legacy&&onLimit===undefined)?'stop':'skip';
    dc.strategy.limitPolicy=3;
   }
   if(dc.strategy.direction===undefined)dc.strategy.direction='forward';
   if(dc.strategy.directionP===undefined)dc.strategy.directionP='forward';
   if(dc.strategy.markCompliance===undefined)dc.strategy.markCompliance=false;
  }
  for(const terminal of Object.values(dc.terminals||{}))
   if(Array.isArray(terminal?.segments))
    for(const segment of terminal.segments)
     if(segment&&segment.range===undefined)segment.range='auto';
 }
 function validateDcShape(dc){
  const text=(value,max=256)=>typeof value==='string'&&value.length<=max;
  const validRange=value=>value==='auto'||/^[0-9]+(?:\.[0-9]+)?(?:e[+-]?\d+)?$/i.test(value);
  if(!dc||!DC_PRESETS.includes(dc.preset)||!validDcBody(dc.bodyResource)||!text(dc.group,64)||!['NMOS','PMOS','Other'].includes(dc.polarity)||
     !['GND','D','G','S','B'].includes(dc.reference)||!text(dc.referenceV)||!text(dc.outputs,128)||
     !Array.isArray(dc.specIds)||dc.specIds.length>100||new Set(dc.specIds).size!==dc.specIds.length||
     !dc.target||!['formula','x','y','h','p'].every(key=>text(dc.target[key],key==='formula'?4096:256))||
     !dc.strategy||!['global','local'].includes(dc.strategy.mode)||
     !['fast','normal','quiet','legacy'].includes(dc.strategy.integrationPreset??(dc.strategy.integration?.trim()?'legacy':'normal'))||!text(dc.strategy.integration)||!text(dc.strategy.delay)||!text(dc.strategy.hold)||
     !['skip','stop'].includes(dc.strategy.onLimit)||!SWEEP_DIRECTIONS.includes(dc.strategy.direction)||
     !SWEEP_DIRECTIONS.includes(dc.strategy.directionP)||typeof dc.strategy.markCompliance!=='boolean')
   throw Error('Invalid DC test parameters');
  for(const key of ['D','G','S','B']){
   const row=dc.terminals?.[key];
   if(!row||!['voltage','current'].includes(row.mode)||!['CONDITION','X','P'].includes(row.role)||
      !['GND','D','G','S','B'].includes(row.ref)||!text(row.limitI)||!text(row.limitV)||
      !Array.isArray(row.segments)||!row.segments.length||row.segments.length>16||
      !row.segments.every(seg=>seg&&Object.hasOwn(DC_METHODS,seg.method)&&
       ['value','start','stop','step','points','list','formula'].every(field=>text(seg[field],field==='list'?2048:256))&&
       text(seg.range,32)&&validRange(seg.range))||
      (row.minimumRangeA!==undefined&&(!text(row.minimumRangeA,32)||!validRange(row.minimumRangeA))))
    throw Error('Invalid DC terminal: '+key);
  }
 }
 function dcSummary(p,dc=p.dc){
  validateDcShape(dc);
  const terminals=dcTerminals(p,dc),byKey=new Map(terminals.map(t=>[t.logical,t]));
  if(new Set(terminals.map(t=>t.resource)).size!==terminals.length)
   invalidField('bodyResource','Assign a different resource to the DC body terminal');
  const smus=terminals.filter(t=>t.resource!=='GNDU');
  const assigned=role=>smus.filter(t=>dc.terminals[t.logical].role===role);
  if(assigned('X').length!==1||assigned('P').length>1)
   invalidField('roles','Select exactly one Xsweep and at most one Psweep on mapped SMUs');
  const outer=assigned('P').length===1;
  const reference=dc.reference,referenceRow=dc.terminals[reference];
  const grounded=reference==='GND'||byKey.get(reference)?.resource==='GNDU';
  if(!grounded&&(!byKey.has(reference)||referenceRow.mode!=='voltage'||
     referenceRow.role!=='CONDITION'||referenceRow.ref!=='GND'))
   invalidField('reference','Ref Node must be GND or a mapped voltage Condition with Ref set to GND');
  const variables=Object.fromEntries(p.variables.map(row=>[row.name,Number(row.value)]));
  const value=(raw,options)=>dcExpression(raw,variables,dc.polarity,options);
  const referenceV=grounded?0:atField('referenceV',()=>value(dc.referenceV));
  if(Math.abs(referenceV)>210)invalidField('referenceV','Ref Node exceeds the SMU voltage envelope');
  const outputs=dc.outputs.trim().split(/[\s,]+/);
  if(outputs.some(out=>!dcOutputs(p,dc).includes(out))||new Set(outputs).size!==outputs.length)
   invalidField('outputs','Outputs must be distinct measured signals on mapped SMUs');
  for(const {logical} of smus){
   const row=dc.terminals[logical],current=row.mode==='current';
   let ref=row.ref;
   const visited=new Set([logical]);
   while(ref!=='GND'){
    if(visited.has(ref)||!byKey.has(ref)||
       (byKey.get(ref).resource!=='GNDU'&&dc.terminals[ref].mode!=='voltage'))
     invalidField(logical+'.ref',logical+' 的参考端必须经由已映射的电压源端子回到 GND，且不能循环引用');
    visited.add(ref);
    ref=byKey.get(ref).resource==='GNDU'?'GND':dc.terminals[ref].ref;
   }
   if(current&&row.ref!=='GND')invalidField(logical+'.ref',logical+' 为电流源时参考端必须为 GND');
   const compliance=Number(current?row.limitV:row.limitI);
   for(const [key,max] of [['limitI',1.05],['limitV',210]]){
    const limit=row[key],field=logical+'.'+key;
    if(limit.trim()&&(atField(field,()=>numeric(limit,logical+' limit'))<=0||Number(limit)>max))
     invalidField(field,logical+' limit exceeds the SMU planning envelope');
   }
   if(!compliance)invalidField(logical+'.'+(current?'limitV':'limitI'),
    logical+' requires a positive '+(current?'voltage':'current')+' limit');
   if(row.role==='CONDITION'&&row.segments.length!==1)
    invalidField(logical+'.role',logical+' Condition requires one segment');
   if(row.segments.some(seg=>seg.method!==row.segments[0].method))
    invalidField(logical+'.method',logical+' requires a single method shared by all segments');
   for(const [index,seg] of row.segments.entries()){
    const field=key=>logical+'.segments.'+index+'.'+key;
    const input=(key,options)=>atField(field(key),()=>value(seg[key],options));
    if(!dcMethods(row.role).includes(seg.method))invalidField(logical+'.method',logical+' has an invalid method for its role');
    if(dc.preset==='point-by-point'&&seg.range!=='auto'){
     const range=atField(field('range'),()=>numeric(seg.range,logical+' range'));
     if(range<=0||range>(current?200:1))
      invalidField(field('range'),logical+' measurement range is outside the SMU planning envelope');
    }
    let values,keys=[];
    if(logical===reference)values=[referenceV];
    else if(seg.method==='constant'){values=[input('value')];keys=['value'];}
    else if(seg.method==='generator'){
     const generated=input('formula',{generator:true,outer});
     if(Number.isNaN(generated))continue;
     values=[generated];keys=['formula'];
    }
    else if(seg.method==='list'){
     values=atField(field('list'),()=>seg.list.split(/[,\n]/).map(item=>value(item)));
     keys=values.map(()=> 'list');
    }
    else{
     const start=input('start'),stop=input('stop');
     values=[start,stop];
     keys=['start','stop'];
     if(seg.method==='step'){
      const step=input('step');
      if(start===stop||Math.sign(stop-start)!==Math.sign(step)||Math.abs((stop-start)/step)>4095)
       invalidField(field('step'),logical+' requires a step toward Stop and no more than 4096 planned points');
     }else{
      const points=atField(field('points'),()=>positiveInt(input('points'),4096,logical+' Points'));
      if(points<2||start===stop||(seg.method==='log'&&(start===0||Math.sign(start)!==Math.sign(stop))))
       invalidField(field(points<2?'points':'stop'),
        logical+' requires distinct endpoints and at least two points; log endpoints must share a nonzero sign');
     }
    }
    const outside=values.findIndex(level=>Math.abs(level)>(current?1.05:210)||
     (Math.abs(level)>(current?0.105:21)&&compliance>(current?21:0.105)));
    if(outside>=0)invalidField(keys[outside]?field(keys[outside]):'referenceV',
     logical+' source or compliance exceeds the SMU planning envelope');
   }
  }
  if(dc.strategy.hold.trim()){
   const hold=atField('hold',()=>numeric(dc.strategy.hold,'Hold time'));
   if(hold<0||hold>655.3)invalidField('hold','Hold time must be between 0 and 655.3 s');
  }
  if(dc.strategy.mode==='local'){
   for(const key of ['integration','delay']){
    const raw=dc.strategy[key].trim();
    if(raw&&(atField(key,()=>numeric(raw,key))<0||(key==='integration'&&Number(raw)===0)))
     invalidField(key,'Enter a positive integration time and a nonnegative delay, or leave them blank for Default');
   }
  }
  return {x:assigned('X')[0].logical,p:assigned('P')[0]?.logical||null,outputs,preset:dc.preset};
 }

 const initial=()=>({schema:1,sequence:ROUTINE_DEFAULTS.length,activeId:'page-1',smuIntegration:'medium',
  activeDeviceId:'device-1',devices:[{id:'device-1',name:'MOSFET'}],
  activeRoutineId:'routine-1',
  routines:[{id:'routine-1',deviceId:'device-1',name:'测试流程 1'}],
  specs:[],pages:ROUTINE_DEFAULTS.map((kind,index)=>page(kind,'page-'+(index+1))),ui:{graphs:{count:2,
   kinds:['iv','transfer','it','raw'],sources:['','','','']}}});
 function validate(state){
  if(state?.schema!==1||!Array.isArray(state.pages)||!state.pages.length||
     state.pages.length>128||!Number.isSafeInteger(state.sequence)||state.sequence<1)
   throw Error('Invalid DKTS project state');
  state=clone(state);
  state.smuIntegration??='medium';
  if(!['short','medium','long'].includes(state.smuIntegration))throw Error('Select a global SMU integration preset');
  // Schema-1 snapshots predate Device ownership. Migrate in a cloned state
  // only; never change an already persisted project while merely validating.
  if(!Array.isArray(state.devices))
   state.devices=[{id:'device-1',name:'MOSFET'}];
  if(!state.devices.length||state.devices.length>100)
   throw Error('Invalid Device count');
  const deviceIds=new Set();
  for(const device of state.devices){
   if(!/^device-[A-Za-z0-9-]+$/.test(device?.id||'')||
      deviceIds.has(device.id)||typeof device.name!=='string'||
      !device.name.trim()||device.name.length>64)
    throw Error('Invalid Device');
   deviceIds.add(device.id);
  }
  if(!Array.isArray(state.routines)||!state.routines.length)
   state.routines=[{id:'routine-1',deviceId:state.devices[0].id,name:'测试流程 1'}];
  if(state.routines.length>100)throw Error('Too many Routines');
  const routineIds=new Set(),routineOwners=new Map();
  for(const routine of state.routines){
   if(!routine.deviceId)routine.deviceId=state.devices[0].id;
   if(!/^routine-[A-Za-z0-9-]+$/.test(routine?.id||'')||
      routineIds.has(routine.id)||typeof routine.name!=='string'||
      !routine.name.trim()||routine.name.length>64||
      !deviceIds.has(routine.deviceId))throw Error('Invalid Routine or Device ownership');
   routine.loops=String(positiveInt(routine.loops??'1',10000,'Routine loops'));
   routineIds.add(routine.id);
   routineOwners.set(routine.id,routine.deviceId);
  }
  if(!Array.isArray(state.specs))state.specs=[];
  if(state.specs.length>100)throw Error('Too many Specs');
  // Legacy inert labels are preserved and validated when opening old projects.
  // No editor or execution path creates or consumes them as test settings.
  const specIds=new Set(),specOwners=new Map();
  for(const spec of state.specs){
   if(!spec.deviceId)spec.deviceId=state.devices[0].id;
   if(!/^spec-[A-Za-z0-9-]+$/.test(spec?.id||'')||
      specIds.has(spec.id)||typeof spec.name!=='string'||
      !spec.name.trim()||spec.name.length>64||
      !deviceIds.has(spec.deviceId))throw Error('Invalid Spec or Device ownership');
   specIds.add(spec.id);
   specOwners.set(spec.id,spec.deviceId);
  }
  const ids=new Set();
  const legacyProject=state.pages.some(page=>page?.kind==='time'&&isLegacyNativeTime(page.timing));
  const legacyMapping=state.portMapping===undefined;
  if(!legacyMapping&&(!state.portMapping||Object.keys(state.portMapping).length!==4||
     logicalsList.some(logical=>!validResource(state.portMapping[logical]))))
   throw Error('Invalid project port mapping');
  if(!legacyMapping&&state.portMapping.B==='None'){
   const assignments=new Set(state.pages.map(p=>(p?.kind==='dc'?p.dc:p?.kind==='pulse'?p.ivAlternate:null)?.bodyResource)
    .filter(resource=>resource!=='None'&&validDcBody(resource)));
   if(assignments.size===1){
    const [resource]=assignments;
    if(!['S','D','G'].some(key=>state.portMapping[key]===resource))state.portMapping.B=resource;
   }
  }
  for(const p of state.pages){
   if(!p.routineId)p.routineId=state.routines[0].id;
   if(!routineIds.has(p.routineId))throw Error('Page references an unknown Routine');
   if(p.associateSpecId===undefined)p.associateSpecId=null;
   if(p.associateSpecId!==null&&
      (!specIds.has(p.associateSpecId)||
       specOwners.get(p.associateSpecId)!==routineOwners.get(p.routineId)))
    throw Error('Page Spec must belong to the same Device');
   if(!/^page-[1-9]\d*$/.test(p?.id||'')||ids.has(p.id)||!KINDS.some(k=>k.id===p.kind)||
      !Array.isArray(p.terminals)||p.terminals.length!==4)throw Error('Invalid Page');
   ids.add(p.id);
   if(typeof p.name!=='string'||!p.name.trim()||p.name.length>64)
    throw Error('Invalid Page name');
   if(p.note===undefined)p.note='';
   if(typeof p.note!=='string'||p.note.length>512)throw Error('Invalid Page note');
   // UI planning metadata is never a hardware execution permission.
   if(!p.target)p.target={name:'Id',logical:'D',quantity:'Current',range:'auto'};
   if(typeof p.target.name!=='string'||!p.target.name.trim()||p.target.name.length>32)
    p.target.name='Id';
   if(!['D','G','S','B'].includes(p.target.logical)||
      !['Current','Voltage'].includes(p.target.quantity))throw Error('Invalid Target plan');
   if(!Array.isArray(p.targets)||!p.targets.length){
    p.targets=[{id:'target-1',name:p.target.name||'Id',logical:p.target.logical,
     quantity:p.target.quantity,range:p.target.range||'auto'}];
   }
   if(p.targets.length>16)throw Error('Too many measurement targets');
   const targetIds=new Set(),targetNames=new Set();
   for(const [index,target] of p.targets.entries()){
    if(!target||!/^target-[1-9][0-9]*$/.test(target.id||'')||targetIds.has(target.id)||
       typeof target.name!=='string'||! /^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(target.name)||
       targetNames.has(target.name)||!['D','G','S','B'].includes(target.logical)||
       !['Current','Voltage'].includes(target.quantity)||
       !(target.range==='auto'||/^(?:1e-[0-9]+|1e[0-9]+|[0-9]+(?:\.[0-9]+)?)$/.test(String(target.range))))
     throw Error('Invalid measurement target '+(index+1));
    targetIds.add(target.id);targetNames.add(target.name);
   }
   p.target={...p.targets[0]};
   if(!Array.isArray(p.variables))p.variables=[];
   if(p.variables.length>32)throw Error('Too many Page variables');
   const variableNames=new Set();
   for(const variable of p.variables){
    if(!/^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(variable?.name||'')||
       variableNames.has(variable.name))throw Error('Invalid or duplicate Page variable name');
    variableNames.add(variable.name);
    numeric(variable.value,'Page variable');
    if(typeof variable.unit!=='string'||variable.unit.length>12)
     throw Error('Invalid Page variable unit');
   }
   const resources=new Set(),roles=new Set(),logicals=new Set();
   for(const t of p.terminals){
    if(logicals.has(t.logical))throw Error('Duplicate logical terminal: '+t.logical);
    logicals.add(t.logical);
    if(!legacyMapping)t.resource=state.portMapping[t.logical];
    if(t.resource!=='None'){
     if(resources.has(t.resource))throw Error('Duplicate SMU assignment: '+t.resource);
     resources.add(t.resource);
     if(t.role!=='CONDITION'){
      if(roles.has(t.role))throw Error('Duplicate sweep role: '+t.role);
      roles.add(t.role);
     }
    }
    if(t.complianceMode===undefined)t.complianceMode='follow-range';
    if(!logicalsList.includes(t.logical)||!validResource(t.resource)||
       !['voltage','current'].includes(t.sourceMode)||!['CONDITION','X','P'].includes(t.role)||
       !['auto','minimum','limited-auto','fixed'].includes(t.rangeMode)||
       !['follow-range','custom'].includes(t.complianceMode)||
       (['minimum','limited-auto'].includes(t.rangeMode)&&t.sourceMode!=='voltage'))
     throw Error('Invalid port mapping');
    const numeric=/^[+-]?(?:[0-9]+[.]?[0-9]*|[.][0-9]+)(?:[eE][+-]?[0-9]+)?$/;
    for(const key of ['bias','start','stop','step','compliance','rangeValue']){
     const raw=String(t[key]??'').trim();
     if(!numeric.test(raw)||!Number.isFinite(Number(raw)))
      throw Error('Invalid numeric input: '+t.logical+'.'+key);
    }
    const magnitude=Math.max(Math.abs(Number(t.bias)),Math.abs(Number(t.start)),Math.abs(Number(t.stop)));
    const compliance=Number(t.compliance),range=Number(t.rangeValue);
    if(compliance<=0||Number(t.step)===0||range<=0)throw Error('Invalid limit/step/range');
    // Overall theoretical envelope across SMUs: this is NOT per-model
    // authorization. Exact attached module/preamp check remains mandatory.
    const sourceMax=t.sourceMode==='voltage'?210:1.05;
    const complianceMax=t.sourceMode==='voltage'?1.05:210;
    if(magnitude>sourceMax||compliance>complianceMax)
     throw Error('HARDWARE_ENVELOPE: source/compliance exceeds 4200A SMU maximum');
    if((t.sourceMode==='voltage'&&magnitude>21&&compliance>0.105)||
       (t.sourceMode==='current'&&magnitude>0.105&&compliance>21))
     throw Error('HARDWARE_POWER_ENVELOPE: high voltage and high current cannot coexist');
    if(t.rangeMode!=='auto'&&range>complianceMax)
     throw Error('HARDWARE_RANGE_ENVELOPE: measurement range exceeds theoretical limit');
   }
   validateSweep(p);
   if(p.ivAlternate!==undefined){
    if(p.kind==='dc'){
     p.ivAlternate=timingSettings('pulse',p.ivAlternate);
     timedSummary('pulse',p.ivAlternate);
    }else if(p.kind==='pulse'){
     if(p.ivAlternate&&typeof p.ivAlternate==='object')migrateDcPreset(p.ivAlternate,legacyProject);
     validateDcShape(p.ivAlternate);
     if(p.ivAlternate.specIds.some(id=>specOwners.get(id)!==routineOwners.get(p.routineId)))
      throw Error('DC Spec must belong to the same Device');
    }else delete p.ivAlternate;
   }
   if(p.pulseAlternate!==undefined){
    if(['dc','pulse'].includes(p.kind)&&p.pulseAlternate&&typeof p.pulseAlternate==='object'){
     p.pulseAlternate=timingSettings('pulse',p.pulseAlternate);
     timedSummary('pulse',p.pulseAlternate);
    }else delete p.pulseAlternate;
   }
   // R-20261209-028: DC (Optimized) and DC Point By Point are separate tests; the one not shown keeps
   // its own settings here.
   if(p.dcAlternate!==undefined){
    if(['dc','pulse'].includes(p.kind)&&p.dcAlternate&&typeof p.dcAlternate==='object'){
     migrateDcPreset(p.dcAlternate,legacyProject);normalizeDcRefs(p.dcAlternate);validateDcShape(p.dcAlternate);
     if(p.dcAlternate.specIds.some(id=>specOwners.get(id)!==routineOwners.get(p.routineId)))
      throw Error('DC Spec must belong to the same Device');
    }else delete p.dcAlternate;
   }
   // A dual-gate kind only names a template; a saved page with it is a plain DC test.
   if(DC_KIND_PRESETS.includes(p.kind)){p.template??=p.kind;p.kind='dc';p.testType='DC';}
   if(p.kind==='dc'){
    if(p.dc===undefined){
     p.dc=defaultDc(p);
     if(legacyProject&&!p.template)p.dc.strategy.onLimit='stop';
    }else if(p.dc&&typeof p.dc==='object'){migrateDcPreset(p.dc,legacyProject);normalizeDcRefs(p.dc);}
    validateDcShape(p.dc);
    if(p.dc.specIds.some(id=>specOwners.get(id)!==routineOwners.get(p.routineId)))
     throw Error('DC Spec must belong to the same Device');
   }
   // R-20261212-010: only a DC page made as a stress–measure test carries its stress settings.
   if(p.kind==='dc'&&STRESS_TEMPLATES.includes(p.template)){p.stress=normalizeStress(p.stress,p.template);p.testType='Stress';}
   else delete p.stress;
   // R-20261211-010: a plan-only PUND page becomes the executable PUND waveform.
   if(WAVEFORM_PRESETS[p.kind]){const preset=WAVEFORM_PRESETS[p.kind];p.template??=p.kind;p.kind='pulse';p.testType='Pulse';p.timing=preset.timing();delete p.dc;delete p.sweep;}
   if(p.kind==='arb'){
    p.template??='arb';
    p.kind='pulse';
    p.timing={...p.timing,testMode:p.timing?.testMode??(p.timing?.arb?'sequence':'bias-steps'),
     biasSteps:p.timing?.biasSteps??defaultBiasSteps()};
   }
   if(p.kind==='pulse'&&p.timing?.testMode==='bias-steps'){
    p.kind='time';
    p.testType='IVT';
    p.template='time';
    p.timing={mode:TIME_PMU_MODE,pmu:p.timing};
   }
   if(p.template===MIXED_TIMELINE||p.kind===MIXED_TIMELINE)invalidField('template','联合时序菜单不是执行类型；缺少已保存的实际时序。');
   // TIMELINE_PAIR is a stored form of the pulse timing test, never offered as a test of its own.
   if(p.template===TIMELINE_PAIR&&!(p.timeline&&p.timing?.steps))delete p.template;
   if(!p.template||p.template!==TIMELINE_PAIR&&!KINDS.some(kind=>kind.id===p.template))p.template=templateOf(p);
   routeTimeline(p);
   if(p.template==='smu-list-pulse'){
    if(p.kind!=='time')invalidField('kind','多 SMU 主从列表脉冲必须是时间测试');
    if(p.timing?.listTable===true&&smuListMembers(p).length)smuListPulseSelection(p.timing,p);else smuListPulseSelection({...p.timing,listTable:undefined});
   }else if(p.kind==='time'&&p.timing?.listEngine!==undefined)
    invalidField('listEngine','列表引擎只能用于多 SMU 主从列表脉冲');
   if(TIMED_DEFAULTS[p.kind]&&!(p.kind==='time'&&isLegacyNativeTime(p.timing))){
    p.timing=timingSettings(p.kind,p.timing);
    if(p.kind==='pulse'&&p.timing.steps)syncSteps(p);
    // Older projects may contain a finite but oversized linear sampling grid.
    // Let them reopen for repair. A changed plan still has to pass the current limit.
    timedSummary(p.kind,p.timing,{allowLegacySampleGrid:true,...(p.kind==='time'?smuTimedContext(p):{})});
   }
  }
  // UI plot layout is canonical project state and survives Core workspace reopening.
  if(!state.ui||typeof state.ui!=='object')state.ui={};
  if(!state.ui.graphs)state.ui.graphs=initial().ui.graphs;
  const graphs=state.ui.graphs;
  if(![1,2,4].includes(Number(graphs.count))||!Array.isArray(graphs.kinds)||
     graphs.kinds.length!==4||!Array.isArray(graphs.sources)||graphs.sources.length!==4)
   throw Error('Invalid persisted plot window state');
  if(graphs.kinds.some(kind=>!isPlotKind(kind))||
     graphs.sources.some(id=>typeof id!=='string'||id.length>MAX_PLOT_SOURCE))
   throw Error('Invalid plot selection');
  if(!ids.has(state.activeId))throw Error('Active Page missing');
  if(legacyMapping){
   state.portMapping=mappingOf(state.pages.find(p=>p.id===state.activeId).terminals);
   for(const p of state.pages){
    const original=mappingOf(p.terminals);
    if(logicalsList.some(logical=>original[logical]!==state.portMapping[logical]))
     p.previousPortMapping=original;
   }
   return validate(state);
  }
  const scoped=state.ui.scopedGraphs||{};
  state.ui.scopedGraphs=Object.fromEntries(Object.entries(scoped).filter(([id,graph])=>
   (ids.has(id)||routineIds.has(id))&&graph&&[1,2,4].includes(Number(graph.count))&&
   Array.isArray(graph.kinds)&&graph.kinds.length===4&&graph.kinds.every(isPlotKind)&&
   Array.isArray(graph.sources)&&graph.sources.length===4&&graph.sources.every(id=>typeof id==='string'&&id.length<=MAX_PLOT_SOURCE)));
  state.activeRoutineId=state.pages.find(p=>p.id===state.activeId).routineId;
  state.activeDeviceId=routineOwners.get(state.activeRoutineId);
  return state;
 }
 // The legacy transfer/output sweep pages only run through KXCI user mode,
 // which is closed for output and unavailable behind RPMs. The library
 // entries therefore create native (Optimized) DC tests preset as transfer or
 // output characteristics; low default levels stay within 1 V.
 const transferPreset=dc=>{
  Object.assign(dc.terminals.G,{role:'X'});Object.assign(dc.terminals.G.segments[0],{method:'step',start:'0',stop:'1',step:'0.1'});
  Object.assign(dc.terminals.D,{role:'CONDITION'});Object.assign(dc.terminals.D.segments[0],{method:'constant',value:'0.1'});
 };
 // R-20261212-010: stress–measure. The page is a DC test (the measurement) with page.stress: the stress bias
 // held on S, D and G between measurements, and the cumulative stress times at which it measures.
 // The stress runs on the SMU time-bias module (whole ms, ≤3600 s a segment, ≤64 segments, B not driven).
 const STRESS_TEMPLATES=Object.freeze(['stress','bti','hci']);
 const STRESS_TERMINALS=Object.freeze(['S','D','G']);
 const STRESS_DEFAULTS=Object.freeze({bias:Object.freeze({S:'0',D:'0',G:'1'}),limitA:'1E-3',firstS:'1',lastS:'1000',points:'7',
  spacing:'log',initial:'on',monitor:'G',monitorPoints:'20'});
 const STRESS_PRESETS=Object.freeze({stress:{},bti:{bias:{S:'0',D:'0',G:'-2'},monitor:'G'},hci:{bias:{S:'0',D:'2',G:'1.5'},monitor:'D'}});
 const STRESS_MAX_SEGMENT_MS=3600000,STRESS_MAX_STAGES=64;
 function stressDefaults(template){
  const preset=STRESS_PRESETS[template]||{};
  return {...clone(STRESS_DEFAULTS),...clone(preset),bias:{...STRESS_DEFAULTS.bias,...(preset.bias||{})}};
 }
 function normalizeStress(raw,template){
  const base=stressDefaults(template),value=raw&&typeof raw==='object'?raw:{};
  const text=(v,fallback)=>v===undefined||v===null?fallback:String(v);
  const out={};
  for(const key of Object.keys(base))if(key!=='bias')out[key]=text(value[key],base[key]);
  out.bias=Object.fromEntries(STRESS_TERMINALS.map(key=>[key,text(value.bias?.[key],base.bias[key])]));
  if(!['log','linear'].includes(out.spacing))out.spacing='log';
  if(!['on','off'].includes(out.initial))out.initial='on';
  if(!STRESS_TERMINALS.includes(out.monitor))out.monitor=base.monitor;
  return out;
 }
 // The measurement times (cumulative stress, s) and the stress before each one (whole ms).
 function stressSchedule(stress){
  const first=atField('firstS',()=>numeric(stress.firstS,'First stress time')),last=atField('lastS',()=>numeric(stress.lastS,'Last stress time'));
  const points=atField('points',()=>positiveInt(stress.points,STRESS_MAX_STAGES,'Measurements'));
  if(!(first>=0.01))invalidField('firstS','First stress time must be at least 0.01 s');
  if(!(last>=first))invalidField('lastS','Last stress time must not be shorter than the first');
  if(points<1)invalidField('points','Use 1–'+STRESS_MAX_STAGES+' measurements');
  if(last*1000/STRESS_MAX_SEGMENT_MS>STRESS_MAX_STAGES)invalidField('lastS','Total stress is limited to '+STRESS_MAX_STAGES+' h');
  for(const key of STRESS_TERMINALS)atField('bias.'+key,()=>numeric(stress.bias?.[key],key+' stress bias'));
  const limit=atField('limitA',()=>numeric(stress.limitA,'Stress compliance'));
  if(!(limit>0&&limit<=0.1))invalidField('limitA','Stress compliance must be above 0 and at most 0.1 A');
  const monitorPoints=atField('monitorPoints',()=>positiveInt(stress.monitorPoints,4096,'Readings per stress'));
  if(monitorPoints<1)invalidField('monitorPoints','Use at least one reading per stress');
  const at=i=>points===1?last:stress.spacing==='linear'?first+(last-first)*i/(points-1):first*Math.pow(last/first,i/(points-1));
  const cumulativeMs=[];
  for(let i=0;i<points;i++){
   const ms=Math.max(Math.round(at(i)*1000),(cumulativeMs.at(-1)??0)+10);
   cumulativeMs.push(ms);
  }
  if(cumulativeMs.at(-1)>Math.round(last*1000)+10*points)invalidField('points','Too many measurements for this stress time; use fewer points');
  const steps=cumulativeMs.map((ms,i)=>{
   const durationMs=ms-(i?cumulativeMs[i-1]:0),parts=Math.ceil(durationMs/STRESS_MAX_SEGMENT_MS);
   return {index:i+1,durationMs,cumulativeS:ms/1000,segments:parts,sampleStepMs:Math.max(1,Math.floor(durationMs/monitorPoints))};
  });
  if(steps.some(step=>step.segments>STRESS_MAX_STAGES))invalidField('lastS','One stress step is limited to '+STRESS_MAX_STAGES+' h');
  return {initial:stress.initial==='on',steps,totalS:cumulativeMs.at(-1)/1000,limitA:limit,monitorPoints};
 }
 // One stress step as an SMU time-bias plan: the stress bias held for the step, read on the monitor terminal.
 // A step longer than 3600 s is cut into equal whole-millisecond segments at the same bias.
 function stressStageTiming(stress,step){
  const parts=step.segments,base=Math.floor(step.durationMs/parts),extra=step.durationMs-base*parts;
  const bias={...timeTerminalDefaults('0'),...Object.fromEntries(STRESS_TERMINALS.map(key=>[key,String(stress.bias[key])]))};
  const segments=Array.from({length:parts},(_,i)=>({durationS:String((base+(i<extra?1:0))/1000),bias:{...bias},currentBias:timeTerminalDefaults('0')}));
  return {...clone(TIMED_DEFAULTS.time),mode:SMU_TIMED_MODE,reference:'',sourceModes:timeTerminalDefaults('voltage'),
   segments,sampleStepS:String(step.sampleStepMs/1000),cycles:'1',integrationPreset:'instrument',
   events:[{terminal:stress.monitor,quantity:'Current',startS:'0',intervalS:String(step.sampleStepMs/1000),averageS:'0',points:'1'}]};
 }
 // The schedule, plus what the wiring allows: the stress drives only S, D and G mapped to SMUs and reads one of them.
 function stressCheck(page,stress=page.stress){
  const schedule=stressSchedule(stress);
  const resource=key=>page.terminals.find(term=>term.logical===key)?.resource||'None';
  if(!/^SMU[1-8]$/.test(resource(stress.monitor)))invalidField('monitor','The monitored terminal must be an SMU');
  for(const key of STRESS_TERMINALS)if(!/^SMU[1-8]$/.test(resource(key))&&Number(stress.bias[key])!==0)
   invalidField('bias.'+key,'Stress bias needs an SMU on '+key);
  return schedule;
 }
 function editStress(s,pageId,stress){
  s=validate(s);
  const page=s.pages.find(p=>p.id===pageId);
  if(!page?.stress)throw Error('Select a stress–measure test');
  page.stress=normalizeStress(stress,templateOf(page));
  return validate(s);
 }
 const DC_TEMPLATE_PRESETS=Object.freeze({
  stress:transferPreset,bti:transferPreset,hci:transferPreset,
  transfer:dc=>{
   Object.assign(dc.terminals.G,{role:'X'});Object.assign(dc.terminals.G.segments[0],{method:'step',start:'0',stop:'1',step:'0.1'});
   Object.assign(dc.terminals.D,{role:'CONDITION'});Object.assign(dc.terminals.D.segments[0],{method:'constant',value:'0.1'});
  },
  output:dc=>{
   Object.assign(dc.terminals.D,{role:'X'});Object.assign(dc.terminals.D.segments[0],{method:'step',start:'0',stop:'1',step:'0.1'});
   Object.assign(dc.terminals.G,{role:'P'});Object.assign(dc.terminals.G.segments[0],{method:'step',start:'0',stop:'1',step:'0.5'});
  },
  // R-20261211-011: dual gate. G is the top gate, B (body) the bottom/back gate, D at 0.1 V, S on GNDU.
  // Both gates are limited to 1 µA so a leaky dielectric stops the step instead of breaking down.
  dualgate:dc=>dualGate(dc,b=>{Object.assign(b,{role:'P'});Object.assign(b.segments[0],{method:'step',start:'-10',stop:'10',step:'5'});}),
  'dualgate-sync':dc=>dualGate(dc,b=>{Object.assign(b,{role:'CONDITION'});Object.assign(b.segments[0],{method:'generator',formula:'getx()'});})
 });
 function dualGate(dc,backGate){
  for(const key of ['G','B'])Object.assign(dc.terminals[key],{mode:'voltage',limitI:'1e-6'});
  Object.assign(dc.terminals.G,{role:'X'});Object.assign(dc.terminals.G.segments[0],{method:'step',start:'-2',stop:'2',step:'0.05'});
  Object.assign(dc.terminals.D,{role:'CONDITION'});Object.assign(dc.terminals.D.segments[0],{method:'constant',value:'0.1'});
  backGate(dc.terminals.B);
  dc.outputs='Id, Ig, Ib';
 }
 const DUAL_GATE_KINDS=Object.freeze(['dualgate','dualgate-sync']);
 // Kinds that are DC tests with preset terminals (R-20261211-011). A stress–measure test measures with the
 // transfer sweep (R-20261212-010).
 const DC_KIND_PRESETS=Object.freeze([...DUAL_GATE_KINDS,...STRESS_TEMPLATES]);
 // The back gate needs an SMU: keep the project's body SMU, else the first SMU the other terminals leave free.
 function dualGateBody(s){
  const taken=new Set(['S','D','G'].map(key=>s.portMapping[key]));
  if(/^SMU[1-9]$/.test(s.portMapping.B||''))return s;
  const free=['SMU3','SMU4','SMU1','SMU2','SMU5','SMU6','SMU7','SMU8','SMU9'].find(r=>!taken.has(r));
  return free?editDcBody(s,free):s;
 }
 function add(s,kind,routineId){
  s=validate(s);const id='page-'+(s.sequence+1);
  const target=routineId||s.activeRoutineId;
  if(!s.routines.some(r=>r.id===target))throw Error('Unknown Routine');
  const joined=kind===MIXED_TIMELINE;
  // Ports are shared by the project, so the new test starts in the form they allow.
  const ports=s.pages[0]?.terminals;
  if(joined)kind=timelineRoute({terminals:ports}).route==='smu'?TIMELINE_SMU:MIXED_ROUTES['after-group'];
  const preset=DC_TEMPLATE_PRESETS[kind];
  s.sequence++;s.pages.push(page(preset?'dc':WAVEFORM_PRESETS[kind]||kind==='arb'?'pulse':kind==='smu-list-pulse'?'time':kind,id,target));
  if(preset)s.pages.at(-1).name=KINDS.find(x=>x.id===kind).label;
  if(WAVEFORM_PRESETS[kind])Object.assign(s.pages.at(-1),{name:KINDS.find(x=>x.id===kind).label,timing:WAVEFORM_PRESETS[kind].timing()});
  if(joined||kind===TIMELINE_SMU){delete s.pages.at(-1).name;seedTimeline(s.pages.at(-1),ports);}
  if(kind==='retention')s.pages.at(-1).timing={...clone(TIMED_DEFAULTS.retention),readType:'scheduled',windowS:'0.2'};
  if(kind==='arb')Object.assign(s.pages.at(-1),{name:'任意波形',timing:arbParentTiming()});
  // R-20261212-006: a new PMU test opens on a 10 mA current range that every 4225-PMU voltage range offers.
  {const created=s.pages.at(-1);
   if(created.kind==='pulse'){
    created.timing??=clone(TIMED_DEFAULTS.pulse);
    if(!created.timing.currentRangeA)created.timing.currentRangeA='0.01';
   }}
  // R-20261201-015: a new page never repeats an existing name in its routine.
  {const created=s.pages.at(-1),taken=new Set(s.pages.filter(p=>p!==created&&p.routineId===target).map(p=>p.name));
   if(taken.has(created.name)){let n=2;while(taken.has(created.name+' '+n))n++;created.name=created.name+' '+n;}}
  s.pages.at(-1).template=kind;
  s.activeId=id;s.activeRoutineId=target;s=validate(s);
  if(preset){
   if(DUAL_GATE_KINDS.includes(kind))s=dualGateBody(s);
   preset(s.pages.find(x=>x.id===id).dc);
   fillTemplateTypes(s.pages.find(x=>x.id===id),kind);
   // A transfer test reads against gate voltage: open on the transfer view.
   if(kind==='transfer'||DUAL_GATE_KINDS.includes(kind)||STRESS_TEMPLATES.includes(kind))s.ui.scopedGraphs={...s.ui.scopedGraphs,[id]:{primaryAxis:'auto',count:2,kinds:['transfer','iv','it','raw'],sources:['','','','']}};
   s=validate(s);
  }
  return s;
 }
 // R-20261212-007: the arbitrary-waveform parent's defaults. A derived template overrides only what is its own
 // (its waveform, or a smaller current range such as P–E); every other route starts from here.
 const ARB_DEFAULT_CURRENT_RANGE_A='0.01';
 function arbParentTiming(){
  const segments=arbFromLevelRows([
   {level:'1',edgeUs:'10',holdUs:'100',measure:'top'},{level:'0',edgeUs:'10',holdUs:'10',measure:'off'}
  ],'0');
  // A waveform needs a fixed current range: 10 mA exists on both voltage ranges, with or without an RPM.
  const timing={...clone(TIMED_DEFAULTS.pulse),testMode:'sequence',mode:'waveform',currentRangeA:ARB_DEFAULT_CURRENT_RANGE_A,
   arb:{blocks:[{loops:'1',segments}]}};
  const {arb,percent}=fitArbPulses(timing,pulseCapabilities().DEFAULT_PMU_EDGE_PERCENT,undefined,[{1:'100'}]);
  return {...timing,arbEdgeMode:'auto',arbEdgePercent:percent,arb};
 }
 const INTERLEAVE_DEFAULTS=Object.freeze({steps:'5',gateStartV:'0.1',gateStopV:'0.5',
  bodyStartV:'0.1',bodyStopV:'0.5',drainStartV:'0.1',drainStopV:'0.1',edgeUs:'10',holdUs:'1000',recoveryUs:'100',settleMs:'20'});
 function interleavePlan(timing){
  const values=timing.interleave;
  if(!values||timing.testMode!=='sequence'||timing.terminal!=='G'||timing.arbPartner?.terminal!=='B'||!timing.sequenceDrainBias)
   invalidField('interleave.steps','交错扫描需要 G、B 双 PMU 和独立漏极 SMU。');
  function field(key,min,max,integer=false){
   const raw=values[key],value=Number(raw);
   if(!String(raw??'').trim()||!Number.isFinite(value)||value<min||value>max||(integer&&!Number.isInteger(value)))
    invalidField('interleave.'+key,'交错扫描参数须在 '+min+' 至 '+max+' 之间。');
   return value;
  }
  const count=field('steps',1,128,true),edgeUs=field('edgeUs',0.1,1e6),
   holdUs=field('holdUs',1,1e6),recoveryUs=field('recoveryUs',0.1,1e6),settleMs=field('settleMs',0,60000,true);
  const axes=[['gate',Number(timing.rangeV)],['body',Number(timing.arbPartner.rangeV)],['drain',21]].map(([role,limit])=>{
   const start=field(role+'StartV',-limit,limit),stop=field(role+'StopV',-limit,limit);
   if(count===1&&start!==stop)invalidField('interleave.'+role+'StopV','只测一个点时，起点和终点必须相同。');
   return {start,stop};
  });
  const segment=(a,b,us,measure=false)=>({startV:String(a),stopV:String(b),durationUs:String(us),
   measure,measureStartUs:'0',measureStopUs:measure?String(us):'0'});
  const block=voltage=>({loops:'1',segments:[segment(0,voltage,edgeUs),segment(voltage,voltage,holdUs,true),
   segment(voltage,0,edgeUs),segment(0,0,recoveryUs)]});
  return Array.from({length:count},(_,i)=>{
   const [gateV,bodyV,drainV]=axes.map(({start,stop})=>i===0?start:i===count-1?stop:
    Number((start+(stop-start)*i/(count-1)).toPrecision(12)));
   return {index:i+1,gateV,bodyV,drainV,settleMs,gateBlock:block(gateV),bodyBlock:block(bodyV)};
  });
 }
 function hybridTiming(){
  const levels=[{level:'0.5',edgeUs:'10',holdUs:'1000',measure:'top'},
   {level:'0',edgeUs:'10',holdUs:'100',measure:'off'}];
  const block=rows=>({blocks:[{loops:'1',segments:arbFromLevelRows(rows,'0')}]});
  return {...clone(TIMED_DEFAULTS.pulse),terminal:'G',channel:'1',testMode:'sequence',mode:'waveform',rateHz:'100000',
   currentRangeA:'0.01',outputs:'Ig, Vg, Ib, Vb',arb:block(levels),
   sequenceDrainBias:{voltageV:'0.1',complianceA:'0.001',currentRangeA:'auto',postBurstDelayMs:'0'},
   arbPartner:{terminal:'B',channel:'2',rangeV:'10',loadOhms:'1000000',currentRangeA:'0.01',mode:'waveform',arb:block(levels)}};
 }
 function corunTiming(){
  const v=hybridTiming(),levels=[{level:'0.5',edgeUs:'10',holdUs:'250000',measure:'top'},{level:'0',edgeUs:'10',holdUs:'100',measure:'off'}];
  const block=()=>({blocks:[{loops:'1',segments:arbFromLevelRows(levels,'0')}]});
  return {...v,mode:'spot',rateHz:'1000',arb:block(),arbPartner:{...v.arbPartner,mode:'spot',arb:block()},
   sequenceDrainBias:{voltageV:'0.1',complianceA:'0.0001',currentRangeA:'0.001'},
   corun:{firstMs:'50',intervalMs:'50',pairs:'3',plc:'0.1',graceMs:'20'}};
 }
 // The module marks a read as missed once it starts later than due + graceMs. A start is always a little
 // late, so a zero tolerance rejects every read; 20 ms also covers one 15.6 ms Windows timer tick.
 const CORUN_MIN_GRACE_MS=20;
 // Steady SMU reading time measured on the 4200A 2026-12-08 (fixed range): 7.4 ms + 59.9 ms per PLC.
 const corunReadMs=plc=>7.4+59.9*Number(plc);
 // R-20261222-002: B is optional when D is read after the pulse. With B unassigned (or on GNDU) only the G
 // channel runs; the stored B levels stay. The read-during-pulse instrument module always drives two channels.
 function mixedSinglePmu(page){
  const body=page?.terminals?.find(row=>row.logical==='B')?.resource||'None';
  return ['pmu-smu-hybrid','pmu-smu-interleave'].includes(page?.template)&&['None','GNDU'].includes(body);
 }
 function mixedObject(input,keys,field){
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!keys.includes(k)))
   invalidField(field,'联合时序设置无效：'+field);
  return input;
 }
 const mixedBlocks=arb=>arb?.blocks??(arb?.segments?[arb]:[]);
 function checkEditedMixedTimeline(page){
  const t=page.timing,summary=timedSummary('pulse',t);
  if(page.template===TIMELINE_PAIR)return;
  if(t.sequenceDrainBias.preTriggerSnapshot)
   invalidField('sequenceDrainBias.preTriggerSnapshot','联合时序只能在该时序行指定的位置读取 D；触发前诊断快照属于双栅同步。');
  if(page.template===MIXED_ROUTES['after-point']){
   const cap=pulseCapabilities();
   for(const step of interleavePlan(t))cap.normalizeArbPair({...t,arb:{blocks:[step.gateBlock]},
    arbPartner:{...t.arbPartner,arb:{blocks:[step.bodyBlock]}}});
   return;
  }
  const a=summary.blocks||[summary],b=summary.partner.blocks||[summary.partner];
  const ticks=block=>block.segments.reduce((n,z)=>n+BigInt(z.durationTicks),0n)*BigInt(block.loops);
  if(a.length!==b.length||a.some((block,i)=>ticks(block)!==ticks(b[i])))
   invalidField('arb','G/B 对应组的时长必须一致。');
  if(page.template!==MIXED_ROUTES.during)return;
  const d=t.sequenceDrainBias,range=Number(d.currentRangeA),limit=Number(d.complianceA);
  if(!(range>=1e-12&&range<=.1&&limit>=range*.1*(1-1e-12)&&limit<=range))
   invalidField('sequenceDrainBias.currentRangeA','并行读取需要固定 SMU 电流量程；限流须在该量程的 10% 至 100% 内。');
  if(a.length!==1||a[0].loops!==b[0].loops||a[0].autoLoad||b[0].autoLoad||!a[0].loadOhms||!b[0].loadOhms||
     a[0].segments[0].startV!==0||b[0].segments[0].startV!==0||
     a[0].segments.at(-1).stopV!==0||b[0].segments.at(-1).stopV!==0)
   invalidField('arb','并行读取需要一组已知负载、从 0 V 开始并回到 0 V 的双通道序列。');
  const resource=role=>page.terminals.find(row=>row.logical===role)?.resource||'';
  const pmu=role=>/^PMU([1-4])-([12])$/.exec(resource(role));
  const g=pmu('G'),body=pmu('B');
  // Unmapped ports can be drafted offline. Once both are PMU, reject known
  // incompatible hardware; the live compiler verifies the actual inventory.
  if(t.channel===t.arbPartner.channel||g&&body&&(g[1]!==body[1]||g[2]===body[2]||
     g[2]!==t.channel||body[2]!==t.arbPartner.channel))
   invalidField('arbPartner.channel','并行读取需要同一卡的两个独立 PMU 通道；核对 G/B 通道设置。');
  const durationMs=summary.durationS*1000,c=t.corun,rate=200e6/Math.floor(200e6/summary.rateHz);
  const first=Number(c.firstMs),interval=Number(c.intervalMs),pairs=Number(c.pairs);
  // Match compileCorun: each nominal slot begins before the sequence ends.
  // A short slot may yield a late, partial or missed read; do not guess
  // conversion time or suppress the instrument's actual outcome.
  if(durationMs<1||durationMs>604800000||first+(pairs-1)*interval>=durationMs)
   invalidField('corun.firstMs','SMU 读取时点必须落在 G/B 波形结束之前。');
  for(const [i,block] of [a[0],b[0]].entries()){
   const waveform=(i?t.arbPartner.mode:t.mode)==='waveform';
   const cap=block.segments.reduce((n,z)=>n+(z.measure?(waveform?Math.ceil((z.stopTicks-z.startTicks)*rate/1e8)+2:1):0),0)*block.loops;
   if(!Number.isSafeInteger(cap)||cap<1||cap>3999)
    invalidField('rateHz','PMU 采集超出并行返回容量；请缩短采样窗口或降低采样率。');
  }
 }
 // R-20261222-003: one ordinary timing table for G/B on PMU and D on SMU. The user writes steps
 // (how long, which levels, what to read); this planner decides how the instrument has to run them.
 // Rules, in order:
 //  1. D read on a step where G or B is not 0 V is read during that step (co-run module, one waveform).
 //  2. D read only where G and B are 0 V splits the table there: PMU burst, outputs off, SMU read.
 //  3. A read is never moved to another step. If the instrument cannot do it, the step is named.
 // R-20261223-004. One table, one test. Which ports are assigned decides how it runs:
 //  smu      every used terminal has an SMU: the instrument timer steps the SMUs (kind time, TIMELINE_SMU).
 //  pmu-smu  G, or G and B, on one PMU card and D on an SMU: bursts or co-run (kind pulse, compileSteps).
 //  pmu      every pulsed terminal on one PMU card, at most two: one waveform (kind pulse, TIMELINE_PAIR).
 // The page is stored in the form it runs as; page.timeline marks the joined test and keeps the settings of the
 // forms not in use, so changing a port and back loses nothing.
 const timelinePort=(page,key)=>page?.terminals?.find(row=>row.logical===key)?.resource||'None';
 function timelineRoute(page){
  const on=(key,family)=>new RegExp('^'+family+'[1-9]').test(timelinePort(page,key));
  const pmu=['G','B','D'].filter(key=>on(key,'PMU')),smu=LIST_ORDER.filter(key=>on(key,'SMU'));
  const used=['G','B','D'].filter(key=>pmu.includes(key)||smu.includes(key));
  const bad=(key,message)=>({route:null,columns:used,field:'port.'+key,message});
  if(on('S','PMU'))return bad('S','S 不能接 PMU，请在上方接到 GNDU。');
  if(!pmu.length)return smu.length?{route:'smu',columns:smu}:bad('D','请在上方给要用的端分配端口。');
  if(timelinePort(page,'S')!=='GNDU')return bad('S','用 PMU 加脉冲时，S 要接 GNDU，请在上方修改。');
  if(pmu.length===3)return bad('D','一张 PMU 卡只有两路，G、B、D 不能同时接 PMU。请在上方把 D 接到 SMU。');
  const card=key=>/^PMU([1-9])/.exec(timelinePort(page,key))?.[1];
  if(pmu.length===2&&card(pmu[0])!==card(pmu[1]))return bad(pmu[1],pmu.join('、')+' 要接在同一张 PMU 卡的两路上，请在上方修改。');
  if(on('D','SMU')){
   if(on('B','SMU'))return bad('B','G 接 PMU、D 接 SMU 时，B 不能接 SMU。请在上方把 B 接到同一张 PMU 卡的另一路，或设为未分配。');
   if(!pmu.includes('G'))return bad('G','D 接 SMU 时，要加脉冲的端请接成 G。请在上方给 G 分配 PMU。');
   return {route:'pmu-smu',columns:[...pmu,'D']};
  }
  // Two channels to a card: the advice must fit the ones still free.
  if(smu.length)return bad(smu[0],pmu.join('、')+' 接 PMU 时，'+smu.join('、')+' 不能接 SMU。'+(pmu.length===2?'这张卡的两路已用完，请在上方把 '+smu[0]+' 设为未分配。':
   smu.length===2?'请在上方把其中一个接到同一张 PMU 卡，另一个设为未分配。':'请在上方把它接到同一张 PMU 卡，或设为未分配。'));
  return {route:'pmu',columns:pmu};
 }
 const timelineBase=()=>{const t=hybridTiming();return {...t,currentRangeA:t.currentRangeA||'0.01'};};
 // The pulse settings with the parts the present wiring does not use.
 function timelineTiming(page){
  const t=page.timing;
  if(!page.timeline||t.arbPartner&&t.sequenceDrainBias)return t;
  const base=timelineBase();
  return {...t,arbPartner:t.arbPartner||clone(page.timeline.partner||base.arbPartner),sequenceDrainBias:t.sequenceDrainBias||clone(page.timeline.drain||base.sequenceDrainBias)};
 }
 function keepTimeline(page){
  if(!page.timeline)return;
  if(page.timing.sequenceDrainBias)page.timeline.drain=clone(page.timing.sequenceDrainBias);
  if(page.timing.arbPartner)page.timeline.partner=clone(page.timing.arbPartner);
 }
 const drainTerminal=page=>page.terminals.find(row=>row.logical==='D');
 // D has one current limit in every form of the test.
 function setDrainLimit(page,limit){const drain=drainTerminal(page);if(drain&&Number(limit)>0)Object.assign(drain,{compliance:String(limit),complianceMode:'custom'});}
 const timelineForm=page=>{const {route,columns}=timelineRoute(page);return route&&route+':'+columns.join('');};
 const tableText=page=>JSON.stringify(page.kind==='time'?[page.timing.cycles,page.timing.sampleStepS,page.timing.segments.map(row=>[row.durationS,row.bias,row.read]),
   ...(['G','B','D'].some(key=>page.timing.sourceModes?.[key]==='current')?[page.timing.sourceModes,page.timing.segments.map(row=>row.currentBias)]:[])]:
  [page.timing.steps.loops,page.timing.steps.sampleMs,page.timing.steps.rows]);
 function seedTimeline(page,terminals){
  const {route,columns}=timelineRoute({terminals});
  page.timeline={form:timelineForm({terminals})};page.name??=MIXED_TIMELINE_KIND.label;setDrainLimit(page,'0.001');
  if(route==='smu'){
   const timing=clone(TIMED_DEFAULTS.time),pulse=clone(timing.segments[0]),back=clone(timing.segments[0]);
   const read=readText(columns.filter(key=>'GD'.includes(key)).map(key=>'I'+key.toLowerCase()))||'I'+columns[0].toLowerCase();
   for(const row of [pulse,back])Object.assign(row,{durationS:'0.2',read});
   pulse.bias.G='0.5';pulse.bias.D=back.bias.D='0.1';
   Object.assign(page,{kind:'time',testType:'IVT',template:TIMELINE_SMU,timing:{...timing,mode:SMU_TIMED_MODE,listMaster:'G',listFollowers:['D'],listEngine:'timed',listDelayMs:'100',
    listTable:true,sampleStepS:'3600',segments:[pulse,back],events:readSignals(read).map(name=>({...timing.events[0],terminal:name[1].toUpperCase()}))}});
   page.timeline.seed=tableText(page);return;
  }
  const fast=route==='pmu',held=readText(columns.filter(key=>key!=='D').map(key=>'I'+key.toLowerCase()))||'Ig',all=readText(columns.map(key=>'I'+key.toLowerCase()));
  Object.assign(page,{kind:'pulse',testType:'Pulse',template:MIXED_ROUTES['after-group'],timing:{...timelineBase(),steps:{...STEP_DEFAULTS,rows:[
   {durationUs:'1000',G:'0.5',B:'0',D:'0.1',read:fast?all:held},
   {durationUs:fast?'1000':'20000',G:'0',B:'0',D:'0.1',read:fast?all:'Id'}]}}});
  page.timeline.seed=tableText(page);
 }
 const smuOnceS='3600';
 // SMU form -> pulse form. Every SMU table can be written in µs, so this always succeeds.
 function pulseFromSmu(page){
  const saved=page.timing;let t=saved;
  try{t=resolveTimeBias(saved);}catch{}
  const base=page.timeline.pulse||timelineBase(),number=value=>Number.isFinite(Number(value))&&String(value).trim()!=='';
  // This form sources voltage only. A terminal that sourced current starts at 0 V, never at the voltage hidden behind it.
  const volts=(row,key)=>t.sourceModes?.[key]==='current'?'0':String(row.bias[key]);
  const rows=t.segments.map(row=>({durationUs:number(row.durationS)?stepText(Number(row.durationS)*1e6):'',G:volts(row,'G'),B:volts(row,'B'),D:volts(row,'D'),
   read:readText(readSignals(smuListRead(t,row),STEP_TERMINALS))}));
  const every=Number(t.sampleStepS),limit=Math.min(0.1,Number(drainTerminal(page)?.compliance)||0.001);
  const drain={...(page.timeline.drain||base.sequenceDrainBias||timelineBase().sequenceDrainBias)};
  // A fixed range set for another limit may not hold the new one.
  if(Number(drain.complianceA)!==limit)Object.assign(drain,{complianceA:String(limit),currentRangeA:'auto'});
  const steps={...STEP_DEFAULTS,...base.steps,loops:String(t.cycles),sampleMs:every>0&&every<Number(smuOnceS)?stepText(every*1000):'',rows};
  if(page.timeline.drain&&drain.currentRangeA==='auto'&&page.timeline.drain.complianceA!==drain.complianceA)steps.drainRangeA='auto';
  page.timeline={...page.timeline,smu:saved,drain,turn:(page.timeline.turn||0)+1};delete page.timeline.pulse;
  Object.assign(page,{kind:'pulse',testType:'Pulse',template:MIXED_ROUTES['after-group'],timing:{...clone(base),sequenceDrainBias:clone(drain),steps}});
 }
 // Pulse form -> SMU form. Throws, naming the step, when the SMUs cannot follow the table.
 function smuFromPulse(page){
  const t=page.timing,steps={...STEP_DEFAULTS,...t.steps},source=stepRows(steps),old=page.timeline.smu;
  const base=old||(()=>{const seed={terminals:clone(page.terminals)};seedTimeline(seed,[{logical:'D',resource:'SMU1'}]);return seed.timing;})();
  const tail='要更短的脉冲，请在上方把 G 接到 PMU。';
  if(source.length>64)stepError(null,'rows','只用 SMU 时，时序表最多 64 步。');
  source.forEach(row=>{if(Math.abs(row.us/1000-Math.round(row.us/1000))>1e-9||row.us<1000)stepError(row.index,'durationUs','只用 SMU 时，每步要是整毫秒。'+tail);});
  const loops=Number(steps.loops);
  if(!Number.isInteger(loops)||loops<1||loops>10000)stepError(null,'loops','只用 SMU 时，循环须为 1–10000 的整数。');
  const other=readChoices(['S']);
  const segments=steps.rows.map((row,i)=>{
   const like=base.segments[i]||base.segments.at(-1),kept=old?.segments[i]?readSignals(smuListRead(old,old.segments[i])).filter(name=>other.includes(name)):[];
   return {...clone(like),durationS:String(Number((Number(row.durationUs)/1e6).toPrecision(12))),bias:{...like.bias,G:String(row.G),B:String(row.B),D:String(row.D)},
    read:readText([...readSignals(row.read,STEP_TERMINALS),...kept])};
  });
  const sample=String(steps.sampleMs??'').trim(),timing={...clone(base),segments,cycles:String(steps.loops),sampleStepS:sample?String(Number((Number(sample)/1000).toPrecision(12))):smuOnceS,
   listTable:true,biasRelations:{}};
  const next={...page,kind:'time',testType:'IVT',template:TIMELINE_SMU,terminals:clone(page.terminals)};
  setDrainLimit(next,timelineTiming(page).sequenceDrainBias.complianceA);
  try{
   const signals=smuListSignals(timing,smuListMembers(next));
   if(signals.length)timing.events=signals.map(name=>smuListEvent(timing,name));
   next.timing=timingSettings('time',timing);
   smuListPulseSelection(next.timing,next);
   timedSummary('time',next.timing,{allowLegacySampleGrid:true,...smuTimedContext(next)});
  }catch(error){
   const at=/^segments\.(\d+)\./.exec(error.field||'');
   if(at)stepError(Number(at[1]),'durationUs',String(error.message));
   stepError(null,error.field==='cycles'?'loops':error.field==='sampleStepS'?'sampleMs':'rows',String(error.message||error));
  }
  const {steps:_table,...rest}=t;
  next.timeline={...page.timeline,pulse:{...rest,arb:timelineBase().arb,steps:{...steps,rows:[]}}};
  if(rest.sequenceDrainBias)next.timeline.drain=clone(rest.sequenceDrainBias);
  // An editor draft of the other form is out of date from here on.
  next.timeline.turn=(page.timeline.turn||0)+1;delete next.timeline.smu;
  return next;
 }
 const usesTable=page=>page.kind==='pulse'&&Boolean(page.timing?.steps)&&(Object.hasOwn(MIXED_ANCHORS,page.template)||page.template===TIMELINE_PAIR)||
  page.kind==='time'&&page.template===TIMELINE_SMU&&page.timing?.listTable===true;
 // Called for every page whenever the project changes, so a port chosen above moves the test to the form it needs.
 function routeTimeline(page){
  if(!usesTable(page)){delete page.timeline;return;}
  if(!page.timeline||typeof page.timeline!=='object'||Array.isArray(page.timeline)){
   page.timeline={};
   // 0.8.261 left a terminal on a PMU out of the SMU test and hid its levels. They must not start to act unseen.
   if(page.kind==='time')for(const key of ['G','B','D'])if(/^PMU/.test(timelinePort(page,key)))for(const row of page.timing.segments)row.bias[key]='0';
  }
  const {route}=timelineRoute(page);
  if(!route)return;
  // A table nobody has touched yet gets the example that suits the ports.
  if(page.timeline.seed&&page.timeline.seed===tableText(page)){
   if(page.timeline.form!==timelineForm(page)){const turn=(page.timeline.turn||0)+1;seedTimeline(page,page.terminals);page.timeline.turn=turn;}
   return;
  }
  delete page.timeline.seed;delete page.timeline.form;
  if((route==='smu')===(page.kind==='time'))return;
  if(page.kind==='time')pulseFromSmu(page);
  else try{Object.assign(page,smuFromPulse(page));}catch(error){void error;}
 }
 // Why the test cannot run with the present ports, or null.
 function timelineIssue(page){
  if(!page?.timeline)return null;
  const wiring=timelineRoute(page);
  if(!wiring.route)return {field:wiring.field,message:wiring.message};
  if((wiring.route==='smu')===(page.kind==='time'))return null;
  try{smuFromPulse(page);}catch(error){return {field:error.field||'steps.rows',message:String(error.message||error)};}
  return {field:'port.G',message:'端口已改，请重新打开这个测试。'};
 }
 const STEP_DEFAULTS=Object.freeze({loops:'1',readLoops:'all',edgeUs:'',sampleMs:'',acquire:'auto',rateHz:'',rangeV:'auto',bodyRangeV:'auto',drainRangeA:'auto',plc:'0.1'});
 // One SMU read stage waits at most 6.553 s; the rest of a longer step runs as 0 V on the PMU.
 const STEP_MAX_ROWS=256,STEP_MAX_BURSTS=128,STEP_MAX_WAIT_US=6.5e6,STEP_MAX_CORUN_PAIRS=888;
 const stepText=value=>String(Number(Number(value).toFixed(4)));
 const stepError=(index,key,message)=>invalidField(index===null?'steps.'+key:'steps.rows.'+index+'.'+key,index===null?message:'第 '+(index+1)+' 步：'+message);
 const STEP_TERMINALS=Object.freeze(['G','B','D']);
 // Everything the table asks for, over all steps. A terminal keeps one set of signals in a run.
 const stepColumns=page=>page?.timeline?timelineRoute(page).columns.filter(key=>STEP_TERMINALS.includes(key)):
  mixedSinglePmu({...page,template:'pmu-smu-hybrid'})?['G','D']:STEP_TERMINALS;
 const stepSignals=(page,rows=stepsOf(page)?.rows||[])=>readChoices(stepColumns(page))
  .filter(name=>rows.some(row=>readSignals(row.read,STEP_TERMINALS).includes(name)));
 function stepRows(steps){
  const rows=steps?.rows;
  if(!Array.isArray(rows)||!rows.length||rows.length>STEP_MAX_ROWS)stepError(null,'rows','时序表须有 1–'+STEP_MAX_ROWS+' 步。');
  return rows.map((row,index)=>{
   const value=(key,label)=>{const raw=String(row?.[key]??'').trim(),n=Number(raw);if(!raw||!Number.isFinite(n))stepError(index,key,label+'需要填写数字。');return n;};
   const us=value('durationUs','时长');
   const unknown=readUnknown(row.read,STEP_TERMINALS);
   if(unknown)stepError(index,'read','没有「'+unknown+'」这个信号，可选 '+readChoices(STEP_TERMINALS).join('、')+'。');
   if(!(us>0)||us>3.6e9)stepError(index,'durationUs','时长须大于 0，且不超过 1 小时。');
   return {index,us:Number(us.toFixed(2)),G:value('G','G 电压'),B:value('B','B 电压'),D:value('D','D 电压'),
    signals:readSignals(row.read,STEP_TERMINALS),read:Object.fromEntries(STEP_TERMINALS.map(key=>[key,readsTerminal(row.read,key)]))};
  });
 }
 // The table never needs an edge: 10 µs, shorter when a step is short, never below what the range allows.
 function stepEdgeUs(steps,rows,timing){
  if(String(steps.edgeUs??'').trim()!==''){
   const edge=Number(steps.edgeUs);
   if(!(edge>0))stepError(null,'edgeUs','边沿须大于 0。');
   return edge;
  }
  const top=Math.max(...rows.flatMap(row=>[Math.abs(row.G),Math.abs(row.B)]));
  const least=top?Math.max(...[timing,{...timing,...timing.arbPartner}].map(config=>
   pulseCapabilities().pmuTransitionMinimumUs?.(config,0,top,true,true)||0.1)):0.1;
  return Math.max(least,Math.min(10,Math.floor(Math.min(...rows.map(row=>row.us))*10)/100));
 }
 // Both channels as segments. `from` / `to` are 0 V: every burst starts and ends with the outputs at rest.
 function stepBlock(rows,edge,loops='1',budget=pulseCapabilities().getSegmentArbLimits('pmu',10).maxSegments,idleSplit=false){
  // Count the actual definitions before expanding long holds. The instrument
  // limits the total per-channel definitions, not the hardware repeat count.
  // This is the same 40 s segmentation and final zero transition used below.
  const limits=pulseCapabilities().getSegmentArbLimits('pmu',10),max=limits.maxSegments;
  let count=0,gV=0,bV=0;
  for(const row of rows){
   const moves=row.G!==gV||row.B!==bV;
   if(moves&&!(row.us>edge))stepError(row.index,'durationUs','时长 '+stepText(row.us)+' µs 放不下 '+stepText(edge)+' µs 的边沿，请加长。');
   count+=(moves?1:0)+Math.max(0,Math.ceil((row.us-(moves?edge:0)-1e-9)/4e7));
   if(count>budget)stepError(row.index,'durationUs','PMU 每通道总定义段数最多 '+max+' 段，长保持每段最多 40 s。请缩短时长或减少步骤。');
   gV=row.G;bV=row.B;
  }
  count=Math.max(3,count+(gV!==0||bV!==0?1:0));
  if(count>budget)stepError(rows.at(-1)?.index,'durationUs','PMU 每通道总定义段数最多 '+max+' 段（含结束归零和最少段数）。请缩短时长或减少步骤。');
  // Rev F 7-55/7-56: the original TIME array accepts 40 s per
  // definition, but TIME:ADD accepts only 1 s. A constant interval with no
  // requested measurement can use equally level shorter definitions without
  // changing any observation window. Count these before expanding anything.
  // Never split a transition, a measured hold, or a hold that could become
  // an implicit fallback measurement on a companion channel.
  const initial=limits.maxSegmentsPerCommand,addUs=limits.kxciMaxSegmentS*1e6,addTicks=Math.round(addUs*100);
  // A short final remainder may be less than either selected range allows.
  // Moving ticks from the preceding constant hold avoids a sub-minimum piece
  // and changes no voltage, timestamp or total duration. 40 V is conservative.
  const minTicks=Math.round(pulseCapabilities().getSegmentArbLimits('pmu',40).kxciMinSegmentS*1e8);
  let segment=0;gV=0;bV=0;const shapes=[];
  const addLimit=row=>stepError(row?.index,'durationUs','PMU 前 '+initial+' 个定义段之外，KXCI TIME:ADD 每段最多 '+limits.kxciMaxSegmentS+' s。请缩短后续长保持或另建符合条件的时序组。');
  const countLimit=row=>stepError(row?.index,'durationUs','PMU 每通道总定义段数最多 '+max+' 段（含结束归零和最少段数）。请缩短时长或减少步骤。');
  for(const row of rows){
   const moves=row.G!==gV||row.B!==bV;
   if(moves){if(segment>=initial&&edge>addUs)addLimit(row);segment++;}
   const hold=row.us-(moves?edge:0),parts=Math.max(0,Math.ceil((hold-1e-9)/4e7));
   const first=Math.min(parts,Math.max(0,initial-segment));
   const late=Math.max(0,hold-first*4e7);
   let shape=null;
   if(late>addUs){
    if(!idleSplit||row.read.G||row.read.B||row.read.D)addLimit(row);
    const ticks=Math.round(late*100);
    if(!Number.isSafeInteger(ticks)||Math.abs(late*100-ticks)>Math.max(1e-7,Math.abs(late*100)*Number.EPSILON*4))
     stepError(row.index,'durationUs','时长须符合 0.01 µs 时间分辨率。');
    const added=Math.ceil(ticks/addTicks);
    shape={first,ticks,added};
    segment+=first+added;
   }else segment+=parts;
   if(segment>budget)countLimit(row);
   shapes.push(shape);gV=row.G;bV=row.B;
  }
  if((gV!==0||bV!==0)&&segment>=initial&&edge>addUs)addLimit(rows.at(-1));
  if(Math.max(3,segment+(gV!==0||bV!==0?1:0))>budget)countLimit(rows.at(-1));
  const g=[],b=[];let G=0,B=0,after=0;
  const add=(nextG,nextB,us,readG=false,readB=false)=>{
   const one=(list,start,stop,read)=>list.push({startV:stepText(start),stopV:stepText(stop),durationUs:stepText(us),
    measure:read,measureStartUs:'0',measureStopUs:read?stepText(us):'0'});
   one(g,G,nextG,readG);one(b,B,nextB,readB);G=nextG;B=nextB;
  };
  for(const [i,row] of rows.entries()){
   const moves=row.G!==G||row.B!==B;
   if(moves&&!(row.us>edge))stepError(row.index,'durationUs','时长 '+stepText(row.us)+' µs 放不下 '+stepText(edge)+' µs 的边沿，请加长。');
   if(moves)add(row.G,row.B,edge);
   const hold=row.us-(moves?edge:0),shape=shapes[i];
   if(!shape){
    // Existing legal sequences retain their identical definition arrays.
    for(let left=hold;left>1e-9;left-=4e7)add(row.G,row.B,Math.min(left,4e7),row.read.G,row.read.B);
    continue;
   }
   for(let j=0;j<shape.first;j++)add(row.G,row.B,4e7);
   const rem=shape.ticks%addTicks,short=rem>0&&rem<minTicks;
   for(let j=0;j<shape.added;j++){
    let ticks=j===shape.added-1&&rem?rem:addTicks;
    if(short&&j===shape.added-2)ticks-=minTicks-rem;
    if(short&&j===shape.added-1)ticks=minTicks;
    add(row.G,row.B,ticks/100);
   }
  }
  if(G!==0||B!==0){add(0,0,edge);after=edge;}
  while(g.length<3)add(0,0,1);
  return {gate:{loops:String(loops),segments:g},body:{loops:String(loops),segments:b},after};
 }
 // Evenly spaced reads that put at least one read inside every ticked step: the co-run module only knows
 // a first time, an interval and a count.
 function stepCadence(windows,leastMs,prefer){
  if(windows.length===1)return {firstMs:Math.floor(windows[0].to),intervalMs:Math.max(50,Math.ceil(leastMs)),pairs:1};
  const most=Math.min(...windows.slice(1).map((next,i)=>next.to-windows[i].from));
  const first=windows[0],from=Math.ceil(first.from),to=Math.floor(first.to);
  const span=Math.max(0,to-from),stride=Math.max(1,Math.floor(span/40));
  const down=Math.max(1,Math.floor((most-leastMs)/2000));
  const intervals=[prefer];
  for(let interval=Math.floor(most);interval>=leastMs;interval-=down)intervals.push(interval);
  for(const interval of intervals)if(interval>=leastMs&&Number.isInteger(interval))for(let start=to;start>=from;start-=stride){
   let last=0;
   const fits=windows.every(item=>{const k=Math.ceil((item.from-start)/interval-1e-9);last=Math.max(0,k);return last<STEP_MAX_CORUN_PAIRS&&start+last*interval<=item.to+1e-9&&k>=0;});
   if(fits&&last<STEP_MAX_CORUN_PAIRS)return {firstMs:start,intervalMs:interval,pairs:last+1};
  }
  return null;
 }
 // About 1000 points on the shortest read window and 20 000 a channel in total: enough to draw the pulse, quick to
 // transfer. Windows too different in length for one rate are read as one mean value each.
 function stepRate(next,single,mayAverage){
  const lone=single?{...next,arbPartner:null}:next,cap=pulseCapabilities(),context={withRpm:true,partnerWithRpm:true};
  const channels=[next.arb,...(single?[]:[next.arbPartner.arb])].map(arb=>arb.blocks.flatMap(block=>block.segments.filter(row=>row.measure)
   .map(row=>({s:Number(row.durationUs)/1e6,n:Number(block.loops)}))));
  const all=channels.flat();
  if(!all.length)return {rateHz:'1000'};
  const shortest=Math.min(...all.map(item=>item.s)),total=Math.max(...channels.map(list=>list.reduce((sum,item)=>sum+item.s*item.n,0)));
  try{
   const most=cap.suggestArbSampleRate(lone,context),wish=Math.max(1000,Math.min(most,1000/shortest,20000/total));
   const rateHz=String(Math.floor(200e6/Math.ceil(200e6/wish)));
   try{cap.normalizeArbPair({...lone,rateHz},context);return {rateHz};}catch{return {rateHz:String(most)};}
  }catch(error){
   if(!mayAverage)throw error;
   // One mean value a step, over at most its last second.
   const short=arb=>({blocks:arb.blocks.map(block=>({...block,segments:block.segments.map(row=>row.measure?
    {...row,measureStartUs:stepText(Math.max(0,Number(row.durationUs)-1e6))}:row)}))});
   return {mode:'spot',rateHz:'1000',arb:short(next.arb),arbPartner:{...next.arbPartner,mode:'spot',arb:short(next.arbPartner.arb)}};
  }
 }
 // The card channel is the one the port toolbar names.
 const stepChannel=(page,role,stored)=>/^PMU[1-9]-([12])$/.exec(timelinePort(page,role))?.[1]||stored;
 // Every pulsed terminal sits on the PMU (one card, one or two channels): one waveform, read by the card itself.
 // The table is planned on the same two lanes (G, B) as above; `pair` names the terminals they stand for.
 function compilePair(page,timing,steps,source,loops,[a,b]){
  const rows=source.map(row=>({...row,G:row[a],B:b?row[b]:0,read:{G:row.read[a],B:Boolean(b&&row.read[b]),D:false}}));
  if(!rows.some(row=>row.read.G||row.read.B))stepError(null,'rows','请至少在一步里选择要采集的信号。');
  const single=!b,partner={...timing.arbPartner,...(b?{terminal:b,channel:stepChannel(page,b,timing.arbPartner.channel)}:{})};
  const edge=stepEdgeUs(steps,rows,{...timing,arbPartner:partner}),signals=stepSignals(page,steps.rows);
  const span=key=>Math.max(...rows.map(row=>Math.abs(row[key])))>10?'40':'10';
  const block=stepBlock(rows,edge,loops,undefined,single||rows.some(r=>r.read.G)&&rows.some(r=>r.read.B)),mode=steps.acquire==='spot'?'spot':'waveform',starts=[];
  rows.reduce((sum,row,i)=>{starts[i]=sum;return sum+row.us;},0);
  const next={...timing,terminal:a,channel:stepChannel(page,a,timing.channel),arbEdgeMode:'manual',interleave:null,corun:null,sequenceDrainBias:null,
   outputs:readText(signals),mode,rateHz:steps.rateHz||timing.rateHz,rangeV:steps.rangeV==='auto'?span('G'):String(steps.rangeV),arb:{blocks:[block.gate]},
   arbPartner:{...partner,mode,voltageFormula:undefined,rangeV:steps.bodyRangeV==='auto'?span('B'):String(steps.bodyRangeV),arb:{blocks:[block.body]}}};
  // The instrument needs one read window on every channel it runs.
  if(b)for(const channel of [block.gate,block.body])if(!channel.segments.some(segment=>segment.measure)){
   const longest=channel.segments.reduce((x,y)=>Number(y.durationUs)>Number(x.durationUs)?y:x);
   Object.assign(longest,{measure:true,measureStartUs:'0',measureStopUs:longest.durationUs});
  }
  if(!steps.rateHz)Object.assign(next,stepRate(next,single,steps.acquire==='auto'));
  if(single)next.arbPartner=null;
  return {template:TIMELINE_PAIR,timing:next,plan:{route:'pmu',during:false,single,edgeUs:edge,totalUs:rows.reduce((sum,row)=>sum+row.us,0),loops,starts,signals,
   reads:[],extraReads:0,ticked:[],bursts:[],averaged:next.mode==='spot'&&steps.acquire==='auto'}};
 }
 function compileSteps(page){
  const route=page.timeline?timelineRoute(page):null;
  const timing=timelineTiming(page),steps={...STEP_DEFAULTS,...timing.steps},single=mixedSinglePmu({...page,template:'pmu-smu-hybrid'});
  const source=stepRows(steps),loops=Number(steps.loops);
  if(!Number.isInteger(loops)||loops<1||loops>1e6)stepError(null,'loops','循环须为 1–1000000 的整数。');
  if(route?.route==='pmu')return compilePair(page,timing,steps,source,loops,route.columns);
  const rows=single?source.map(row=>({...row,B:0,read:{...row.read,B:false}})):source;
  const at=[];rows.reduce((sum,row,i)=>{at[i]=sum;return sum+row.us;},0);
  const totalUs=rows.reduce((sum,row)=>sum+row.us,0);
  const hot=row=>row.G!==0||row.B!==0,edge=stepEdgeUs(steps,rows,timing);
  const ticked=rows.filter(row=>row.read.D),sample=String(steps.sampleMs??'').trim();
  if(!rows.some(row=>row.read.G||row.read.B||row.read.D))stepError(null,'rows','请至少在一步里选择要采集的信号。');
  if(sample!==''&&!(Number(sample)>0))stepError(null,'sampleMs','采样间隔须大于 0，留空表示每步读一次。');
  const during=ticked.some(hot),lastOnly=loops>1&&steps.readLoops==='last';
  const bias=timing.sequenceDrainBias,limit=Number(bias.complianceA);
  const signals=stepSignals(page,steps.rows),common={terminal:'G',arbEdgeMode:'manual',interleave:null,corun:null,outputs:readText(signals.filter(name=>!/d$/.test(name)))};
  const span=key=>Math.max(...rows.map(row=>Math.abs(row[key])))>10?'40':'10';
  Object.assign(common,{rangeV:steps.rangeV==='auto'?span('G'):String(steps.rangeV)});
  const channel=(role,stored)=>stepChannel(page,role,stored);
  common.channel=channel('G',timing.channel);
  const partner={...timing.arbPartner,terminal:'B',channel:channel('B',timing.arbPartner.channel),rangeV:steps.bodyRangeV==='auto'?span('B'):String(steps.bodyRangeV)};
  const plan={during,single,edgeUs:edge,totalUs,loops,starts:at,signals,reads:[],extraReads:0,ticked:ticked.map(row=>row.index)};
  if(during){
   if(single)stepError(ticked.find(hot).index,'read','G 还在加电压时读 D，请把 D 接到同一张 PMU 卡的另一路，或把 B 接上去。都不接时，请在 G 为 0 V 的步读 D。');
   const other=rows.find(row=>row.D!==rows[0].D);
   if(other)stepError(other.index,'D','脉冲加着时读 D，D 的电压整张表要相同（第 1 步是 '+rows[0].D+' V）。');
   const readMs=corunReadMs(steps.plc),need=readMs+CORUN_MIN_GRACE_MS;
   // The co-run ABI returns at most 888 pairs of SMU V/I readings. Work
   // out the full requested count with arithmetic first, without clipping
   // any step to a convenient preview size. Limits must explain the actual
   // request, not fail later while searching a cadence over a giant array.
   const reads=ticked.map(row=>{
    const ms=row.us/1000,every=sample===''?ms:Math.min(ms,Number(sample)),lead=hot(row)||row.index?edge/1000:0;
    if(every<need+lead)stepError(row.index,sample===''||ms<need+lead?'durationUs':'read','SMU 读一次 D 约要 '+Math.ceil(need+lead)+' ms，'+(ms<need+lead?'这一步只有 '+stepText(ms)+' ms。请加长这一步，或改在脉冲之后的 0 V 步读 D。':'采样间隔只有 '+stepText(every)+' ms。'));
    return {row,every,lead,count:Math.max(1,Math.floor(ms/every+1e-9))};
   });
   const perLoop=reads.reduce((n,r)=>n+r.count,0),requested=perLoop*(lastOnly?1:loops);
   if(requested>STEP_MAX_CORUN_PAIRS){
    let soFar=0;
    const excess=reads.find(r=>(soFar+=r.count)>STEP_MAX_CORUN_PAIRS);
    const message='脉冲中读 D：本次请求 '+requested+' 次，最多 '+STEP_MAX_CORUN_PAIRS+' 次。请增大采样间隔、缩短读取时长，或减少循环。';
    if(excess)stepError(excess.row.index,'read',message);
    stepError(null,'loops',message);
   }
   const windows=[];
   for(let loop=lastOnly?loops-1:0;loop<loops;loop++)for(const {row,every,lead,count} of reads){
    const begin=(loop*totalUs+at[row.index])/1000;
    for(let k=0;k<count;k++)windows.push({index:row.index,from:begin+k*every+lead,to:begin+(k+1)*every-need});
   }
   const cadence=stepCadence(windows,Math.max(CORUN_MIN_GRACE_MS+1,Math.ceil(readMs)+2),windows.length>1?Math.round(windows[1].to-windows[0].to):0);
   if(!cadence)stepError(windows.at(-1).index,'read','仪器在脉冲中只能按固定间隔读 D，现在这些步凑不成。请让要读 D 的步间隔相等。');
   for(let k=0;k<cadence.pairs;k++){
    const ms=cadence.firstMs+k*cadence.intervalMs,inLoop=ms*1000%totalUs;
    let index=at.findLastIndex(start=>start<=inLoop+1e-6);if(index<0)index=0;
    const wanted=windows.some(item=>ms>=item.from-1e-6&&ms<=item.to+1e-6);
    if(!wanted)plan.extraReads++;
    plan.reads.push({index,atUs:ms*1000,gateOn:hot(rows[index]),wanted});
   }
   const block=stepBlock(rows,edge,loops,undefined,rows.some(r=>r.read.G)&&rows.some(r=>r.read.B));
   // The module returns both PMU channels, so each keeps at least one window.
   for(const channel of [block.gate,block.body])if(!channel.segments.some(segment=>segment.measure)){
    const longest=channel.segments.reduce((a,b)=>Number(b.durationUs)>Number(a.durationUs)?b:a);
    Object.assign(longest,{measure:true,measureStartUs:'0',measureStopUs:longest.durationUs});
   }
   const range=steps.drainRangeA==='auto'?String(Number((10**Math.ceil(Math.log10(limit)-1e-9)).toPrecision(6))):steps.drainRangeA;
   const mode=steps.acquire==='waveform'?'waveform':'spot',rateHz=steps.rateHz||'1000';
   return {plan,template:'pmu-smu-corun',timing:{...timing,...common,mode,rateHz,arb:{blocks:[block.gate]},
    arbPartner:{...partner,mode,voltageFormula:undefined,arb:{blocks:[block.body]}},
    sequenceDrainBias:{voltageV:stepText(rows[0].D),complianceA:bias.complianceA,currentRangeA:range},
    corun:{firstMs:stepText(cadence.firstMs),intervalMs:stepText(cadence.intervalMs),pairs:String(cadence.pairs),plc:steps.plc,graceMs:String(CORUN_MIN_GRACE_MS)}}};
  }
  // Reads after the pulse: cut the table at every ticked 0 V step.
  const readCount=row=>sample===''?1:Math.max(1,Math.floor(row.us/1000/Number(sample)+1e-9));
  const bursts=[],maxDefinitions=pulseCapabilities().getSegmentArbLimits('pmu',10).maxSegments;
  let part=[],defined=0;
  const nextBlock=(list,count='1')=>{
   const block=stepBlock(list,edge,count,maxDefinitions-defined,true);defined+=block.gate.segments.length;return block;
  };
  const close=(read=null)=>{
   // Rest steps after the last read or pulse need no instrument time.
   if(!read&&!part.some(row=>hot(row)||row.read.G||row.read.B)){part=[];return;}
   const lead=part.at(-1),pulse=[...part];let delayUs=0;
   if(read){
    const moves=Boolean(lead&&hot(lead));
    // A read step shorter than 1 ms runs completely on the PMU clock; a longer one is waited by the SMU stage.
    const whole=read.us<1000||read.read.G||read.read.B;
    const own=whole?read.us:Math.max(pulse.length?0:10,read.us-STEP_MAX_WAIT_US);
    if(own)pulse.push({...read,us:own});
    delayUs=whole?0:read.us-(own||(moves?edge:0));
   }
   const drains=[...new Set(part.map(row=>row.D))];
   const block=nextBlock(pulse);
   const peak=[...part].reverse().find(hot);
   bursts.push({gateBlock:block.gate,bodyBlock:block.body,drainV:drains[0]??read.D,readV:read?read.D:null,read:Boolean(read),
    settleMs:Math.round(delayUs/1000),gateV:peak?.G??0,bodyV:peak?.B??0,index:read?.index??part.at(-1).index});
   if(bursts.length>STEP_MAX_BURSTS)stepError(null,'loops','一次测试最多分 '+STEP_MAX_BURSTS+' 段。请减少循环，或改为只读最后一轮。');
   part=[];
  };
  const run=list=>{
   for(const row of list){
    const previous=part.at(-1);
    if(previous&&previous.D!==row.D&&!row.read.D){
     if(hot(previous))stepError(row.index,'D','D 由 SMU 供电，不能在 G/B 还加着电压时改变。请先让 G/B 回到 0 V，再改 D。');
     close();
    }
    if(!row.read.D){part.push(row);continue;}
    const count=readCount(row);
    if(count>STEP_MAX_BURSTS)stepError(row.index,'read','一次测试最多读 '+STEP_MAX_BURSTS+' 次 D，请加大采样间隔。');
    for(let k=0;k<count;k++)close({...row,us:count===1?row.us:Number(sample)*1000,read:k?{...row.read,G:false,B:false}:row.read});
   }
   close();
  };
  if(!lastOnly||!ticked.length){
   if(ticked.length)for(let loop=0;loop<loops;loop++)run(rows);
   else{
    if(rows.some(row=>row.D!==rows[0].D))for(let loop=0;loop<loops;loop++)run(rows);
    else{run(rows);Object.assign(bursts[0].gateBlock,{loops:String(loops)});bursts[0].bodyBlock.loops=String(loops);}
   }
  }else{
   const changed=rows.find(row=>row.D!==rows[0].D&&!row.read.D);
   if(changed)stepError(changed.index,'D','只读最后一轮时，前面各轮连续输出，D 的电压要相同。');
   const still=rows.map(row=>({...row,read:{...row.read,D:false}})),tail=rows.at(-1);
   if(ticked.length===1&&tail.read.D&&sample===''){
    // Only the final step is read: all loops run as one burst and D is read right after it.
    const block=nextBlock(still,loops),peak=[...rows].reverse().find(hot);
    bursts.push({gateBlock:block.gate,bodyBlock:block.body,drainV:rows[0].D,readV:tail.D,read:true,settleMs:0,gateV:peak?.G??0,bodyV:peak?.B??0,index:tail.index});
   }else{
   const lead=nextBlock(still,loops-1);
   bursts.push({gateBlock:lead.gate,bodyBlock:lead.body,drainV:rows.find(row=>!row.read.D)?.D??rows[0].D,readV:null,read:false,settleMs:0,gateV:0,bodyV:0,index:rows.length-1});
   run(rows);
   }
  }
  plan.bursts=bursts;
  plan.reads=ticked.flatMap(row=>{
   const count=readCount(row),each=count===1?row.us:Number(sample)*1000;
   return Array.from({length:count},(_,k)=>({index:row.index,atUs:at[row.index]+(k+1)*each,gateOn:false,wanted:true}));
  });
  const mode=steps.acquire==='spot'?'spot':'waveform';
  const next={...timing,...common,mode,rateHz:steps.rateHz||timing.rateHz,arb:{blocks:bursts.map(item=>item.gateBlock)},
   arbPartner:{...partner,mode,voltageFormula:undefined,arb:{blocks:bursts.map(item=>item.bodyBlock)}},
   sequenceDrainBias:{voltageV:stepText(bursts[0].drainV),complianceA:bias.complianceA,currentRangeA:steps.drainRangeA,postBurstDelayMs:String(bursts[0].settleMs)}};
  if(!steps.rateHz)Object.assign(next,stepRate(next,single,steps.acquire==='auto'));
  bursts.forEach((burst,i)=>{burst.gateBlock=next.arb.blocks[i];burst.bodyBlock=next.arbPartner.arb.blocks[i];});
  plan.averaged=next.mode==='spot'&&steps.acquire==='auto';
  return {plan,template:'pmu-smu-hybrid',timing:next};
 }
 // The saved instrument fields follow the table. An unfinished table keeps its text and reports the reason;
 // it can never run the fields of an earlier table, because a run compiles the table again.
 function syncSteps(page){
  if(!page?.timing?.steps)return page;
  keepTimeline(page);
  try{const next=compileSteps(page);page.timing={...next.timing,steps:page.timing.steps};page.template=next.template;}
  catch{
   // The commands of an earlier wiring or table do not fit an unfinished one, and must not stop the edit.
   // The page waits on a plain pair; the table names what is missing, and nothing runs before it compiles.
   if(page.timeline){
    const t=timelineTiming(page),base=timelineBase();
    Object.assign(page,{template:MIXED_ROUTES['after-group'],timing:{...t,testMode:'sequence',terminal:'G',channel:base.channel,interleave:null,corun:null,arb:base.arb,
     arbPartner:{...base.arbPartner,...t.arbPartner,terminal:'B',channel:base.arbPartner.channel,arb:base.arbPartner.arb}}});
   }
  }
  return page;
 }
 function resolveSteps(page){
  const wiring=timelineIssue(page);
  if(wiring)invalidField(wiring.field,wiring.message);
  if(!page?.timing?.steps)return page;
  const next=compileSteps(page);
  return {...page,template:next.template,timing:{...next.timing,steps:page.timing.steps},stepPlan:next.plan};
 }
 function inspectSteps(page){
  const wiring=timelineIssue(page);
  if(wiring)return {issue:wiring,resolved:null};
  try{
   if(!page?.timing?.steps)return {issue:null,resolved:null};
   const next=resolveSteps(page);checkEditedMixedTimeline(next);
   return {issue:null,resolved:next};
  }catch(error){return {issue:{field:error.field||'steps.rows',message:String(error.message||error)},resolved:null};}
 }
 const stepIssue=page=>inspectSteps(page).issue;
 const stepPulseRead=t=>{const keep=pulseOutputQuantities(t);return readText(['G','B'].flatMap(key=>[...(keep.I?['I'+key.toLowerCase()]:[]),...(keep.V?['V'+key.toLowerCase()]:[])]));};
 // Older pages of the three combined tests, as the same table. Null when the table cannot say exactly the same.
 function stepsOf(page){
  const t=page?.timing;
  if(t?.steps)return {...STEP_DEFAULTS,...t.steps};
  if(!t||!Object.hasOwn(MIXED_ANCHORS,page.template)||t.arbPartner?.voltageFormula)return null;
  const fixed=value=>Number(value)===10?'auto':String(value);
  const base={...STEP_DEFAULTS,rangeV:fixed(t.rangeV),bodyRangeV:fixed(t.arbPartner?.rangeV),acquire:t.mode==='spot'?'spot':'auto',rateHz:'',drainRangeA:t.sequenceDrainBias.currentRangeA??'auto'};
  const D=t.sequenceDrainBias.voltageV,text=value=>stepText(value),pulsed=stepPulseRead(t);
  if(page.template===MIXED_ROUTES['after-point']){
   let points;try{points=interleavePlan(t);}catch{return null;}
   if(points.length*2>STEP_MAX_ROWS)return null;
   const x=t.interleave,wait=Number(x.settleMs)*1000;
   return {...base,edgeUs:text(x.edgeUs),rows:points.flatMap(point=>[
    {durationUs:text(Number(x.edgeUs)+Number(x.holdUs)),G:text(point.gateV),B:text(point.bodyV),D:text(point.drainV),read:pulsed},
    {durationUs:text(Number(x.edgeUs)+Number(x.recoveryUs)+wait),G:'0',B:'0',D:text(point.drainV),read:'Id, Vd'}])};
  }
  if(page.template!==MIXED_ROUTES['after-group'])return null;
  const main=mixedBlocks(t.arb),peer=mixedBlocks(t.arbPartner?.arb),waitUs=Number(t.sequenceDrainBias.postBurstDelayMs||0)*1000;
  if(main.length!==peer.length||main.length>1&&main.some(block=>Number(block.loops)!==1)||Number(main[0]?.loops)>1&&waitUs)return null;
  const rows=[];let edge=null;
  for(const [i,block] of main.entries()){
   if(Number(block.segments[0]?.startV)||Number(peer[i].segments[0]?.startV))return null;
   const levels=arbLevelRows(block,peer[i]);
   for(const row of levels){
    if(row.measure==='custom'||row.measure==='edge'||row.measure==='all'&&row.ramp||row.ramp&&!row.hold)return null;
    if(row.ramp){if(edge!==null&&edge!==Number(row.edgeUs))return null;edge=Number(row.edgeUs);}
    rows.push({durationUs:text((Number(row.edgeUs)||0)+(Number(row.holdUs)||0)),G:text(row.level),B:text(row.partnerLevel),D,read:row.measure!=='off'?pulsed:''});
   }
   const last=rows.at(-1);
   if(Number(last.G)||Number(last.B))return null;
   last.read=[last.read,'Id, Vd'].filter(Boolean).join(', ');last.durationUs=text(Number(last.durationUs)+waitUs);
  }
  if(!rows.length||rows.length>STEP_MAX_ROWS)return null;
  return {...base,edgeUs:edge===null?'':text(edge),loops:String(main.length===1?main[0].loops:1),readLoops:'last',rows};
 }
 // The nearest table for a page that has no exact one. Used only after the user asks for the conversion.
 function stepsLike(page){
  const exact=stepsOf(page);if(exact)return exact;
  const t=page?.timing;if(!t||!Object.hasOwn(MIXED_ANCHORS,page.template))return null;
  const main=mixedBlocks(t.arb),peer=mixedBlocks(t.arbPartner?.arb),D=String(t.sequenceDrainBias.voltageV),c=t.corun,rows=[];
  let at=0;
  main.forEach((block,i)=>{
   for(const row of arbLevelRows(block,peer[i])){
    const us=(Number(row.edgeUs)||0)+(Number(row.holdUs)||0),hits=c?Array.from({length:Math.min(888,Number(c.pairs))},(_,k)=>1000*(Number(c.firstMs)+k*Number(c.intervalMs))).some(x=>x>=at&&x<at+us):false;
    rows.push({durationUs:stepText(us),G:row.level,B:row.partnerLevel,D,read:[row.measure!=='off'?stepPulseRead(t):'',hits?'Id, Vd':''].filter(Boolean).join(', ')});at+=us;
   }
   if(!c&&rows.length)rows.at(-1).read=[rows.at(-1).read,'Id, Vd'].filter(Boolean).join(', ');
  });
  return {...STEP_DEFAULTS,loops:String(main[0]?.loops||1),readLoops:c?'all':'last',sampleMs:c&&Number(c.pairs)>1?String(c.intervalMs):'',
   plc:c?.plc||STEP_DEFAULTS.plc,rows:rows.slice(0,STEP_MAX_ROWS)};
 }
 function editSteps(state,changes){
  const s=validate(state),page=s.pages.find(row=>row.id===s.activeId),before=changes?.convert===true?stepsLike(page):stepsOf(page);
  if(!before)invalidField('template','当前页面不是这张时序表的测试。');
  const {timing={},...patch}=mixedObject(changes,['timing','rows','convert',...Object.keys(STEP_DEFAULTS)],'steps');
  const supplied=mixedObject(timing,['rangeV','currentRangeA','loadOhms','channel','arbPartner','sequenceDrainBias'],'timing');
  const own=timelineTiming(page),t={...page.timing,...supplied};
  for(const key of ['arbPartner','sequenceDrainBias'])if(supplied[key])t[key]={...own[key],...supplied[key]};
  delete patch.convert;t.steps=clone({...before,...patch});
  for(const row of t.steps.rows||[])for(const key of ['durationUs','G','B','D','read'])row[key]=String(row[key]??'').trim();
  page.timing=t;syncSteps(page);
  return validate(s);
 }
 // R-20261211-013: a transfer, output or dual-gate test is set up for every I–V type at creation, so the type
 // menu (DC, DC point by point, Pulse I–V, arbitrary waveform) opens on the same measurement in each.
 // One PMU card has two channels: in the pulsed types G and D are pulsed and B (dual gate) holds an SMU bias.
 const PULSED_TEMPLATES=Object.freeze({
  transfer:{main:'G',other:'D',start:'0',stop:'1',step:'0.1',otherRole:'condition',otherV:'0.1'},
  output:{main:'D',other:'G',start:'0',stop:'1',step:'0.1',otherRole:'psweep',otherStart:'0',otherStop:'1',otherStep:'0.5'},
  dualgate:{main:'G',other:'D',start:'-2',stop:'2',step:'0.05',otherRole:'condition',otherV:'0.1'},
  'dualgate-sync':{main:'G',other:'D',start:'-2',stop:'2',step:'0.05',otherRole:'condition',otherV:'0.1'}
 });
 const pmuChannel=terminal=>terminal==='D'?'1':'2';
 function templatePulseTiming(kind){
  const t=PULSED_TEMPLATES[kind];if(!t)return null;
  const v={...clone(TIMED_DEFAULTS.pulse),terminal:t.main,channel:pmuChannel(t.main),start:t.start,stop:t.stop,step:t.step,fixedV:'0',
   widthUs:'100',periodUs:'1000',riseUs:'10',fallUs:'10',windowStartUs:'50',windowTimeUs:'40'};
  const companion={...pulseCompanion(v,t.other,t.otherRole),channel:pmuChannel(t.other)};
  v.secondary=t.otherRole==='condition'?{...companion,conditionV:t.otherV}:
   {...companion,start:t.otherStart,stop:t.otherStop,step:t.otherStep};
  return v;
 }
 // Arbitrary waveform: the swept terminal runs a triangle (up, then back) while the other holds its level,
 // with a short ramp in and out; the waveform is sampled throughout the two sweep segments.
 function templateSequenceTiming(kind){
  const t=PULSED_TEMPLATES[kind];if(!t)return null;
  const hold=t.otherRole==='condition'?t.otherV:t.otherStop;
  const seg=(startV,stopV,durationUs,measure)=>({startV,stopV,durationUs,measure,measureStartUs:'0',measureStopUs:durationUs});
  const ramp='10',sweep='1000';
  const main=[seg('0',t.start,ramp,false),seg(t.start,t.stop,sweep,true),seg(t.stop,t.start,sweep,true),seg(t.start,'0',ramp,false)];
  const other=[seg('0',hold,ramp,false),seg(hold,hold,sweep,true),seg(hold,hold,sweep,true),seg(hold,'0',ramp,false)];
  const peak=Math.max(...[t.start,t.stop,hold].map(x=>Math.abs(Number(x))));
  const rangeV=peak>10?'40':'10';
  // A waveform needs a fixed current range: 10 mA exists on both voltage ranges, with or without an RPM.
  return {...clone(TIMED_DEFAULTS.pulse),terminal:t.main,channel:pmuChannel(t.main),testMode:'sequence',mode:'waveform',rangeV,
   rateHz:'10000000',currentRangeA:'0.01',arb:{loops:'1',segments:main},
   arbPartner:{terminal:t.other,channel:pmuChannel(t.other),rangeV,loadOhms:'1000000',currentRangeA:'0.01',mode:'waveform',arb:{blocks:[{loops:'1',segments:other}]}}};
 }
 function synchronousGateTiming(page,dc){
  const {G:gate,B:back,D:drain,S:source}=dc.terminals;
  const g=gate.segments[0],b=back.segments[0],d=drain.segments[0];
  if([gate,back,drain].some(row=>row.mode!=='voltage'||row.segments.length!==1)||
   gate.role!=='X'||!['step','points'].includes(g.method)||back.role!=='CONDITION'||b.method!=='generator'||
   drain.role!=='CONDITION'||d.method!=='constant'||Number(dc.referenceV)!==0||
   [gate,back,drain].some(row=>!['GND','S'].includes(row.ref))||
   page.terminals.find(term=>term.logical==='S')?.resource!=='GNDU'||source.role!=='CONDITION')
   throw Error('PMU 双栅同步需要 G 线性扫描、B 由 G 计算、D 固定电压，S 接 GNDU。');
  const vars=Object.fromEntries((page.variables||[]).map(row=>[row.name.toLowerCase(),Number(row.value)]));
  let relation;
  try{relation=dcAffine(String(b.formula).toLowerCase(),vars,dc.polarity);}
  catch{throw Error('PMU 双栅同步的 B 偏置关系须为 G 的线性函数，例如 getx()。');}
  const {ratio,offset}=relation;
  const value=raw=>dcExpression(raw,vars,dc.polarity);
  const start=value(g.start),stop=value(g.stop),voltageV=value(d.value),complianceA=value(drain.limitI);
  if(start===stop)throw Error('G 扫描起点和终点须不同。');
  const nodes=[0,start,stop,start,0],backNodes=nodes.map(v=>v*ratio+offset);
  const peak=Math.max(...[...nodes,...backNodes].map(Math.abs));
  if(peak>40||Math.abs(voltageV)>21||!(complianceA>0&&complianceA<=0.1))
   throw Error('核对 PMU 栅极电压及 SMU 漏极偏置、限流。');
  const rangeV=peak>10?'40':'10';
  const block=levels=>({loops:'1',segments:['10','1000','1000','10'].map((durationUs,i)=>({
   startV:String(levels[i]),stopV:String(levels[i+1]),durationUs,measure:i===1||i===2,measureStartUs:'0',measureStopUs:durationUs
  }))});
  const formula=ratio===1&&offset===0?'getx()':ratio+'*getx()'+(offset<0?String(offset):'+'+offset);
  return {...clone(TIMED_DEFAULTS.pulse),terminal:'G',channel:'1',testMode:'sequence',mode:'waveform',rangeV,
   outputs:'Ig, Vg, Ib, Vb',rateHz:'10000000',currentRangeA:'0.01',arb:block(nodes),
   sequenceDrainBias:{voltageV:String(voltageV),complianceA:String(complianceA)},
   arbPartner:{terminal:'B',channel:'2',rangeV,loadOhms:'1000000',currentRangeA:'0.01',mode:'waveform',
    voltageFormula:formula,arb:block(backNodes)}};
 }
 function fillTemplateTypes(page,kind){
  if(!PULSED_TEMPLATES[kind]||page.kind!=='dc')return;
  page.template=kind;
  page.dcAlternate={...clone(page.dc),preset:page.dc.preset==='optimized'?'point-by-point':'optimized'};
  page.ivAlternate=templatePulseTiming(kind);
  if(kind!=='dualgate-sync')page.pulseAlternate=templateSequenceTiming(kind);
 }
 function templateSnapshot(state,kind,id){
  const s=validate(state);
  if(kind==='test'){
   const page=s.pages.find(row=>row.id===id);
   if(!page)throw Error('测试已不存在');
   return {kind,name:page.name,pages:[templatePage(page)]};
  }
  const routine=s.routines.find(row=>row.id===id);
  const pages=s.pages.filter(row=>row.routineId===id);
  if(kind!=='routine'||!routine||!pages.length)throw Error('流程需要至少一个测试');
  return {kind,name:routine.name,loops:routine.loops,pages:pages.map(templatePage)};
 }
 function templatePage(page){
  const {kind,name,testType,note,terminals,sweep,dc,timing,ivAlternate,dcAlternate,pulseAlternate,target,targets,variables,template,timeline}=clone(page);
  const dcConfig=dc||(kind==='pulse'?ivAlternate:null);
  for(const config of [dcConfig,dcAlternate])if(config){config.specIds=[];config.bodyResource='None';}
  return {kind,name,testType,note,terminals,sweep,dc,timing,ivAlternate,...(dcAlternate?{dcAlternate}:{}),...(pulseAlternate?{pulseAlternate}:{}),
   ...(template?{template}:{}),...(timeline?{timeline}:{}),target,targets,variables};
 }
 function numberedCopy(name,n){
  const suffix=' ('+n+')';
  // The name limit counts UTF-16 units. Never cut a supplementary character in two.
  const limit=64-suffix.length;
  return name.slice(0,name.codePointAt(limit-1)>0xffff?limit-1:limit)+suffix;
 }
 function insertSetup(state,setup,{after=null,count='1',copy=false}={}){
  const s=validate(state),n=positiveInt(count,128,'复制次数');
  const routineMode=setup?.kind==='routine';
  if(!['test','routine'].includes(setup?.kind)||!Array.isArray(setup.pages)||!setup.pages.length||
     !routineMode&&setup.pages.length!==1)throw Error('测试模板无效');
  if(s.pages.length+n*setup.pages.length>128||routineMode&&s.routines.length+n>100)
   throw Error('超过工程容量：最多 128 个测试、100 个流程');
  const existingRoutine=[...s.routines].find(row=>row.id===(routineMode?after:s.activeRoutineId));
  const sourcePage=!routineMode&&after?s.pages.find(row=>row.id===after):null;
  if(after&&(routineMode?!existingRoutine:!sourcePage))throw Error('复制来源已不存在');
  const deviceId=existingRoutine?.deviceId||s.activeDeviceId;
  const routineId=sourcePage?.routineId||s.activeRoutineId;
  let pageIndex=sourcePage?s.pages.indexOf(sourcePage)+1:s.pages.length;
  if(routineMode&&after){
   const last=s.pages.findLastIndex(row=>row.routineId===after);
   if(last>=0)pageIndex=last+1;
  }
  if(!routineMode&&!sourcePage)pageIndex=s.pages.findLastIndex(row=>row.routineId===routineId)+1;
  const newPages=[],newRoutines=[];
  const usedRows=routineMode?s.routines.filter(row=>row.deviceId===deviceId):s.pages.filter(row=>row.routineId===routineId);
  const names=new Set(usedRows.map(row=>row.name)),usedIds=new Set(s.routines.map(row=>row.id));
  for(let i=0;i<n;i++){
   let name=setup.name;
   for(let j=2;names.has(name)||(copy&&j===2);j++)name=numberedCopy(setup.name,j);
   names.add(name);
   let target=routineId;
   if(routineMode){
    let next=s.routines.length+newRoutines.length+1;
    while(usedIds.has('routine-'+next))next++;
    target='routine-'+next;
    usedIds.add(target);
    newRoutines.push({id:target,deviceId,name,loops:setup.loops});
   }
   for(const original of setup.pages){
    const page=copy?clone(original):templatePage(original);
    const {kind,testType,note,terminals,sweep,dc,timing,ivAlternate,dcAlternate,pulseAlternate,target:measurementTarget,targets,variables,associateSpecId}=page;
    const pageId='page-'+(++s.sequence);
    // A copied test keeps its saved preset; kind alone collapses transfer, dual-gate
    // and stress tests to plain DC. Keep the setup allowlist, not run/history fields.
    const preset=copy?{template:page.template,...(STRESS_TEMPLATES.includes(page.template)?{stress:page.stress}:{})}:{};
    if(page.timeline)Object.assign(preset,{template:page.template,timeline:page.timeline});
    newPages.push({id:pageId,routineId:target,name:routineMode?page.name:name,kind,testType,...preset,note,terminals,sweep,dc,timing,ivAlternate,...(dcAlternate?{dcAlternate}:{}),...(pulseAlternate?{pulseAlternate}:{}),
     target:measurementTarget,targets,variables,associateSpecId:copy?associateSpecId:null});
   }
  }
  const afterRoutineIndex=after?s.routines.indexOf(existingRoutine)+1:s.routines.length;
  s.routines.splice(afterRoutineIndex,0,...newRoutines);
  s.pages.splice(pageIndex,0,...newPages);
  s.activeId=newPages[0].id;
  return validate(s);
 }
 function duplicateSetup(state,kind,id,count){
  const s=validate(state);
  const setup=templateSnapshot(s,kind,id);
  setup.pages=s.pages.filter(row=>kind==='test'?row.id===id:row.routineId===id);
  return insertSetup(s,setup,{after:id,count,copy:true});
 }
 // Move one saved test without accepting an arbitrary order from the caller.
 // Use the existing menu model to preserve other routines' interleaved slots.
 function moveRoutinePage(state,{routineId,pageId,anchorPageId,position}){
  if(!['before','after'].includes(position)||pageId===anchorPageId||
     ![routineId,pageId,anchorPageId].every(id=>typeof id==='string'&&id.trim()))
   throw Error('请指定同一流程中两个不同的测试及 before 或 after');
  const order=state.pages.filter(p=>p.routineId===routineId).map(p=>p.id);
  const from=order.indexOf(pageId);
  if(from<0||!order.includes(anchorPageId))throw Error('两个测试必须同属当前指定流程');
  order.splice(from,1);
  const to=order.indexOf(anchorPageId)+(position==='after'?1:0);
  if(from===to)throw Error('流程测试顺序未变化');
  order.splice(to,0,pageId);
  return reorderTests(state,routineId,order);
 }
 // Build a contiguous moved block in model order, not click order. Invalid/stale
 // drops are no-ops, including dropping onto a member of the block itself.
 function orderedBlock(order,ids,targetId,after=false){
  if(!Array.isArray(ids)||!ids.length||!order.includes(targetId)||new Set(order).size!==order.length)return order;
  const moved=new Set(ids);
  if(moved.has(targetId)||[...moved].some(id=>!order.includes(id)))return order;
  const block=order.filter(id=>moved.has(id)),rest=order.filter(id=>!moved.has(id));
  rest.splice(rest.indexOf(targetId)+(after?1:0),0,...block);
  return rest.every((id,index)=>id===order[index])?order:rest;
 }
 // Each parent owns its sibling order. Other parents' interleaved array slots,
 // all measurement parameters and the active selections stay exactly as before.
 function reorderSiblings(state,kind,parentId,order){
  const s=validate(state),key=kind==='page'?'pages':kind==='routine'?'routines':kind==='device'?'devices':null;
  if(!key)throw Error('未知的排序类型');
  const matches=row=>kind==='page'?row.routineId===parentId:kind==='routine'?row.deviceId===parentId:parentId===null;
  const entries=new Map(s[key].filter(matches).map(row=>[row.id,row]));
  if(!entries.size||!Array.isArray(order)||order.length!==entries.size||new Set(order).size!==order.length||order.some(id=>!entries.has(id)))
   throw Error('流程测试已变化，请重新打开设置');
  let index=0;
  s[key]=s[key].map(row=>matches(row)?entries.get(order[index++]):row);
  return s;
 }
 function reorderTests(state,routineId,order){return reorderSiblings(state,'page',routineId,order);}
 function editSmuIntegration(s,preset){
  return validate({...s,smuIntegration:preset});
 }
 function addRoutineDefaults(s,routineId,kinds=ROUTINE_DEFAULTS){
  let next=s;
  const firstId='page-'+(s.sequence+1);
  for(const kind of kinds)next=add(next,kind,routineId);
  return select(next,firstId);
 }
 // No argument preserves the editor's DC + time pair. Explicit creation seeds
 // only the requested test, never an extra step in a future routine.
 function addRoutine(s,deviceId,firstTemplate){
  s=validate(s);
  if(firstTemplate!==undefined&&firstTemplate!==MIXED_TIMELINE&&!KINDS.some(k=>k.id===firstTemplate&&k.id!=='iv'))throw Error('Unknown test template');
  const kinds=firstTemplate===undefined?ROUTINE_DEFAULTS:[firstTemplate];
  if(s.routines.length>=100||s.pages.length+kinds.length>128)
   throw Error('Maximum Routines or Pages reached');
  const owner=deviceId||s.activeDeviceId;
  if(!s.devices.some(d=>d.id===owner))throw Error('Unknown Device');
  // A deleted routine can leave a gap: take the next free number for both the id and the name.
  let n=s.routines.length+1;
  while(s.routines.some(r=>r.id==='routine-'+n||r.name==='测试流程 '+n))n++;
  const routineId='routine-'+n;
  s.routines.push({id:routineId,deviceId:owner,name:'测试流程 '+n});
  return addRoutineDefaults(s,routineId,kinds);
 }
 function addDevice(s,firstTemplate){
  s=validate(s);
  if(s.devices.length>=100)throw Error('Maximum 100 Devices');
  const deviceId='device-'+(s.devices.length+1);
  if(s.devices.some(d=>d.id===deviceId))throw Error('Duplicate Device ID');
  s.devices.push({id:deviceId,name:'器件 '+(s.devices.length+1)});
  return addRoutine(s,deviceId,firstTemplate);
 }
 function selectDevice(s,deviceId){
  s=validate(s);
  if(!s.devices.some(d=>d.id===deviceId))throw Error('Unknown Device');
  const routine=s.routines.find(r=>r.deviceId===deviceId);
  if(!routine)return addRoutine(s,deviceId);
  return selectRoutine(s,routine.id);
 }
 function selectRoutine(s,routineId){
  s=validate(s);
  if(!s.routines.some(r=>r.id===routineId))throw Error('Unknown Routine');
  const first=s.pages.find(p=>p.routineId===routineId);
  if(!first)return addRoutineDefaults(s,routineId);
  s.activeId=first.id;s.activeRoutineId=routineId;
  return validate(s);
 }
 // A display name belongs to its immutable ID, not to the current selection.
 // Sibling scope matches copy/template naming and the offline project editor.
 function renameTreeItem(state,kind,id,input){
  const key=kind==='routine'?'routines':kind==='test'?'pages':null;
  if(!key)throw Error('Unknown rename target');
  const s=validate(state),row=s[key].find(item=>item.id===id);
  if(!row)throw Error('重命名对象已变更，请重新打开菜单。');
  if(typeof input!=='string'||!input.trim()||input.trim().length>64||
     /[\u0000-\u001f\u007f-\u009f\u2028\u2029\ud800-\udfff]/u.test(input))
   throw Error('请输入 1 至 64 个字符的单行名称。');
  const name=input.trim(),parent=kind==='routine'?'deviceId':'routineId';
  if(name===row.name)return s;
  if(s[key].some(other=>other.id!==id&&other[parent]===row[parent]&&other.name.trim()===name))
   throw Error(kind==='routine'?'此器件下已有同名流程。':'此流程下已有同名测试。');
  row.name=name;
  return s;
 }
 function setRoutineLoops(s,routineId,loops){
  s=validate(s);
  const routine=s.routines.find(row=>row.id===routineId);
  if(!routine)throw Error('Unknown Routine');
  routine.loops=String(positiveInt(loops,10000,'Routine loops'));
  return s;
 }
 // R-20261211-020: delete a routine with its tests. The project keeps at least one routine and one test.
 function removeRoutine(s,routineId){
  s=validate(s);
  if(!s.routines.some(r=>r.id===routineId))throw Error('Unknown Routine');
  if(s.routines.length===1)throw Error('Cannot remove the last routine');
  const remaining=s.pages.filter(p=>p.routineId!==routineId);
  if(!remaining.length)throw Error('Cannot remove the last test');
  s.routines=s.routines.filter(r=>r.id!==routineId);
  s.pages=remaining;
  if(!s.pages.some(p=>p.id===s.activeId))s.activeId=s.pages[0].id;
  if(!s.routines.some(r=>r.id===s.activeRoutineId))s.activeRoutineId=s.pages.find(p=>p.id===s.activeId).routineId;
  return validate(s);
 }
 function remove(s,id){
  s=validate(s);
  if(s.pages.length===1)throw Error('Cannot remove the last test');
  const index=s.pages.findIndex(x=>x.id===id);
  if(index<0)throw Error('Page missing');
  s.pages.splice(index,1);
  if(s.activeId===id)s.activeId=s.pages[Math.min(index,s.pages.length-1)].id;
  return validate(s);
 }
 function select(s,id){
  s=validate(s);if(!s.pages.some(x=>x.id===id))throw Error('Page missing');
  s.activeId=id;s.activeRoutineId=s.pages.find(p=>p.id===id).routineId;return s;
 }
 function editPage(s,changes){
  s=validate(s);
  if(!changes||typeof changes!=='object'||
     Object.keys(changes).some(k=>!['name','note','kind'].includes(k)))
   throw Error('Invalid Page metadata change');
  const page=s.pages.find(p=>p.id===s.activeId),patch={...changes};
  if([MIXED_TIMELINE,TIMELINE_SMU].includes(patch.kind)){
   if(!isMixedTimelineTemplate(page.template)){
    if(page.kind==='time'&&isLegacyNativeTime(page.timing))throw Error(legacyTimeEditMessage);
    for(const key of ['timing','dc','ivAlternate','dcAlternate','pulseAlternate','stress'])delete page[key];
    seedTimeline(page,page.terminals);
    page.name=patch.name??=MIXED_TIMELINE_KIND.label;
   }
   delete patch.kind;
  }
  if(patch.kind!==undefined){
   const kind=KINDS.find(row=>row.id===patch.kind);if(!kind)throw Error('Unknown test type');
   if(page.kind!==kind.id){
    if(page.kind==='time'&&isLegacyNativeTime(page.timing))throw Error(legacyTimeEditMessage);
    delete page.timing;
    delete page.dc;
    delete page.ivAlternate;
    delete page.dcAlternate;
    delete page.pulseAlternate;
   }
   page.kind=kind.id;page.testType=kind.testType;page.template=kind.id;
   if(patch.name===undefined)page.name=kind.label;
   // R-20261211-010: PUND is run as a Segment ARB pulse test.
   if(WAVEFORM_PRESETS[kind.id]){page.kind='pulse';page.testType='Pulse';page.timing=WAVEFORM_PRESETS[kind.id].timing();}
   // R-20261211-011: a dual-gate type is a DC test with the dual-gate terminals.
   const dualGateKind=DC_KIND_PRESETS.includes(kind.id)?kind.id:null;
   if(dualGateKind){page.kind='dc';page.testType='DC';}
   delete patch.kind;
   if(dualGateKind){
    Object.assign(page,patch);
    s=validate(s);if(DUAL_GATE_KINDS.includes(dualGateKind))s=dualGateBody(s);
    const converted=s.pages.find(p=>p.id===s.activeId);
    DC_TEMPLATE_PRESETS[dualGateKind](converted.dc);
    fillTemplateTypes(converted,dualGateKind);
    return validate(s);
   }
  }
  Object.assign(page,patch);
  return validate(s);
 }
 // R-20261211-019: Pulse I–V and the PMU waveform drive two pulse channels (gate and drain on one PMU card); any
 // other terminal is only a fixed SMU bias. A test that sweeps or generates a third terminal (dual-gate back gate)
 // cannot run as a pulse test, so those types are offered but not selectable. Returns {blocked:[types], terminal}.
 function ivTypeSupport(page){
  if(!page||!['dc','pulse'].includes(page.kind))return {blocked:[],terminal:null};
  // R-20261212-010: a stress–measure test measures with the SMU between stresses, so it stays a DC test.
  if(page.template==='pmu-smu-corun')return {blocked:['optimized','point-by-point','pulse'],terminal:null,reason:'并行采集需要双 PMU 的 Segment Arb 与独立 SMU'};
  if(['pmu-smu-hybrid','pmu-smu-interleave'].includes(page.template))return {blocked:['optimized','point-by-point','pulse'],terminal:null,reason:'混合测试固定使用分段 PMU 和段后 SMU 读数'};
  if(page.stress)return {blocked:['pulse','pulse-sequence'],terminal:null,reason:'应力–测量在两次应力之间用 SMU 直流测量'};
  const dc=page.kind==='dc'?page.dc:page.dcAlternate;
  let terminal=null;
  if(dc)for(const term of dcTerminals(page,dc)){
   const row=dc.terminals?.[term.logical];
   if(!row||term.resource==='GNDU'||['G','D'].includes(term.logical))continue;
   if(['X','P'].includes(row.role)||(row.segments||[]).some(segment=>segment.method==='generator')){terminal=term.logical;break;}
  }
  if(page.template==='dualgate-sync'){
   if(page.kind==='pulse'&&page.timing?.sequenceDrainBias)return {blocked:['pulse'],terminal:'B'};
   try{synchronousGateTiming(page,dc);return {blocked:['pulse'],terminal:'B'};}
   catch(error){return {blocked:['pulse','pulse-sequence'],terminal:'B',reason:error.message};}
  }
  if(!terminal&&page.template==='dualgate')terminal='B';
  return {blocked:terminal?['pulse','pulse-sequence']:[],terminal};
 }
 function setIvType(s,value){
  s=validate(s);
  const page=s.pages.find(p=>p.id===s.activeId);
  const support=ivTypeSupport(page);
  if(support.blocked.includes(value==='pulse-smu'?'pulse':value))throw Error(support.reason||'This test sweeps a third terminal, which a pulse test cannot drive');
  const pulseMode=value==='pulse'?'sweep':value==='pulse-smu'?'smu-sweep':value==='pulse-sequence'?'sequence':null;
  if(!['dc','pulse'].includes(page.kind)||(!DC_PRESETS.includes(value)&&!pulseMode))
   throw Error('Unknown I–V test type');
  const kind=pulseMode?'pulse':'dc';
  let mode=pulseMode;
  if(value==='pulse'){
   const timings=page.kind==='pulse'?page.timing:page.ivAlternate;
   if(timings?.testMode==='smu-sweep'||timings?.sweepMode==='smu-sweep')mode='smu-sweep';
  }
  if(page.kind!==kind){
   const previous=KINDS.find(row=>row.id===page.kind),next=KINDS.find(row=>row.id===kind);
   if(page.name===previous.label||(page.kind==='pulse'&&page.name==='脉冲扫描'))page.name=next.label;
   const alternate=page.ivAlternate;
   page.ivAlternate=kind==='pulse'?page.dc:page.timing;
   if(kind==='pulse'){
    page.timing=alternate?{...alternate}:null;
    delete page.dc;
   }else{
    page.dc=alternate||defaultDc(page);
    delete page.timing;
   }
   page.kind=kind;
   page.testType=next.testType;
   if(!page.template||['dc','pulse','iv'].includes(page.template))page.template=kind;
  }
  if(kind==='dc'&&page.dc.preset!==value){
   // R-20261209-028: switching between DC and DC Point By Point swaps whole settings, never carries
   // segments, ranges or dual sweep from one to the other.
   const other=page.dcAlternate;
   page.dcAlternate=page.dc;
   page.dc=other?.preset===value?other:{...defaultDc(page),preset:value};
  }
  else if(kind!=='dc'){
   // R-20261209-031: Pulse I–V and Arbitrary waveform are separate tests with separate settings (sampling,
   // ranges, load, channel...). The one not shown waits in page.pulseAlternate.
   const family=m=>m==='sequence'?'sequence':'sweep';
   if(mode==='sequence'&&page.template==='dualgate-sync'&&!page.timing?.sequenceDrainBias)
    page.timing=page.pulseAlternate?.sequenceDrainBias?page.pulseAlternate:synchronousGateTiming(page,page.ivAlternate);
   else if(!page.timing?.testMode||family(page.timing.testMode)!==family(mode)){
    const other=page.pulseAlternate;
    if(page.timing?.testMode)page.pulseAlternate=page.timing;
    if(other&&family(other.testMode)===family(mode))page.timing=other;
    // R-20261212-007: every route into the arbitrary waveform opens on the parent's defaults (the same
    // waveform, 10 mA range and automatic edges as a new arbitrary-waveform test); Pulse I–V on Spot mean.
    else page.timing=mode==='sequence'?arbParentTiming():{...clone(TIMED_DEFAULTS.pulse),mode:'spot'};
   }
   page.timing.testMode=mode;
   if(value!=='pulse-sequence')page.timing.autoRoutePulse=value==='pulse';
   if(mode==='sequence'&&!page.timing.arb){const parent=arbParentTiming();page.timing={...parent,...page.timing,arb:parent.arb};}
   if(mode==='sequence'&&!page.timing.currentRangeA)page.timing.currentRangeA=ARB_DEFAULT_CURRENT_RANGE_A;
  }
  return validate(s);
 }
 // A current-sourcing SMU always references GND, and no terminal may reference
 // a current source. Apply that automatically instead of rejecting the edit.
 function normalizeDcRefs(dc){
  const terminals=dc?.terminals||{};
  for(const row of Object.values(terminals))if(row?.mode==='current')row.ref='GND';
  for(const row of Object.values(terminals))if(row&&row.ref!=='GND'&&terminals[row.ref]?.mode==='current')row.ref='GND';
  return dc;
 }
 function editDc(s,settings){
  s=validate(s);
  const page=s.pages.find(p=>p.id===s.activeId);
  if(page.kind!=='dc')throw Error('Select a DC test');
  const dc=normalizeDcRefs(clone({...settings,bodyResource:page.dc.bodyResource,specIds:page.dc.specIds}));
  dcSummary(page,dc);
  page.dc=dc;
  return validate(s);
 }
 // Change the project-wide physical mapping as one validated configuration edit.
 // No instrument action is performed here. Other logical test parameters
 // remain with their logical terminals, not with the physical SMU.
 function remapProjectPort(state,logical,resource,available=null){
  const s=validate(state);
  if(!logicalsList.includes(logical)||typeof resource!=='string'||!validResource(resource))
   throw Error('Invalid terminal port');
  if(available!==null&&(!Array.isArray(available)||available.some(port=>typeof port!=='string'||!validResource(port))))
   throw Error('Invalid available ports');
  const previous=s.portMapping[logical];
  if(resource===previous)return s;
  // R-20261223-005: B takes the same ports as S, D and G. A test that cannot use a PMU body reports it (dcBodyIssue).
  const eligible=port=>validResource(port)&&(available===null||available.includes(port));
  if(!eligible(resource))throw Error('Port is not available for this terminal: '+resource);
  const displaced=resource==='None'?null:logicalsList.find(key=>key!==logical&&s.portMapping[key]===resource);
  const changed=[logical];
  s.portMapping[logical]=resource;
  if(displaced){
   s.portMapping[displaced]=eligible(previous)?previous:'None';
   changed.push(displaced);
  }
  // Clear stale DC body metadata even if an occupied body was displaced to
  // None or PMU. Otherwise legacy migration could restore that old port.
  if(changed.includes('B')){
   const value=validDcBody(s.portMapping.B)?s.portMapping.B:'None';
   for(const page of s.pages){
    const dc=page.kind==='dc'?page.dc:page.kind==='pulse'?page.ivAlternate:null;
    if(dc)dc.bodyResource=value;
    if(page.dcAlternate)page.dcAlternate.bodyResource=value;
   }
  }
  for(const key of changed)if(s.portMapping[key]==='None')for(const page of s.pages){
   const term=page.terminals.find(row=>row.logical===key);
   if(term)term.role='CONDITION';
  }
  return validate(s);
 }
 function editDcBody(s,resource){
  s=validate(s);
  if(!validDcBody(resource))throw Error('Select an SMU, GNDU or None for the body terminal');
  if(resource!=='None'&&['S','D','G'].some(key=>s.portMapping[key]===resource))
   throw Error('Resource already assigned: '+resource);
  s.portMapping.B=resource;
  for(const page of s.pages){
   const dc=page.kind==='dc'?page.dc:page.kind==='pulse'?page.ivAlternate:null;
   if(dc)dc.bodyResource=resource;
   if(page.dcAlternate)page.dcAlternate.bodyResource=resource;
  }
  return validate(s);
 }
 function editTiming(s,changes){
  s=validate(s);
  const p=s.pages.find(row=>row.id===s.activeId),defaults=TIMED_DEFAULTS[p.kind];
  if(!defaults||!changes||Object.keys(changes).some(key=>!Object.hasOwn(defaults,key)&&!(p.kind==='pulse'&&key==='windowStopUs')&&!(p.template==='smu-list-pulse'&&['listMaster','listFollowers','listEngine','listDelayMs','listTable'].includes(key))))
   throw Error('Invalid timing parameter');
  if(p.kind==='time'&&(isLegacyNativeTime(p.timing)||isLegacyNativeTime(changes)))throw Error(legacyTimeEditMessage);
  p.timing={...p.timing,...changes};
  if(p.kind==='pulse'&&changes.testMode==='smu-sweep'&&!Object.hasOwn(changes,'autoRoutePulse'))p.timing.autoRoutePulse=false;
  if(p.kind==='time')timedSummary(p.kind,p.timing,smuTimedContext(p));
  return validate(s);
 }
 function editDevice(s,changes,id){
  s=validate(s);
  if(!changes||typeof changes!=='object'||Object.keys(changes).some(k=>k!=='name'))
   throw Error('Invalid Device metadata change');
  const device=s.devices.find(row=>row.id===(id||s.activeDeviceId));
  if(!device)throw Error('Active Device missing');
  Object.assign(device,changes);return validate(s);
 }
 function editTarget(s,indexOrChanges,maybeChanges){
  s=validate(s);
  const index=typeof indexOrChanges==='number'?indexOrChanges:0;
  const changes=typeof indexOrChanges==='number'?maybeChanges:indexOrChanges;
  if(!Number.isInteger(index)||!changes||typeof changes!=='object'||
     Object.keys(changes).some(k=>!['name','logical','quantity','range'].includes(k)))
   throw Error('Invalid Target change');
  const page=s.pages.find(p=>p.id===s.activeId),target=page.targets[index];
  if(!target)throw Error('Target missing');
  Object.assign(target,changes);page.target={...page.targets[0]};
  return validate(s);
 }
 function addTarget(s){
  s=validate(s);const page=s.pages.find(p=>p.id===s.activeId);
  if(page.targets.length>=16)throw Error('Maximum 16 measurement targets');
  let index=page.targets.length+1,name='I'+index;
  while(page.targets.some(row=>row.name===name)){index++;name='I'+index;}
  const available=page.terminals.find(t=>!['None','GNDU'].includes(t.resource));
  if(!available)throw Error('No assigned SMU is available for a measurement target');
  let targetIndex=1;while(page.targets.some(row=>row.id==='target-'+targetIndex))targetIndex++;
  const id='target-'+targetIndex;
  page.targets.push({id,name,logical:available.logical,quantity:'Current',range:'auto'});
  page.target={...page.targets[0]};return validate(s);
 }
 function removeTarget(s,index){
  s=validate(s);const page=s.pages.find(p=>p.id===s.activeId);
  if(!Number.isInteger(index)||index<0||index>=page.targets.length)throw Error('Target missing');
  if(page.targets.length<=1)throw Error('At least one measurement target must remain');
  page.targets.splice(index,1);page.target={...page.targets[0]};return validate(s);
 }
 function addVariable(s){
  s=validate(s);
  const vars=s.pages.find(p=>p.id===s.activeId).variables;
  if(vars.length>=32)throw Error('Maximum 32 Page variables');
  let index=vars.length+1;
  while(vars.some(row=>row.name==='var'+index))index++;
  vars.push({name:'var'+index,value:'0',unit:'V'});
  return validate(s);
 }
 function editVariable(s,index,changes){
  s=validate(s);
  if(!Number.isInteger(index)||!changes||typeof changes!=='object'||
     Object.keys(changes).some(k=>!['name','value','unit'].includes(k)))
   throw Error('Invalid Page variable change');
  const vars=s.pages.find(p=>p.id===s.activeId).variables;
  if(index<0||index>=vars.length)throw Error('Page variable missing');
  Object.assign(vars[index],changes);
  return validate(s);
 }
 function removeVariable(s,index){
  s=validate(s);
  const vars=s.pages.find(p=>p.id===s.activeId).variables;
  if(!Number.isInteger(index)||index<0||index>=vars.length)
   throw Error('Page variable missing');
  vars.splice(index,1);
  return validate(s);
 }
 function edit(s,logical,values){
  s=validate(s);
  const p=s.pages.find(x=>x.id===s.activeId),t=p.terminals.find(x=>x.logical===logical);
  if(!t||!values||Object.keys(values).some(key=>![
   'resource','sourceMode','role','bias','start','stop','step','compliance','complianceMode','rangeMode','rangeValue'
  ].includes(key)))throw Error('Invalid terminal change');
  Object.assign(t,values);
  if(Object.hasOwn(values,'resource'))s.portMapping[logical]=values.resource;
  if(values.sourceMode&&t.role!=='CONDITION'){
   // Changing source quantity must reset all associated sweep segment units.
   const key=t.role==='X'?'xSegments':'pSegments';
   p.sweep[key]=[segment(values.sourceMode,t.role)];
  }
  if(values.sourceMode){
   // Source units have changed (volts versus amperes), so retaining a
   // voltage sweep 0..2 as a 0..2 A sweep would violate the hardware
   // envelope. Reset ALL incompatible numeric quantities atomically.
   if(values.sourceMode==='current')Object.assign(t,{
    bias:'0',start:'0',stop:'0.01',step:'0.001',compliance:'2',
    rangeMode:'auto',rangeValue:'2'
   });else Object.assign(t,{
    bias:'0',start:'0',stop:'2',step:'0.1',compliance:'0.01',
    rangeMode:'auto',rangeValue:'1e-6'
   });
  }
  if(values.resource==='None')for(const page of s.pages)
   page.terminals.find(term=>term.logical===logical).role='CONDITION';
  if(values.role&&values.role!=='CONDITION')for(const other of p.terminals)
   if(other!==t&&other.role===values.role)other.role='CONDITION';
  return validate(s);
 }
 function editSweep(s,changes){
  s=validate(s);
  if(!changes||typeof changes!=='object'||Object.keys(changes).some(k=>!sweepKeys.includes(k)))
   throw Error('Invalid sweep setting');
  const p=s.pages.find(x=>x.id===s.activeId);
  Object.assign(p.sweep,changes);
  if(Object.prototype.hasOwnProperty.call(changes,'pointDelay')){
   for(const row of [...p.sweep.xSegments,...p.sweep.pSegments])row.delayMs=String(changes.pointDelay);
  }
  return validate(s);
 }
 function orientSegmentStep(row){
  const direction=Math.sign(numeric(row.stop,'stop')-numeric(row.start,'start'));
  const step=numeric(row.step,'step');
  if(direction&&step&&Math.sign(step)!==direction)row.step=String(-step);
 }
 function connectFollowingSegments(list,index){
  for(let i=index+1;i<list.length;i++){
   const row=list[i];
   const singlePoint=Number(row.start)===Number(row.stop)&&Number(row.step)===0;
   row.start=list[i-1].stop;
   if(singlePoint)row.stop=row.start;
   if(Number(row.start)===Number(row.stop))row.step='0';
   orientSegmentStep(row);
  }
 }
 function editSegment(s,axis,index,changes){
  s=validate(s);
  if(!['X','P'].includes(axis)||!Number.isInteger(index)||!changes||
     Object.keys(changes).some(k=>!segmentKeys.includes(k)))throw Error('Invalid sweep segment change');
  const p=s.pages.find(x=>x.id===s.activeId),list=p.sweep[axis==='X'?'xSegments':'pSegments'];
  if(index<0||index>=list.length)throw Error('Sweep segment missing');
  const row=list[index];
  Object.assign(row,changes);
  if(['start','stop','step'].some(key=>Object.hasOwn(changes,key))){
   if(!Object.hasOwn(changes,'step')&&numeric(row.start,'start')===numeric(row.stop,'stop'))
    row.step='0';
   orientSegmentStep(row);
   if(Object.hasOwn(changes,'stop'))connectFollowingSegments(list,index);
  }
  return validate(s);
 }
 function addSegment(s,axis){
  s=validate(s);
  if(!['X','P'].includes(axis))throw Error('Unknown sweep axis');
  const p=s.pages.find(x=>x.id===s.activeId),list=p.sweep[axis==='X'?'xSegments':'pSegments'];
  if(list.length>=64)throw Error('Maximum 64 segments per axis');
  const terminal=p.terminals.find(t=>t.role===axis&&t.resource!=='None');
  const next=segment(terminal?.sourceMode||'voltage',axis);
  next.delayMs=String(p.sweep.pointDelay??'20');
  const last=list[list.length-1];
  next.start=last.stop;
  next.stop=next.start;
  next.step='0'; // A one-point segment must use step=0, per the KXCI planner.
  list.push(next);
  return validate(s);
 }
 function removeSegment(s,axis,index){
  s=validate(s);
  if(!['X','P'].includes(axis)||!Number.isInteger(index))throw Error('Invalid sweep axis/index');
  const p=s.pages.find(x=>x.id===s.activeId),list=p.sweep[axis==='X'?'xSegments':'pSegments'];
  if(index<0||index>=list.length)throw Error('Sweep segment missing');
  if(list.length<=1)throw Error('At least one segment must remain');
  list.splice(index,1);
  if(index>0)connectFollowingSegments(list,index-1);
  return validate(s);
 }
 // Core owns the canonical DataTable buffer and the drawing engine.
 // A curve reads bounded, immutable column slices instead of copying a whole
 // Artifact with artifacts.get(). Display decimation never changes raw data.
 function timePlotSignals(signals,axis){
  if(!Array.isArray(signals)||!['it','vt'].includes(axis))return null;
  const quantity=axis==='it'?'I':'V',roles={d:'drain',g:'gate',s:'source',b:'body'};
  return [...new Set(signals)].filter(signal=>typeof signal==='string'&&signal.length===2&&
   signal[0]===quantity&&Object.prototype.hasOwnProperty.call(roles,signal[1]))
   .map(signal=>({signal,key:roles[signal[1]]+(quantity==='I'?'CurrentA':'VoltageV')}));
 }
 // One source contract for compatibility previews, full CSV, and viewport queries.
 function* plotPlans(refs,store,{axis='iv',target=null}={}){
  if(!Array.isArray(refs)||!store?.columnMetadata||!store?.readColumnRange)return;
  const xy=parseXyKind(axis);
  const plotRefs=refs.flatMap(ref=>{
   const signals=xy?xy.y.map(key=>({signal:XY_SIGNALS[key][0],key})):timePlotSignals(ref?.timeSignals,axis);
   return signals?signals.map(plotSignal=>({...ref,plotSignal})): [ref];
  });
  for(const ref of plotRefs){
   if(!ref||!ref.artifactId||ref.excluded===true)continue;
   const id=String(ref.artifactId),cols=store.columnMetadata(id);
   if(!Array.isArray(cols)||!cols.length)continue;
   // Co-run timeS is a convenience alias on two independent clocks. A
   // generic time chart cannot silently overlay them. Explicit column pairs
   // are resolved inside each original table, never across instruments.
   const coRunClock=ref.meta?.metadata?.timeOrigin;
   if(['pmu-card-clock','smu-host-call-clock'].includes(coRunClock)&&(!xy||xy.x==='timeS'||xy.y.includes('timeS')))continue;
   const norm=c=>String(c.key||c.name||c.id||'').toLowerCase().replace(/[^a-z0-9]/g,'');
   const choose=(keys,role,allowRole=true)=>cols.find(c=>keys.includes(norm(c)))||
    (allowRole?cols.find(c=>c.role===role):null);
   const xkeys={
    iv:['drainvoltagev','vdset','vd','voltage','vds','drainvoltage','x'],
    transfer:['gatevoltagev','vg','vgs','gatevoltage'],
    it:['times','time','elapsedseconds','seconds','t'],
    vt:['times','time','elapsedseconds','seconds','t'],rt:['times','time','elapsedseconds','seconds','t'],target:[]
   };
   if(!xy&&!Object.prototype.hasOwnProperty.call(xkeys,axis))throw Error('Unknown graph axis');
   // R-20261210-020: a PMU record is a pulse record even when its V or I column was not saved.
   const pulse=cols.some(c=>['pulsevoltagev','pulsecurrenta'].includes(norm(c)));
   if(pulse&&axis==='transfer')continue;
   const targetCols=axis==='target'&&target?Object.fromEntries([...new Set([...Object.values(target.inputs).map(v=>v.key),...(target.pFilter?[target.pFilter.key]:[])])].map(key=>[key,cols.find(c=>norm(c)===key.toLowerCase())])):null;
   if(axis==='target'&&(!targetCols||Object.values(targetCols).some(c=>!c)))continue;
   // R-20261210-020: X is the level that was set (the 4200A outputs what it is told); the measured
   // voltage is the fallback for records saved before set levels were kept.
   const planned=axis==='iv'?choose(pulse?['plannedxvoltagev']:['planneddrainvoltagev'],null,false):axis==='transfer'?choose(['plannedgatevoltagev'],null,false):null;
   const x=xy?choose([xy.x.toLowerCase()],null,false):axis==='target'?Object.values(targetCols)[0]:planned||(pulse?choose(axis==='iv'?['pulsevoltagev']:xkeys[axis],'x',false):choose(xkeys[axis],'x',axis==='iv'));
   const meanColumn={it:'retentionmeana',vt:'retentionmeanv',rt:'retentionmeanresistanceohm'}[axis];
   const mean=meanColumn&&choose([meanColumn],'y',false);
   const y=mean||(axis==='target'?x:axis==='rt'?choose(['retentionresistanceohm'],'y',false):ref.plotSignal?choose([ref.plotSignal.key.toLowerCase()],'y',false):pulse?choose(axis==='vt'?['pulsevoltagev']:['pulsecurrenta'],'y',false):axis==='vt'?choose(['drainvoltagev','measuredvoltagev','measuredvoltage','voltagev','voltage','vd'],'y',false):
    choose(['draincurrenta','id','current','ids','i','draincurrent','y'],'y',axis!=='it'));
      if(!x||!y||(axis!=='target'&&x===y))continue;
   const total=Math.min(...(targetCols?Object.values(targetCols):[x,y]).map(c=>Number(c.length)||0));
   // R-20261208-014: against time, the cycles of one run follow each other; split them and the curve looks broken.
   const timeAxis=['it','vt','rt'].includes(axis)||['times','corunpmutimes','corunhostbegins','corunhostends'].includes(norm(x||{}));
   const groupCols=Object.fromEntries((target?.needsVector?[...TARGET_GROUP_KEYS,'sequence']:[...(timeAxis?[]:['cycle']),'pPoint','pVoltageV','pRepeat','xRepeat',...(pulse?['xSegment']:[])]).map(k=>[k,cols.find(c=>norm(c)===k.toLowerCase()&&Number(c.length)>=total)]).filter(([,c])=>c));
   if(!Number.isSafeInteger(total)||total<=0)continue;
   // Span the entire raw table, not just the first 65536 rows. All accesses
   // use the DKDS Data Center bounded column-read interface; no artifacts.get().
   const vectorMode=axis==='target'&&target?.needsVector===true;
   if(vectorMode&&(total>250000||Object.values(targetCols).some(c=>Number(c.length)!==total)))continue;
   yield {ref,id,x,y,total,targetCols,groupCols,vectorMode,axis,target};
  }
 }
 function curvesFromArtifacts(refs,store,{maxRead=65536,maxDisplay=8192,axis='iv',target=null}={}){
  const out=[];
  if(!Array.isArray(refs)||!store?.columnMetadata||!store?.readColumnRange)return out;
  const budget=Math.max(1,Math.min(65536,Math.floor(Number(maxRead)||65536)));
  const display=Math.max(4,Math.min(16384,Math.floor(Number(maxDisplay)||8192)));
  for(const {ref,id,x,y,total,targetCols,groupCols,vectorMode} of plotPlans(refs,store,{axis,target})){
   const limit=vectorMode?total:Math.min(budget,total);
   const windows=vectorMode?Math.ceil(total/4096):total<=limit?1:Math.min(32,Math.max(2,Math.ceil(total/limit)));
   const baseSize=Math.floor(limit/windows),extra=limit%windows;
   const spans=[];
   let cursor=0;
   for(let i=0;i<windows;i++){
    const size=baseSize+(i<extra?1:0);
    if(!size)continue;
    const ideal=windows===1?0:Math.round(i*(total-size)/(windows-1));
    const start=vectorMode?cursor:Math.max(cursor,Math.min(total-size,ideal));
    spans.push({start,limit:size});
    cursor=start+size;
   }
   const sampled=[],vectorRows=[];
   let readRows=0,vectorReadFailed=false;
   for(const span of spans){
    const read=c=>store.readColumnRange(id,c.id||c.key,span)?.values;
    const isColumn=v=>Array.isArray(v)||ArrayBuffer.isView(v);
    const columns=targetCols?Object.fromEntries(Object.entries(targetCols).map(([k,c])=>[k,read(c)])):{x:read(x),y:read(y)};
    const values=Object.values(columns);if(values.some(v=>!isColumn(v)))continue;
    const groups=Object.fromEntries(Object.entries(groupCols).map(([k,c])=>[k,read(c)]).filter(([,v])=>isColumn(v)&&v.length>=Math.min(span.limit,...values.map(x=>x.length))));
    const count=Math.min(span.limit,...values.map(v=>v.length));readRows+=count;
    if(vectorMode){if(count!==span.limit||Object.keys(groups).length!==Object.keys(groupCols).length){vectorReadFailed=true;break;}for(let j=0;j<count;j++)vectorRows.push(Object.fromEntries([...Object.entries(columns),...Object.entries(groups)].map(([k,v])=>[k,v[j]])));continue;}
    for(let j=0;j<count;j++){
     let point;if(targetCols){point=evaluateTargetPoint(target,Object.fromEntries(Object.entries(columns).map(([k,v])=>[k,v[j]])));}else{
      const vx=columns.x[j],vy=columns.y[j];if(vx==null||vy==null||vx===''||vy==='')continue;point={x:Number(vx),y:Number(vy)};
     }
     if(point&&Number.isFinite(point.x)&&Number.isFinite(point.y)){
      const group=Object.entries(groups).filter(([,v])=>v[j]!=null&&v[j]!==''&&Number.isFinite(Number(v[j]))).map(([k,v])=>k+'='+v[j]).join(' / ');
      sampled.push({index:span.start+j,point,group});
     }
    }
   }
   if(vectorMode&&!vectorReadFailed&&readRows===total&&vectorRows.length===total){
    let result;try{result=targetVectorRows(target,vectorRows);}catch{continue;}
    let segment=0,previous='';for(let i=0;i<result.length;i++){const p=result[i],row=vectorRows[i];const key=JSON.stringify(TARGET_GROUP_KEYS.map(k=>row[k]??null));if(key!==previous||i>0&&row.sequence!=null&&vectorRows[i-1].sequence!=null&&Number(row.sequence)!==Number(vectorRows[i-1].sequence)+1){segment++;previous=key;}if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)){segment++;continue;}sampled.push({index:i,point:{x:p.x,y:p.y},group:TARGET_GROUP_KEYS.filter(k=>row[k]!=null&&row[k]!=='').map(k=>k+'='+row[k]).join(' / ')+' #'+segment});}
   }
   if(!sampled.length)continue;
   const partitions=new Map();for(const item of sampled){if(!partitions.has(item.group))partitions.set(item.group,[]);partitions.get(item.group).push(item);}
   for(const [group,series] of partitions){
   const chosen=[],seen=new Set();
   function keep(entry){
    if(entry&&!seen.has(entry.index)){seen.add(entry.index);chosen.push(entry);}
   }
   // Chronological min/max decimation retains local extrema of the rows
   // actually inspected. Unsampled gaps are NEVER represented as full coverage.
   keep(series[0]);
   const groups=Math.max(1,Math.floor((Math.max(4,Math.floor(display/partitions.size))-2)/2));
   const groupStep=Math.max(1,Math.ceil(series.length/groups));
   for(let start=0;start<series.length;start+=groupStep){
    const block=series.slice(start,start+groupStep);
    let lo=block[0],hi=block[0];
    for(const point of block){
     if(point.point.y<lo.point.y)lo=point;
     if(point.point.y>hi.point.y)hi=point;
    }
    for(const entry of [lo,hi].sort((a,b)=>a.index-b.index))keep(entry);
   }
   keep(series[series.length-1]);
   chosen.sort((a,b)=>a.index-b.index);
   const partial=readRows<total;
   const signal=ref.plotSignal?.signal,curveId=signal?id+':'+signal:id;
   out.push({id:partitions.size>1?curveId+':'+group:curveId,artifactId:id,seriesGroup:partitions.size>1?group:'',seriesSignal:signal,seriesResource:ref.meta?.metadata?.pulseResource,label:String(ref.name||id)+(signal?' · '+signal:'')+(partitions.size>1?' · '+group:'')+
     (partial?' (preview '+readRows+'/'+total+')':''),
    points:chosen.map(x=>x.point),...(axis==='target'?{target:{x:target.x,y:target.y}}:{}),
    source:{artifactId:id,kind:'dkds-artifact-bounded-preview',
     totalRows:total,readRows,displayRows:chosen.length,truncated:partial,
     coverage:partial?'stratified-intervals':'all-rows',
     windows:spans.map(x=>({start:x.start,rows:x.limit}))}});
   }
  }
  return out;
 }
 // R-20261210-014: where an SMU pulse module call stands by its plan (no data is read until it
 // ends). Returns the segment now running, how many there are and the seconds left, or reading
 // once the planned time has passed.
 function smuPulseProgress(timer,now=Date.now()){
  if(!timer||!(timer.pointMs>0)||!(timer.points>0)||!Array.isArray(timer.segmentEnds)||!timer.segmentEnds.length)return null;
  const elapsed=Math.max(0,now-timer.startedAt),total=timer.points*timer.pointMs;
  const done=Math.min(timer.points,Math.floor(elapsed/timer.pointMs)),at=timer.segmentEnds.findIndex(end=>done<end);
  return {segment:at<0?timer.segmentEnds.length:at+1,segments:timer.segmentEnds.length,
   leftS:Math.max(0,Math.ceil((total-elapsed)/1000)),reading:elapsed>=total};
 }
 const api=Object.freeze({dcBodyIssue,gridLevel,interleavePlan,segmentAt,STRESS_TEMPLATES,STRESS_DEFAULTS,stressDefaults,normalizeStress,stressSchedule,stressStageTiming,stressCheck,editStress,WAVEFORM_TEMPLATES,templateOf,catalogTemplateOf,displayTemplateOf,MIXED_TIMELINE_KIND,isMixedTimelineTemplate,mixedSinglePmu,timelineRoute,timelineIssue,stepColumns,STEP_DEFAULTS,compileSteps,resolveSteps,stepIssue,inspectSteps,stepsOf,stepsLike,editSteps,templateLabel,parentOf,parentLabel,PE_PULSE_READ,arbPulseParts,resizeArbSegment,fitArbPulses,pmuPresetEdges,resolveTimeBias,resolveTimingVoltages,peWriteLevels,autoEdgeUs,arbLevelRows,arbFromLevelRows,removeRoutine,ivTypeSupport,PE_DEFAULTS,peParams,peProgram,peTiming,peMatches,ENDURANCE_DEFAULTS,enduranceParams,enduranceCheckpoints,enduranceProgram,enduranceTiming,enduranceMatches,TEST_CATEGORIES,testCategories,PUND_DEFAULTS,PUND_PULSES,pundParams,pundWindows,pundArb,pundRateHz,pundTiming,pundMatches,formatDataColumn,formatSignificant,smuPulseProgress,switchTimeMode,dcXRange,pulseOutputQuantities,dualSegmentRows,bipolarSegmentRows,SWEEP_DIRECTIONS,pulseDualSettings,KINDS,PLOT_KINDS,CORUN_PLOT_KINDS,XY_SIGNALS,outputColumn,dcOutputsKind,parseXyKind,isPlotKind,DC_PRESETS,DC_METHODS,dcMethods,dcTerminals,dcOutputs,dcTargetColumns,evaluateTargetPoint,targetForAxis,targetExportRows,targetVectorRows,dcSummary,dcExpression,dcAffine,generatorEvaluator,setIvType,editDc,editDcBody,remapProjectPort,initial,validate,add,editSmuIntegration,addDevice,selectDevice,addRoutine,selectRoutine,renameTreeItem,setRoutineLoops,remove,select,editPage,editDevice,editTiming,timeEventSchedule,timedSummary,smuPulseSummary,pulseSweepSettings,pmuSweepRequirement,pulseSweepSegments,pulseCompanion,SMU_PULSE_DEFAULTS,TIME_PMU_MODE,defaultPmuTimeSettings,templateSnapshot,insertSetup,duplicateSetup,orderedBlock,reorderSiblings,reorderTests,moveRoutinePage,pulseSecondarySettings,timeGrid,timePreviewGrid,smuTimedPlan,smuTimedTerminals,smuListPulseSelection,smuListMembers,readChoices,readSignals,readUnknown,readsTerminal,stepSignals,smuListRead,smuListSignals,smuListEvent,smuListTiming,smuTimedUsesBody,smuTimedContext,smuTimedRange,migrateTimeMode,isLegacyNativeTime,legacyTimeShape,applyLegacyTime,legacyTimePlan,legacyPlanIssue,legacyTimeEditMessage,SMU_TIMED_MODE,SMU_TIMED_MAX_ROWS,timeGroundNodes,timeReference,SMU_INTEGRATION_PLC,editTarget,addTarget,removeTarget,addVariable,editVariable,removeVariable,edit,editSweep,editSegment,addSegment,removeSegment,summary,pointAt,visible:p=>p.terminals.filter(t=>!['None','GNDU'].includes(t.resource)),curvesFromArtifacts,plotPlans,timePlotSignals});
 if(typeof window==='undefined')globalThis.DKTSPlotWorkerModel=api;
 else window.DKDSPluginModules.define('com.dkts.keithley-4200','model',api,{replace:true});
})();

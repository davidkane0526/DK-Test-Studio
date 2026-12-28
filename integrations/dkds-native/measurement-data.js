(() => {
 'use strict';
 // Converts only real, completed/stopped KXCI TI responses into a canonical
 // DKDS DataTable. No planned/simulated values can cross this write boundary.
 const OWNER='com.dkts.keithley-4200';
 const TIMED_SIGNALS=['drainCurrentA','drainVoltageV','gateCurrentA','gateVoltageV','sourceCurrentA','sourceVoltageV'];
 const ALWAYS_KEPT=new Set(['sequence','timeS','drainVoltageV','drainCurrentA']);
 // R-20261209-006: compliance flags appear only when the test asks for them; the raw KXCI responses keep the instrument's letters.
 const COMPLIANCE_COLUMNS=new Set(['complianceFlag','complianceRole','measurementStatus','drainStatus','gateStatus','sourceStatus','bodyStatus','measurementStatusByRole']);
 const FIELDS=[
  ['sequence','Index','','index'],['routineSequence','Routine Index','','index'],['routineCycle','Routine Cycle','','index'],['stageIndex','Stage','','index'],['timeSegment','Time Segment','','index'],['timeS','Time','s','x'],
  ['plannedTimeS','Time set','s','raw'],
  ['corunPmuTimeS','PMU Card Time','s','x'],['corunHostBeginS','SMU Host Call Start','s','x'],['corunHostEndS','SMU Host Call End','s','raw'],['corunStatusRaw','Native Status','','raw'],['corunStatusBefore','PMU Before Read','','raw'],['corunStatusAfter','PMU After Read','','raw'],['corunSlot','SMU Read Slot','','index'],['corunKind','SMU Row Kind','','raw'],['corunRunSequence','Co-run Index','','index'],
  ['interleavePoint','Interleave Point','','index'],['programmedGatePmuV','PMU Vg set','V','raw'],
  ['programmedBodyPmuV','PMU Vb set','V','raw'],['programmedDrainSmuV','SMU Vd set','V','raw'],
  ['segmentStartS','Segment Start','s','raw'],['plannedSegmentStartS','Segment Start set','s','raw'],['segmentWidthS','Segment Width','s','raw'],['readDurationS','Read Duration','s','raw'],
  ['retentionTriggerS','Read Trigger','s','raw'],['retentionInstrumentTimeS','Instrument Time','s','raw'],
  ['retentionRead','Read Window','','index'],['retentionOffsetS','Time in Read Window','s','raw'],
  ['retentionExpectedSamples','Planned Window Samples','','raw'],
  ['retentionMeanA','Window Mean I','A','derived'],['retentionMeanV','Window Mean V','V','derived'],['retentionMeanCount','Samples in Mean','','derived'],
  ['retentionMeanResistanceOhm','Window Mean R','Ohm','derived'],['retentionResistanceOhm','R','Ohm','derived'],['pulseAutoLoadOhms','Auto Load','Ohm','raw'],['pundChargeC','Q','C','derived'],['enduranceCycle','Endurance Cycle','','derived'],['peFieldKVcm','E','kV/cm','derived'],['pePolarizationUCcm2','P','µC/cm²','derived'],['peWriteV','V write','V','derived'],['peReadConductanceS','G read','S','derived'],['sampleStartS','Host Sample Start','s','raw'],['sampleWindowOverrun','Sample Window Overrun','','raw'],
  ['plannedXCurrentA','Xsweep I set','A','raw'],['plannedPCurrentA','Psweep I set','A','raw'],['xCurrentA','Xsweep I','A','raw'],['pCurrentA','Psweep I','A','raw'],
  ['plannedSourceVoltageV','Vs set','V','raw'],['plannedDrainVoltageV','Vd set','V','raw'],['plannedGateVoltageV','Vg set','V','raw'],
  ['plannedSourceCurrentA','Is set','A','raw'],['plannedDrainCurrentA','Id set','A','raw'],['plannedGateCurrentA','Ig set','A','raw'],
  ['plannedXVoltageV','Xsweep V set','V','raw'],['plannedPVoltageV','Psweep V set','V','raw'],
  ['plannedPBaseV','Psweep Base set','V','raw'],['plannedPPeakV','Psweep Peak set','V','raw'],
  ['pulseChannelSequence','Channel Index','','index'],['pulseRunSequence','Task Index','','index'],
  ['pulseLowVoltageV','V pulse low','V','raw'],['pulseLowCurrentA','I pulse low','A','raw'],['pulseLowTimeS','Time in Pulse Low','s','raw'],
  ['pulseVoltageV','Vpulse','V','x'],['pulseCurrentA','Ipulse','A','y'],
  ['drainVoltageV','Vd','V','x'],['drainCurrentA','Id','A','y'],
  ['gateVoltageV','Vg','V','group'],['gateCurrentA','Ig','A','y'],
  ['sourceVoltageV','Vs','V','group'],['sourceCurrentA','Is','A','y'],['bodyVoltageV','Vb','V','group'],['bodyCurrentA','Ib','A','y'],
  ['xVoltageV','Xsweep V','V','x'],['pVoltageV','Psweep V','V','group'],
  ['cycle','Cycle','','index'],['xRepeat','Xsweep Repeat','','index'],
  ['xSegment','Xsweep Segment','','index'],['point','Xsweep Point','','index'],
  ['pRepeat','Psweep Repeat','','index'],['pSegment','Psweep Segment','','index'],
  ['pPoint','Psweep Point','','index'],
  ['complianceFlag','Compliance','','raw'],['instrumentSample','Instrument Sample','','index'],['eventIndex','Event','','index']
 ];
 // Positive source-published scientific values only; axis roles may be reassigned.
 const PUBLIC_SCIENCE=new Map(Object.entries({
  measured:'drainVoltageV drainCurrentA gateVoltageV gateCurrentA sourceVoltageV sourceCurrentA bodyVoltageV bodyCurrentA pulseVoltageV pulseCurrentA pulseLowVoltageV pulseLowCurrentA xVoltageV pVoltageV xCurrentA pCurrentA',
  timing:'timeS corunPmuTimeS corunHostBeginS corunHostEndS pulseLowTimeS retentionOffsetS',
  index:'sequence timeSegment routineSequence routineCycle stageIndex eventIndex cycle xRepeat pRepeat xSegment pSegment point pPoint instrumentSample corunSlot corunRunSequence interleavePoint pulseChannelSequence pulseRunSequence retentionRead',
  derived:'pundChargeC enduranceCycle peFieldKVcm pePolarizationUCcm2 peWriteV peReadConductanceS retentionMeanA retentionMeanV retentionMeanCount retentionMeanResistanceOhm retentionResistanceOhm'
 }).flatMap(([kind,keys])=>keys.split(' ').map(key=>[key,kind])));
 const STRINGS=[
  ['pulseResource','Pulse Channel'],['pulseMode','Pulse Mode'],['pulseProgram','Pulse Program'],['pulseStatusRaw','Pulse Status Raw'],['pulseLowStatusRaw','Pulse Low Status Raw'],
  ['corunChannel','Co-run Channel'],['corunQuantity','Read Quantity'],['corunMetadata','KULT Raw Metadata'],['timeOrigin','Time Origin'],['source','Source'],['measurementStatus','Status'],['measurementCompleteness','Completeness'],
  ['complianceRole','Compliance Port'],['rawKxciResponse','KXCI Raw'],
  ['rawKxciResponses','KXCI Raw by Port JSON'],
  ['measurementStatusByRole','Status by Port JSON'],
  ['measurementOrder','Port Order JSON'],
  // Rev F 5-2: every SMU reading carries a status letter (N normal, C in
  // compliance). Flat per-port columns let the Data Center filter/plot points
  // without parsing the JSON column above.
  ['drainStatus','Status D'],['gateStatus','Status G'],['sourceStatus','Status S'],['bodyStatus','Status B']
 ];
 const STATUS_ROLES=Object.freeze({drainStatus:'drain',gateStatus:'gate',sourceStatus:'source',bodyStatus:'body'});
 // Per-point status as the instrument reported it; missing/unknown stays ''.
 function pointStatus(row,role){const v=row?.measurementStatusByRole?.[role];return v==='N'||v==='C'?v:v?'unknown':'';}
 function statusSummary(rows){
  const byRole={};let compliancePoints=0,unknownPoints=0;
  for(const row of rows){
   if(row.measurementStatus==='C')compliancePoints++;else if(row.measurementStatus!=='N')unknownPoints++;
   for(const role of Object.values(STATUS_ROLES))if(pointStatus(row,role)==='C')byRole[role]=(byRole[role]||0)+1;
  }
  const first=rows.findIndex(row=>row.measurementStatus==='C');
  return Object.freeze({compliancePoints,unknownPoints,complianceByRole:Object.freeze(byRole),firstComplianceSequence:first<0?null:rows[first].sequence});
 }
 const safeId=value=>String(value||'').trim();
 // R-20261210-018/019/023: column names are plain ASCII (Origin reads them) with the accepted symbols.
 // What was set is the bare symbol (a voltage source sets Vd, a current source sets Id). When the
 // same quantity is also read back, the reading is "Vd real" / "Id real"; a quantity that was not
 // set keeps the bare symbol (the current measured on a voltage source is Id).
 // A sweep or pulse column takes its terminal; only with no known terminal does it say Xsweep / Psweep.
 const SYMBOLS=Object.freeze({D:['Vd','Id'],G:['Vg','Ig'],S:['Vs','Is'],B:['Vb','Ib']});
 const ROLE_LETTER=Object.freeze({drain:'D',gate:'G',source:'S',body:'B'});
 // A terminal sources voltage unless its saved DC row says current (PMU and SMU pulses source voltage).
 const sourcesCurrent=(terminal,scope)=>scope?.settings?.dc?.terminals?.[terminal]?.mode==='current';
 const setName=symbol=>voltage=>voltage?symbol[0]:symbol[1];
 const readName=(terminal,voltage,scope)=>{
  const symbol=SYMBOLS[terminal],sourced=sourcesCurrent(terminal,scope)?!voltage:voltage;
  return (voltage?symbol[0]:symbol[1])+(sourced?' real':'');
 };
 const MEASURED_KEY=/^(drain|gate|source|body)(Voltage|Current)/;
 const PLANNED=/^planned(Drain|Gate|Source|Body)(Voltage|Current)/;
 const ROLE_TERMINAL=Object.freeze({Drain:'D',Gate:'G',Source:'S',Body:'B'});
 function sweepTerminal(role,scope){
  const saved=Object.entries(scope?.settings?.dc?.terminals||{}).find(([,row])=>row?.role===role)?.[0];
  // A Pulse I–V sweeps its pulse terminal; its companion (Psweep) is timing.secondary.
  const timing=scope?.settings?.kind==='pulse'?scope.settings.timing:null;
  const pulse=timing?(role==='X'?timing.terminal:timing.secondary?.terminal):null;
  return scope?.sweepTerminals?.[role]||saved||pulse||null;
 }
 function pulseTerminal(scope){
  if(scope&&Object.hasOwn(scope,'pulseTerminal'))return scope.pulseTerminal;
  const timing=scope?.settings?.timing;
  return (scope?.settings?.kind==='time'?timing?.pmu?.terminal:timing?.terminal)||null;
 }
 function columnName(key,name,scope){
  if(key==='timeS')return 'Time';
  const read=MEASURED_KEY.exec(key);
  if(read)return readName(ROLE_LETTER[read[1]],read[2]==='Voltage',scope);
  if(key==='plannedTimeS')return 'Time set';
  const planned=PLANNED.exec(key);
  if(planned)return setName(SYMBOLS[ROLE_TERMINAL[planned[1]]])(planned[2]==='Voltage');
  const sweep=/^(planned)?([xpXP])(Voltage|Current)/.exec(key);
  if(sweep){
   const terminal=sweepTerminal(sweep[2].toUpperCase(),scope),symbol=SYMBOLS[terminal];
   return symbol?sweep[1]?setName(symbol)(sweep[3]==='Voltage'):readName(terminal,sweep[3]==='Voltage',scope):name;
  }
  const pulse=/^pulse(Voltage|Current)/.exec(key);
  if(pulse){
   const terminal=pulseTerminal(scope);
   return SYMBOLS[terminal]?readName(terminal,pulse[1]==='Voltage',scope):pulse[1]==='Voltage'?'Vpulse':'Ipulse';
  }
  return name;
 }
 // R-20261201-013 (FS-Pro organisation): one test = one X axis. DC tables use the
 // Xsweep terminal's voltage, time tests use the measurement time; a Psweep is
 // the curve group; measured currents are Y. Every other numeric channel stays
 // in the table as 'raw' so nothing is lost, but plots never guess the axis.
 function assignAxes(columns,{kind,retention,pulseRun,scope}={}){
  if(retention&&scope?.settings?.timing?.resultMode==='mean'&&columns.some(c=>c.key==='retentionMeanA'&&c.values.some(Number.isFinite))){
   for(const c of columns){
    if(c.key==='timeS')c.role='x';
    else if(c.key==='retentionMeanA')c.role='y';
    else if(c.role==='x'||c.role==='y')c.role='raw';
   }
   return columns;
  }
  if(pulseRun&&!retention)return columns;
  const has=key=>columns.some(c=>c.key===key&&c.values.some(Number.isFinite));
  const timeKind=retention||['time','retention'].includes(kind);
  // R-20261209-004: a DC record plots its Outputs against the programmed Xsweep level.
  const outputs=Array.isArray(scope?.outputColumns)?scope.outputColumns:null;
  const x=timeKind?'timeS':scope?.xColumn&&has(scope.xColumn)?scope.xColumn:has('xVoltageV')?'xVoltageV':'drainVoltageV';
  const varies=key=>{const c=columns.find(c=>c.key===key);if(!c)return false;const v=c.values.filter(Number.isFinite);return v.length>1&&v.some(n=>n!==v[0]);};
  const group=!timeKind&&varies('pVoltageV')?'pVoltageV':null;
  for(const c of columns){
   if(c.dtype!=='float64')continue;
   if(c.key===x)c.role='x';
   else if(c.key===group)c.role='group';
   else if(outputs&&!timeKind)c.role=outputs.includes(c.key)&&c.values.some(Number.isFinite)?'y':'raw';
   else if(/CurrentA$/.test(c.key)&&!/^(planned|x|p[A-Z])/.test(c.key))c.role=c.values.some(Number.isFinite)?'y':'raw';
   else if(c.role==='x'||c.role==='group')c.role='raw';
  }
  return columns;
 }
 // FS-Pro style record name: test name #n (routine cycle), local wall time.
 function localStamp(value){const d=new Date(value);if(Number.isNaN(d.getTime()))return '';
  const p=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())+' '+p(d.getHours())+':'+p(d.getMinutes())+':'+p(d.getSeconds());}
 // Nonzero or malformed PMU status is unverified: preserve the raw reading but withhold
 // inference. This is a quality gate, not a firmware-specific interpretation of packed bits.
 function usablePulse(row){
  const status=row?.pulseStatusRaw;
  return row?.measurementCompleteness!=='partial'&&row?.measurementStatus!=='C'&&
   (status==null||String(status).trim()!==''&&Number(status)===0);
 }
 function analysisWindows(pund,rise,width,delay){
  if(pund.windows!==undefined)return pund.windows;
  // Old journals have no compiled snapshot. Use the same model as the preset whenever loaded.
  const model=window.DKDSPluginModules.require?.(OWNER,'model');
  if(model?.pundWindows)return model.pundWindows(pund);
  // Standalone reader for old files: legacy width was the plateau, newer widths include edges.
  const pulse=pund.totalPulseWidths?width:width+2*rise;
  return ['P','U','N','D'].map((name,i)=>{const startUs=delay+i*(pulse+delay);return {name,startUs,stopUs:startUs+pulse};});
 }
 // R-20261211-010: all SARB segments are sampled from 0. Integrate a contiguous measured
 // prefix only, with a linear current interpolation at each exact window boundary.
 function pundSummary(rows,pund){
  if(!rows.length||!pund)return null;
  const vp=Number(pund.vp),rise=Number(pund.totalPulseWidths?pund.edgeTimeUs??pund.riseUs:pund.riseUs);
  const width=Number(pund.widthUs),delay=Number(pund.delayUs),areaUm2=Number(pund.areaUm2);
  const issues=[],names=['P','U','N','D'],charges={P:null,U:null,N:null,D:null};
  let windows=[];
  try{windows=analysisWindows(pund,rise,width,delay);}catch{windows=[];}
  if(!Array.isArray(windows)||windows.length!==4||!windows.every((w,i)=>w?.name===names[i]&&
   Number.isFinite(w.startUs)&&Number.isFinite(w.stopUs)&&w.startUs>=(i?windows[i-1].stopUs:0)&&w.stopUs>w.startUs)){
   issues.push('invalid-windows');windows=[];
  }
  const rate=Number(pund.rateHz),times=[],charge=[],byRow=new Map();
  // Older captures lack a programmed rate. A median period resists a single missing block.
  let period=Number.isFinite(rate)&&rate>0?1/rate:null;
  if(!period){
   const deltas=[];
   for(let i=1;i<rows.length;i++){const dt=rows[i]?.timeS-rows[i-1]?.timeS;if(Number.isFinite(dt)&&dt>0)deltas.push(dt);}
   deltas.sort((a,b)=>a-b);period=deltas[(deltas.length-1)>>1]??null;
  }
  const eps=1e-12;
  for(const [i,row] of rows.entries()){
   if(!Number.isFinite(row?.timeS)||!Number.isFinite(row?.pulseCurrentA)||!usablePulse(row)){issues.push('invalid-sample');break;}
   const t=row.timeS-rows[0].timeS,dt=i?t-times[i-1]:0;
   if(i&&!(dt>0)){issues.push('nonmonotonic-time');break;}
   // A gap larger than 1.5 nominal sample periods is not evidence of the missing current.
   if(i&&period&&dt>1.5*period+eps){issues.push('sample-gap');break;}
   const q=i?charge[i-1]+(row.pulseCurrentA+rows[i-1].pulseCurrentA)*dt/2:0;
   if(!Number.isFinite(q)){issues.push('invalid-integral');break;}
   times.push(t);charge.push(q);byRow.set(row,q);
  }
  const at=t=>{
   if(times.length<2||t<times[0]-eps||t>times.at(-1)+eps)return null;
   let lo=0,hi=times.length-1;while(hi-lo>1){const mid=(lo+hi)>>1;if(times[mid]<=t)lo=mid;else hi=mid;}
   const span=times[hi]-times[lo],dt=Math.max(0,Math.min(span,t-times[lo]));
   const a=rows[lo].pulseCurrentA,b=rows[hi].pulseCurrentA;
   return charge[lo]+dt*(a+(b-a)*(dt/span)/2);
  };
  let cursor=0;
  for(const w of windows){
   const start=w.startUs*1e-6,stop=w.stopUs*1e-6,a=at(start),b=at(stop);
   while(cursor<times.length&&times[cursor]<start-eps)cursor++;
   let end=cursor;while(end<times.length&&times[end]<=stop+eps)end++;
   if(a===null||b===null||end-cursor<2||!Number.isFinite(b-a))issues.push('insufficient-'+w.name);
   else charges[w.name]=b-a;
  }
  const complete=issues.length===0;
  const qswPos=charges.P!=null&&charges.U!=null?charges.P-charges.U:null,qswNeg=charges.N!=null&&charges.D!=null?charges.N-charges.D:null;
  const areaCm2=Number.isFinite(areaUm2)&&areaUm2>0?areaUm2*1e-8:null;
  const perArea=q=>q==null||areaCm2==null?null:q/areaCm2*1e6;
  return Object.freeze({vpV:vp,riseUs:rise,widthUs:width,delayUs:delay,areaUm2:areaCm2==null?null:areaUm2,
   windows,issues,complete,totalPulseWidths:pund.totalPulseWidths===true,rateHz:Number.isFinite(rate)&&rate>0?rate:null,
   chargeC:Object.freeze(charges),qswPosC:qswPos,qswNegC:qswNeg,
   dPPosUcPerCm2:perArea(qswPos),dPNegUcPerCm2:perArea(qswNeg),
   prUcPerCm2:complete&&areaCm2!=null?(qswPos-qswNeg)/4/areaCm2*1e6:null,
   method:'trapezoid current integral over planned pulse windows (rise+top+fall)',
   cumulative:row=>byRow.get(row)??null});
 }
 // R-20261211-015: endurance read points. The sampled reads come back as one record; each read is a run of
 // samples at the PMU rate, split off where the time stamps jump (an unsampled stress block lies between)
 // or, when the jumps do not give one run per read, by each read's planned sample count. Per read:
 //  pund  — P, U, N, D charges in their windows; 2Pr = ((P−U)−(N−D))/2.
 //  cycle — charge moved by the + and − stress pulse (rise, top, fall); includes leakage, no U/D subtraction.
 //  after+/after- — R = mean V / mean I over the read hold after the + or − stress pulse.
 function enduranceSummary(rows,endurance){
  const reads=Array.isArray(endurance?.reads)?endurance.reads:[],rate=Number(endurance?.rateHz);
  if(!reads.length||!(rate>0))return null;
  // Keep each sample in its time/count group, including rejected points. Removing one
  // would move subsequent reads or silently integrate across the rejected sample.
  const usable=rows;
  if(!usable.length||usable.some(row=>!Number.isFinite(row?.timeS)))return null;
  let groups=[[usable[0]]],method='time-gap';
  for(let i=1;i<usable.length;i++){const dt=usable[i].timeS-usable[i-1].timeS;if(dt<0||dt>2.5/rate)groups.push([]);groups.at(-1).push(usable[i]);}
  if(groups.length!==reads.length){
   method='sample-count';
   const want=reads.map(r=>Math.max(1,Math.round(Number(r.durationUs)*1e-6*rate))),total=want.reduce((a,b)=>a+b,0),scale=usable.length/total;
   groups=[];let from=0,sum=0;
   for(const n of want){sum+=n;const to=Math.min(usable.length,Math.round(sum*scale));groups.push(usable.slice(from,to));from=to;}
  }
  const areaText=String(endurance?.areaUm2??'').trim(),areaCm2=areaText!==''&&Number(areaText)>0?Number(areaText)*1e-8:null;
  const byRow=new Map(),points=new Map();let complete=method==='time-gap';
  reads.forEach((read,i)=>{
   const g=groups[i]||[];for(const row of g)byRow.set(row,read.cycles);
   const point=points.get(read.cycles)||{cycles:read.cycles};points.set(read.cycles,point);
   if(g.length<2||g.some(r=>!usablePulse(r)||!Number.isFinite(r.pulseCurrentA)||!Number.isFinite(r.pulseVoltageV))){
    complete=false;
    if(read.kind==='after+'||read.kind==='after-')point[read.kind==='after+'?'rAfterPlusOhm':'rAfterMinusOhm']=null;
    else{point.chargeC=Object.fromEntries(read.windows.map(w=>[w.name,null]));point.qswPosC=point.qswNegC=point.twoPrC=point.prUcPerCm2=null;}
    return;
   }
   if(read.kind==='after+'||read.kind==='after-'){
    const v=g.reduce((n,r)=>n+r.pulseVoltageV,0)/g.length,c=g.reduce((n,r)=>n+r.pulseCurrentA,0)/g.length;
    point[read.kind==='after+'?'rAfterPlusOhm':'rAfterMinusOhm']=c!==0?v/c:null;return;
   }
   const t0=g[0].timeS,times=g.map(r=>r.timeS-t0),charge=[0];
   for(let k=1;k<g.length;k++)charge.push(charge[k-1]+(g[k].pulseCurrentA+g[k-1].pulseCurrentA)/2*(times[k]-times[k-1]));
   const at=t=>{if(t<times[0]-1e-12||t>times.at(-1)+1e-12)return null;
    let lo=0,hi=times.length-1;while(hi-lo>1){const mid=(lo+hi)>>1;if(times[mid]<=t)lo=mid;else hi=mid;}
    const span=times[hi]-times[lo];return span>0?charge[lo]+(charge[hi]-charge[lo])*(t-times[lo])/span:charge[lo];};
   const q={};for(const w of read.windows){const a=at(w.startUs*1e-6),b=at(w.stopUs*1e-6);q[w.name]=a===null||b===null?null:b-a;}
   if(Object.values(q).some(x=>x==null))complete=false;
   const pos=read.kind==='pund'?(q.P!=null&&q.U!=null?q.P-q.U:null):q['+'],neg=read.kind==='pund'?(q.N!=null&&q.D!=null?q.N-q.D:null):q['-'];
   point.chargeC=q;point.qswPosC=pos;point.qswNegC=neg;
   point.twoPrC=pos!=null&&neg!=null?(pos-neg)/2:null;
   point.prUcPerCm2=point.twoPrC!=null&&areaCm2!=null?point.twoPrC/2/areaCm2*1e6:null;
  });
  return Object.freeze({readMode:endurance.readMode,readType:endurance.readType,areaUm2:areaCm2==null?null:areaCm2*1e8,method,complete,
   points:[...points.values()],cycleOf:row=>byRow.get(row)??null});
 }
 const enduranceMetadata=e=>{const {cycleOf,...rest}=e;return JSON.parse(JSON.stringify(rest));};
 // R-20261211-016: P-E loop from the sampled triangles. Times are µs from the first sample (every sampled
 // segment is contiguous). E = V / thickness. triangle: P = ∫I dt / A over the bipolar cycle, centred so
 // max and min are symmetric. dhm: switching current I_P(τ) − I_U(τ) (U read at the same τ) integrated over
 // the + triangle, and I_N − I_D over the − triangle; each branch runs from ∓Pr to ±Pr.
 // Pr is half the jump between the two zero-voltage ends; Ec± where a branch crosses P = 0.
 // R-20261211-020: pulsed write–read loop. Each read is one spot-mean record, in the order of the writes; the
 // conductance G = I_read / V_read is plotted against the write voltage before it.
 function pulseReadSummary(rows,pe){
  const windows=Array.isArray(pe?.windows)?pe.windows:[];
  if(!windows.length||!rows.length)return null;
  const vRead=Number(pe.vRead),write=new Map(),conductance=new Map(),invalidReads=[];
  // Do not compact failed reads: the nth reading belongs to the nth programmed write.
  rows.slice(0,windows.length).forEach((row,i)=>{
   const v=row.pulseVoltageV,current=row.pulseCurrentA;
   const value=usablePulse(row)&&Number.isFinite(current)&&Number.isFinite(v)&&v!==0?current/v:null;
   if(!Number.isFinite(value))invalidReads.push(i+1);
   write.set(row,Number(windows[i].writeV));conductance.set(row,Number.isFinite(value)?value:null);
  });
  const g=[...conductance.values()].filter(Number.isFinite),pos=g.filter(x=>x>0);
  const complete=rows.length===windows.length&&g.length===windows.length;
  return Object.freeze({method:'pulse-read',vRead,writes:windows.length,reads:write.size,validReads:g.length,invalidReads,complete,
   gMaxS:g.length?Math.max(...g):null,gMinS:g.length?Math.min(...g):null,onOff:complete&&pos.length>=2?Math.max(...pos)/Math.min(...pos):null,
   writeOf:row=>write.get(row)??null,conductanceOf:row=>conductance.get(row)??null,
   polarizationOf:()=>null,fieldOf:()=>null});
 }
 function peLoopSummary(rows,pe){
  if(pe?.method==='pulse-read')return pulseReadSummary(rows,pe);
  const windows=Array.isArray(pe?.windows)?pe.windows:[],area=Number(pe?.areaUm2)*1e-8,thick=Number(pe?.thicknessNm)*1e-7;
  if(!windows.length||!(area>0)||!(thick>0))return null;
  const names=pe.method==='triangle'?['+','-']:['P','U','N','D'];
  if(!rows.length||windows.length!==names.length||!windows.every((w,i)=>w?.name===names[i]&&Number.isFinite(w.startUs)&&Number.isFinite(w.stopUs)&&w.stopUs>w.startUs&&w.startUs>=(i?windows[i-1].stopUs:0)))return null;
  const usable=rows,t0=usable[0]?.timeS,tau=usable.map(r=>(r?.timeS-t0)*1e6);
  let period=Number(pe.rateHz)>0?1e6/Number(pe.rateHz):null;
  const deltas=[];let clockOK=Number.isFinite(tau[0]);
  for(let i=1;i<tau.length;i++){
   const dt=tau[i]-tau[i-1];
   if(!(dt>0&&Number.isFinite(dt)))clockOK=false;
   else if(!period)deltas.push(dt);
  }
  // Older journals did not freeze rateHz. Use their median sample period rather
  // than inventing endpoint readings or integrating across a missing block.
  if(!period&&deltas.length){deltas.sort((a,b)=>a-b);period=deltas[(deltas.length-1)>>1];}
  const byName={},incompleteWindows=[],eps=1e-6,maxGap=1.5*(period||0)+eps;
  for(const w of windows){
   const idx=[];let ok=clockOK;
   for(let i=0;i<tau.length;i++)if(tau[i]>=w.startUs-eps&&tau[i]<=w.stopUs+eps){
    const r=usable[i];
    if(!usablePulse(r)||!Number.isFinite(r.pulseCurrentA)||!Number.isFinite(r.pulseVoltageV)||idx.length&&tau[i]-tau[idx.at(-1)]>maxGap)ok=false;
    idx.push(i);
   }
   // The command rate is rounded and each segment may stop between samples.
   // Use the same 1.5-period gap tolerance for interior and endpoint support.
   ok=ok&&idx.length>=2&&tau[idx[0]]-w.startUs<=maxGap&&w.stopUs-tau[idx.at(-1)]<=maxGap;
   if(!ok)incompleteWindows.push(w.name);
   byName[w.name]={w,idx,ok};
  }
  const interp=(idx,t,key)=>{if(!idx.length)return null;
   let lo=0,hi=idx.length-1;const x=k=>tau[idx[k]]-0;if(t<=x(lo))return usable[idx[lo]][key];if(t>=x(hi))return usable[idx[hi]][key];
   while(hi-lo>1){const mid=(lo+hi)>>1;if(x(mid)<=t)lo=mid;else hi=mid;}
   const a=usable[idx[lo]][key],b=usable[idx[hi]][key],span=x(hi)-x(lo);return span>0?a+(b-a)*(t-x(lo))/span:a;};
  const field=v=>v/thick/1e3,polar=new Map(),branches=[];
  const integrate=(idx,current)=>{const out=[0];for(let k=1;k<idx.length;k++)out.push(out[k-1]+(current(k)+current(k-1))/2*(tau[idx[k]]-tau[idx[k-1]])*1e-6);return out;};
  const complete=incompleteWindows.length===0;
  if(pe.method==='triangle'){
   // A single integral sets the centre for BOTH halves. No remaining branch
   // is valid if one half was lost or has an unverified PMU status.
   if(complete){
    const pos=byName['+'].idx,neg=byName['-'].idx;
    const idx=pos.concat(neg.slice(pos.at(-1)===neg[0]?1:0));
    const q=integrate(idx,k=>usable[idx[k]].pulseCurrentA);
    let min=q[0],max=min;for(const v of q){if(v<min)min=v;if(v>max)max=v;}
    const mid=(max+min)/2;
    idx.forEach((i,k)=>polar.set(usable[i],(q[k]-mid)/area*1e6));
    branches.push({name:'+',idx:pos},{name:'-',idx:neg});
   }
  }else{
   for(const [sw,ns] of [['P','U'],['N','D']]){
    const a=byName[sw],b=byName[ns];if(!a.ok||!b.ok)continue;
    const shift=b.w.startUs-a.w.startUs;
    const q=integrate(a.idx,k=>usable[a.idx[k]].pulseCurrentA-interp(b.idx,tau[a.idx[k]]+shift,'pulseCurrentA'));
    const total=q.at(-1);a.idx.forEach((i,k)=>polar.set(usable[i],(q[k]-total/2)/area*1e6));
    branches.push({name:sw==='P'?'+':'-',idx:a.idx});
   }
  }
  // Zero-voltage ends of each branch (start and end of the triangle) and the coercive crossings on the way out.
  const P=i=>polar.get(usable[i]),ends={};const ec={};
  for(const br of branches){
   ends[br.name]=P(br.idx.at(-1));
   const peak=br.idx.reduce((m,i)=>Math.abs(usable[i].pulseVoltageV)>Math.abs(usable[m].pulseVoltageV)?i:m,br.idx[0]);
   const out=br.idx.filter(i=>tau[i]<=tau[peak]);
   for(let k=1;k<out.length;k++){const p0=P(out[k-1]),p1=P(out[k]);
    if(p0!=null&&p1!=null&&(p0<=0&&p1>0||p0>=0&&p1<0)){const v0=usable[out[k-1]].pulseVoltageV,v1=usable[out[k]].pulseVoltageV;
     ec[br.name]=field(p1===p0?v0:v0+(v1-v0)*(0-p0)/(p1-p0));break;}}
  }
  const prUc=ends['+']!=null&&ends['-']!=null?(ends['+']-ends['-'])/2:null;
  let ps=null;if(complete)for(const v of polar.values())ps=Math.max(ps??0,Math.abs(v));
  return Object.freeze({method:pe.method,areaUm2:area*1e8,thicknessNm:thick*1e7,complete,incompleteWindows,
   prUcPerCm2:prUc,psUcPerCm2:ps,
   ecPosKVcm:ec['+']??null,ecNegKVcm:ec['-']??null,
   polarizationOf:row=>polar.get(row)??null,fieldOf:row=>polar.has(row)?field(row.pulseVoltageV):null});
 }
 const peLoopMetadata=e=>{const {polarizationOf,fieldOf,writeOf,conductanceOf,...rest}=e;return JSON.parse(JSON.stringify(rest));};
 const pundMetadata=pund=>{const {cumulative,...rest}=pund;return JSON.parse(JSON.stringify(rest));};
 function retentionMeans(rows,timing){
  if(timing?.resultMode!=='mean')return rows;
  const start=Number(timing.averageStartS||0),stop=String(timing.averageEndS??'').trim()===''?Infinity:Number(timing.averageEndS);
  const windows=new Map();
  for(const [index,row] of rows.entries()){
   if(!row.retentionRead||!Number.isFinite(row.retentionOffsetS)||row.retentionOffsetS<start-1e-9||row.retentionOffsetS>=stop)continue;
   if(row.source==='4200A-KXCI-PMU'?Number(row.pulseStatusRaw)!==0:row.measurementStatus!=='N')continue;
   const current=row.drainCurrentA??row.pulseCurrentA,voltage=row.drainVoltageV??row.pulseVoltageV;
   if(!Number.isFinite(current)||!Number.isFinite(voltage))continue;
   const acc=windows.get(row.retentionRead)||{count:0,current:0,voltage:0,index};
   acc.count++;acc.current+=current;acc.voltage+=voltage;acc.index=index;windows.set(row.retentionRead,acc);
  }
  const at=new Map([...windows.values()].map(acc=>[acc.index,acc]));
  return rows.map((row,index)=>{
   const acc=at.get(index);
   return acc?{...row,retentionMeanA:acc.current/acc.count,retentionMeanV:acc.voltage/acc.count,retentionMeanCount:acc.count,
    retentionMeanResistanceOhm:acc.current===0?null:Math.abs(acc.voltage/acc.current)}:row;
  });
 }
 // System Mode RD can return a measured current OR voltage without both drain
 // fields. Accept that single-signal prefix only with matching original replies.
 function validSingleRd(row,scope){
  const signal=row.measurementOrder[0],raw=row.rawKxciResponses;
  if(typeof signal!=='string'||!/^[IV][1-8]$/.test(signal)||typeof raw?.timestamp!=='string'||typeof raw[signal]!=='string'||
   raw[signal]!==row.rawKxciResponse||Object.keys(raw).length!==2)return false;
  const fields=[...TIMED_SIGNALS,'bodyCurrentA','bodyVoltageV'].filter(key=>Number.isFinite(row[key]));
  const key=fields[0];
  const selected=scope?.savedColumns;
  if(fields.length!==1||!key.endsWith(signal[0]==='I'?'CurrentA':'VoltageV')||!Array.isArray(selected)||
    !selected.includes(key)||selected.some(k=>MEASURED_KEY.test(k)&&k!==key))return false;
  const role=MEASURED_KEY.exec(key)[1],ports=scope?.settings?.terminals;
  if(!Array.isArray(ports)||ports.find(t=>t.logical===ROLE_LETTER[role])?.resource!=='SMU'+signal[1])return false;
  const parse=window.DKDSPluginModules.require(OWNER,'dkts-kxci-measurement').parseSystemValues;
  const times=parse(raw.timestamp),values=parse(raw[signal]);
  return times.length===1&&times[0].literal===raw.timestamp&&times[0].value>0&&times[0].value===row.timeS&&
   values.length===1&&values[0].literal===raw[signal]&&values[0].value===row[key]&&
   values[0].status===row.measurementStatus&&values[0].status===row.measurementStatusByRole?.[role];
 }
 // Output selection is a projection, not permission to discard the source.
 // Keep only omitted source columns, in bounded row groups. Catalog summaries
 // copy the small index and opaque strings, not every receipt object.
 const CHUNK=256;
 const smuText=(row,key)=>STATUS_ROLES[key]?pointStatus(row,STATUS_ROLES[key]):
  ['rawKxciResponses','measurementStatusByRole','measurementOrder'].includes(key)?
   JSON.stringify(row[key]??null):String(row[key]??'');
 function omittedEvidence(rows,columns,scope,pulseRun){
  const saved=new Set(columns.map(c=>c.key));
  // PMU status and original response already have a dedicated sidecar. Keep
  // the numeric source (including per-pulse time) even when not plotted.
  const legacyPulse=pulseRun&&rows.length<=CHUNK;
  if(legacyPulse)for(const key of ['pulseRunSequence','pulseAutoLoadOhms'])saved.add(key);
  const fields=FIELDS.filter(([key,,,role])=>role!=='derived'&&!saved.has(key)&&key!=='instrumentSample'&&key!=='complianceFlag'&&
   rows.some(r=>r[key]!=null||key.startsWith('pulseLow')&&key in r)).map(([key,name,unit])=>({key,name:columnName(key,name,scope),unit,dtype:'float64'}));
  for(const [key,name] of STRINGS)if((!legacyPulse||key==='pulseLowStatusRaw')&&!saved.has(key)&&(pulseRun||!key.startsWith('pulse'))&&
    rows.some(row=>STATUS_ROLES[key]?pointStatus(row,STATUS_ROLES[key])!=='':row[key]!=null))
   fields.push({key,name,unit:'',dtype:'string'});
  if(!fields.length)return null;
  const blocks=[];
  for(let i=0;i<rows.length;i+=CHUNK){
   const part=rows.slice(i,i+CHUNK);
   blocks.push(JSON.stringify(fields.map(({key,dtype})=>part.map(r=>dtype==='string'?smuText(r,key):r[key]??null))));
  }
  return {version:1,count:rows.length,fields,blocks};
 }
 // The same projection is used for complete history CSV, plot CSV and
 // bounded AI/MCP reads. A damaged sidecar never yields a plausible prefix.
 function originalRange(table,start=0,limit=table.rowCount,readColumn){
  const {rowCount:count,metadata:meta={}}=table,end=Math.min(count,start+limit);
  const invalid=()=>{throw Error('Raw evidence does not match record rows: '+(table.name||table.id));};
  if(!Number.isSafeInteger(count)||!Number.isSafeInteger(start)||start<0||start>count||
     !Number.isSafeInteger(limit)||limit<0||!table.columns?.length)invalid();
  const columns=[],keys=new Set();
  function add({key,name,unit='',dtype},values,local=false){
   if(keys.has(key))return;
   if(!values||values.length!==(local?end-start:count))invalid();
   columns.push({key,name,unit,dtype,values:local?values:values.slice(start,end)});keys.add(key);
  }
  for(const col of table.columns)add(col,readColumn?readColumn(col,start,end-start):col.values,!!readColumn);
  const evidence=meta.dktsOmittedColumns;
  if(evidence!=null){
   const {version,count:n,fields,blocks}=evidence;
   if(version!==1||n!==count||!Array.isArray(fields)||!fields.length||!Array.isArray(blocks)||
      blocks.length!==Math.ceil(count/CHUNK))invalid();
   const values=fields.map(()=>[]);
   for(let block=Math.floor(start/CHUNK);block*CHUNK<end;block++){
    let payload;
    try{payload=JSON.parse(blocks[block]);}catch{invalid();}
    if(!Array.isArray(payload)||payload.length!==fields.length)invalid();
    const offset=block*CHUNK;
    payload.forEach((v,i)=>{
     if(!Array.isArray(v)||v.length!==Math.min(CHUNK,count-offset))invalid();
     values[i].push(...v.slice(Math.max(0,start-offset),end-offset));
    });
   }
   fields.forEach((field,i)=>{
    if(!field||keys.has(field.key)||!(field.dtype==='string'?STRINGS:FIELDS).some(([k])=>k===field.key)||
       !['string','float64'].includes(field.dtype)||
       values[i].some(v=>field.dtype==='string'?typeof v!=='string':v!==null&&!Number.isFinite(v)))invalid();
    add(field,values[i],true);
   });
  }
  if(meta.dktsPmuRaw!=null){
   let raw=meta.dktsPmuRaw;
   if(typeof raw==='string'){try{raw=JSON.parse(raw);}catch{invalid();}}
   if(raw?.version!==1)invalid();
   if(meta.pulseResource)add({key:'pulseResource',name:'Pulse Channel',dtype:'string'},Array(end-start).fill(meta.pulseResource),true);
   if(raw.pulseRunSequence!=null)add({key:'pulseRunSequence',name:'Task Index',dtype:'float64'},raw.pulseRunSequence);
   if(raw.pulseAutoLoadOhms!=null)add({key:'pulseAutoLoadOhms',name:'Auto Load',unit:'Ohm',dtype:'float64'},raw.pulseAutoLoadOhms);
   add({key:'pulseStatusRaw',name:'Pulse Status Raw',dtype:'string'},raw.pulseStatusRaw);
   add({key:'rawKxciResponse',name:'KXCI Raw',dtype:'string'},raw.rawKxciResponse);
  }
  if(meta.dktsInstrumentSample!=null)add({key:'instrumentSample',name:'Instrument Sample',dtype:'float64'},meta.dktsInstrumentSample);
  return columns;
 }
 function qualitySummary(rows,runState){
  let partial=0,clockBacksteps=0,parseErrors=0;
  for(const [i,r] of rows.entries()){
   if(r.measurementCompleteness==='partial')partial++;
   if(r.parseError||r.measurementStatus==='parse-error')parseErrors++;
   // A routine, pulse train or retention read may start a fresh clock.
   const previous=rows[i-1];
   if(previous&&r.timeS<previous.timeS&&r.cycle===previous.cycle&&r.timeSegment===previous.timeSegment&&
      r.retentionRead===previous.retentionRead&&r.stageIndex===previous.stageIndex&&r.pulseMode!=='spot'&&
      r.xSegment===previous.xSegment)clockBacksteps++;
  }
  return {received:rows.length,partial,clockBacksteps,parseErrors,runState,
   receivedRowsComplete:runState==='completed'&&!partial&&!parseErrors,
   ...statusSummary(rows),scope:'received rows only; absent records and parser failures not in the stream are not inferred'};
 }
 function publishRaw(ctx,{runId,rows,serial,startedAt,finishedAt,runState,source,scope,capture,recovered,benchRunId}={}){
  if(!ctx?.data?.model?.createTable||!ctx?.data?.artifacts?.publish)
   throw Error('DKDS Data Center model/Artifact publication is unavailable');
  // R-20261211-008: 'interrupted' is only for rows recovered from the device journal after a crash.
  if(!['completed','stopped','failed'].includes(runState)&&!(recovered===true&&runState==='interrupted'))
   throw Error('Only finalized instrument runs can be published');
  const id=safeId(runId),instrument=safeId(serial);
  if(!/^[A-Za-z0-9._:-]{1,90}$/.test(id)||!instrument)
   throw Error('Verified KXCI run ID and instrument serial are required');
  if(!Array.isArray(rows)||rows.length<1)
   throw Error('No actual KXCI samples to publish');
  let rdPrefix=null;
  for(let i=0;i<rows.length;i++){
   const row=rows[i];
   const pulse=row?.source==='4200A-KXCI-PMU',smuPulse=row?.source==='4200A-KXCI-SMU-PULSE',timed=row?.source==='4200A-KXCI-SMU-TIMED';
   const corun=row?.source==='4200A-KXCI-PMU-SMU-CORUN';
   const partial=row?.measurementCompleteness==='partial';
   const singleRd=row?.source==='4200A-KXCI-RD'&&Array.isArray(row.measurementOrder)&&row.measurementOrder.length===1;
   if(singleRd){
    if(!partial||runState==='completed'||!validSingleRd(row,scope)||rdPrefix&&rdPrefix.signal!==row.measurementOrder[0])
     throw Error('Invalid partial RD evidence at '+(i+1));
    rdPrefix??={source:row.source,measurementCompleteness:'partial',firstRow:i+1,rows:0,signal:row.measurementOrder[0]};
    rdPrefix.rows++;
   }else if(rdPrefix)throw Error('Unexpected record after partial RD prefix');
   // Time bias rows carry only the selected signals; a skipped reading stays empty.
   // R-20261209-004: Point By Point rows hold only the Outputs read (e.g. Ig without Id).
   const pointByPoint=row?.source==='4200A-KXCI-TI';
   const hasSmuValues=singleRd||timed||pointByPoint||row?.source==='4200A-KXCI-DO'?(partial||TIMED_SIGNALS.some(key=>Number.isFinite(row?.[key]))||Number.isFinite(row?.bodyCurrentA)):(Number.isFinite(row?.drainCurrentA)||smuPulse&&partial&&row?.drainCurrentA===null)&&
    (Number.isFinite(row?.drainVoltageV)||partial&&['4200A-KXCI-TI','4200A-KXCI-SMU-PULSE'].includes(row?.source));
   const validCorun=corun&&(row.timeOrigin==='pmu-card-clock'&&/^PMU[1-4]-[12]$/.test(row.corunChannel)&&Number.isFinite(row.corunPmuTimeS)&&row.corunQuantity==='PMU IV'||
    row.timeOrigin==='smu-host-call-clock'&&row.corunChannel==='D'&&['I','V'].includes(row.corunQuantity)&&Number.isFinite(row.corunHostBeginS)&&Number.isFinite(row.corunHostEndS)&&row.corunHostEndS>=row.corunHostBeginS);
   if(row?.synthetic===true||row?.rawInstrumentResponse===false||!['4200A-KXCI-PMU-SMU-CORUN','4200A-KXCI-TI','4200A-KXCI-DO','4200A-KXCI-RD','4200A-KXCI-PMU','4200A-KXCI-SMU-PULSE','4200A-KXCI-SMU-TIMED'].includes(row?.source)||row.sequence!==i+1||
      !Number.isFinite(row.timeS)||!(corun?validCorun:pulse?Number.isFinite(row.pulseVoltageV)&&Number.isFinite(row.pulseCurrentA):hasSmuValues)||!row.rawKxciResponse||
      !['complete','partial'].includes(row.measurementCompleteness))
    throw Error('Malformed/mixed/synthetic KXCI original record at '+(i+1));
  }
  const pulseRun=rows[0].source==='4200A-KXCI-PMU';
  const corunRun=rows[0].source==='4200A-KXCI-PMU-SMU-CORUN';
  if(corunRun&&rows.some(r=>r.source!==rows[0].source||r.corunChannel!==rows[0].corunChannel||r.timeOrigin!==rows[0].timeOrigin))throw Error('Independent co-run timebases require separate tables');
  if(rows.some(row=>(row.source==='4200A-KXCI-PMU')!==pulseRun||
    (row.source==='4200A-KXCI-SMU-PULSE')!==(rows[0].source==='4200A-KXCI-SMU-PULSE')||
    (row.source==='4200A-KXCI-SMU-TIMED')!==(rows[0].source==='4200A-KXCI-SMU-TIMED')))
   throw Error('Mixed pulse acquisition sources require separate tables');
  if(pulseRun&&rows.some(row=>row.pulseResource!==rows[0].pulseResource||row.pulseMode!==rows[0].pulseMode||row.pulseProgram!==rows[0].pulseProgram))throw Error('Mixed pulse channels or acquisition modes require separate tables');
  const pund=pulseRun&&scope?.pund&&rows[0].pulseMode==='waveform'?pundSummary(rows,scope.pund):null;
  if(pund)rows=rows.map(row=>({...row,pundChargeC:pund.cumulative(row)}));
  const endurance=pulseRun&&scope?.endurance&&rows[0].pulseMode==='waveform'?enduranceSummary(rows,scope.endurance):null;
  if(endurance)rows=rows.map(row=>({...row,enduranceCycle:endurance.cycleOf(row)}));
  const pulseRead=scope?.peLoop?.method==='pulse-read';
  const peLoop=pulseRun&&scope?.peLoop&&rows[0].pulseMode===(pulseRead?'spot':'waveform')?peLoopSummary(rows,scope.peLoop):null;
  if(peLoop&&pulseRead)rows=rows.map(row=>({...row,peWriteV:peLoop.writeOf(row),peReadConductanceS:peLoop.conductanceOf(row)}));
  else if(peLoop)rows=rows.map(row=>({...row,peFieldKVcm:peLoop.fieldOf(row),pePolarizationUCcm2:peLoop.polarizationOf(row)}));
  // Numeric acquisition channels stay in original units. Missing measurements
  // are NaN in the numeric DataTable; their null/status/response information
  // remains preserved verbatim in the raw metadata/text columns.
  const retention=scope?.pageKind==='retention'||rows[0].timeOrigin==='host-receipt',markCompliance=scope?.markCompliance===true;
  const windowed=retention&&rows.some(row=>row.retentionRead!=null);
  if(windowed)rows=retentionMeans(rows,scope?.settings?.timing);
  // Optional provenance columns that are empty for this run (routine indices of
  // a single test, unused planned levels …) are omitted instead of being stored
  // as all-NaN columns; core acquisition columns are always kept.
  const columns=FIELDS.filter(([key])=>!key.startsWith('retention')||retention).filter(([key])=>pulseRun?key!=='complianceFlag'&&rows.some(row=>row[key]!=null||key.startsWith('pulseLow')&&key in row):
   !key.startsWith('pulse')&&!['plannedPBaseV','plannedPPeakV'].includes(key)&&(key==='complianceFlag'?markCompliance:ALWAYS_KEPT.has(key)&&rows.some(row=>key in row)||rows.some(row=>row[key]!=null))).map(([key,name,unit,role])=>({
   key,unit,dtype:'float64',
   // U7: PMU spot readings carry the sample time inside each pulse, not when the pulse ran.
   ...(pulseRun&&key==='timeS'&&rows[0].pulseMode==='spot'?{name:'Time in Pulse',role:'raw'}:{name:scope?.hybrid?.phase==='post-burst'&&key==='timeS'?'Delay After PMU Idle':columnName(key,name,scope),role}),
   values:rows.map(row=>key==='complianceFlag'?(row.measurementStatus==='C'?1:row.measurementStatus==='N'?0:NaN):row[key]==null?NaN:Number(row[key]))
  }));
  // R-20261209-014: what Outputs lists is what is shown and saved. Besides those signals a table keeps
  // only the programmed sweep/time axis, index columns that split curves (when they change) and, if
  // the test asks for it, compliance marks.
  const saved=Array.isArray(scope?.savedColumns)?new Set(scope.savedColumns):null;
  if(saved){
   const splits=new Set(['cycle','xRepeat','xSegment','pPoint','pRepeat','pSegment','routineCycle','stageIndex','timeSegment','eventIndex']);
   const varies=c=>{const v=c.values.filter(Number.isFinite);return v.length>1&&v.some(n=>n!==v[0]);};
   const kept=columns.filter(c=>saved.has(c.key)||c.key==='complianceFlag'||splits.has(c.key)&&varies(c));
   if(kept.some(c=>saved.has(c.key)&&!['point','timeS'].includes(c.key)&&!c.key.startsWith('planned'))){
    columns.splice(0,columns.length,...kept);
    // R-20261209-015: without the measured voltage, a chosen Index is the default pulse X axis.
    if(pulseRun&&!saved.has('pulseVoltageV'))for(const c of columns)if(c.key==='point')c.role='x';
   }
  }
  // R-20261210-020: a pulse record plots against the level that was set, whatever was measured.
  const plannedX=pulseRun&&columns.find(c=>c.key==='plannedXVoltageV'&&c.values.some(Number.isFinite));
  if(plannedX){for(const c of columns)if(c.role==='x')c.role='raw';plannedX.role='x';}
  assignAxes(columns,{kind:scope?.pageKind,retention,pulseRun,scope});
  for(const [key,name] of STRINGS.filter(([key])=>(key!=='pulseLowStatusRaw'||rows.some(row=>row[key]!=null))&&(pulseRun||!key.startsWith('pulse'))&&!(pulseRun&&STATUS_ROLES[key])&&(markCompliance||!COMPLIANCE_COLUMNS.has(key))&&(!saved||(key==='pulseLowStatusRaw'||key==='pulseStatusRaw')&&saved.has(key)||windowed&&['rawKxciResponse','rawKxciResponses','pulseStatusRaw'].includes(key)||markCompliance&&COMPLIANCE_COLUMNS.has(key)))){
   if(STATUS_ROLES[key]){columns.push({key,name,unit:'',role:'raw',dtype:'string',values:rows.map(row=>pointStatus(row,STATUS_ROLES[key]))});continue;}
   columns.push({key,name,unit:'',role:'raw',dtype:'string',
    values:rows.map(row=>
     key==='rawKxciResponses'||key==='measurementStatusByRole'||key==='measurementOrder'
      ?JSON.stringify(row[key]??null):String(row[key]??''))});
  }
  // Outputs controls the visible/projected columns, not the canonical PMU evidence.
  // Store one row-aligned raw sidecar only when the corresponding raw columns were filtered.
  const pmuRaw=pulseRun&&saved&&!windowed&&rows.length<=CHUNK?{
   version:1,rawKxciResponse:rows.map(r=>r.rawKxciResponse),pulseStatusRaw:rows.map(r=>r.pulseStatusRaw??null),
   ...(rows.some(r=>r.pulseRunSequence!=null&&r.pulseRunSequence!==r.sequence)?{pulseRunSequence:rows.map(r=>r.pulseRunSequence??null)}:{}),
   ...(rows.some(r=>r.pulseAutoLoadOhms!=null)?{pulseAutoLoadOhms:rows.map(r=>r.pulseAutoLoadOhms??null)}:{}),
  }:null;
  for(const c of columns){const kind=PUBLIC_SCIENCE.get(c.key);if(c.dtype==='float64'&&kind)c.metadata={...c.metadata,scientificOutput:{visibility:'public',kind}};}
  const omitted=omittedEvidence(rows,columns,scope,pulseRun);
  const table=ctx.data.model.createTable({
   id:'dkts:kxci:'+id,
   name:scope?.pageName?[scope.pageName+(scope.routineCycle&&!scope.stress?' #'+scope.routineCycle:''),scope.eventLabel,scope.settingsSummary,
    pulseRun?rows[0].pulseResource:null,localStamp(startedAt)||startedAt].filter(Boolean).join(' · '):'4200A '+id,
   semanticType:'science.transport.iv',
   transient:false,
   source:source||{name:'KI4200A '+instrument},
   metadata:{instrument:'KI4200A',instrumentSerial:instrument,...(benchRunId?{benchRunId}:{}),...(scope?.stress?{dktsStress:{...scope.stress}}:{}),...(scope?.hybrid?{dktsHybrid:{...scope.hybrid}}:{}),
    // Opaque payloads avoid copying per-row objects during catalog listings.
    dktsQuality:qualitySummary(rows,runState),
    ...(omitted?{dktsOmittedColumns:omitted}:{}),
    ...(pmuRaw?{dktsPmuRaw:JSON.stringify(pmuRaw)}:{}),
    ...(saved&&rows[0].instrumentSample!=null?{dktsInstrumentSample:rows.map(r=>r.instrumentSample)}:{}),
    rawInstrumentResponse:true,...(pulseRun?{}:{pointStatus:statusSummary(rows)}),...(pund?{pund:pundMetadata(pund)}:{}),...(endurance?{endurance:enduranceMetadata(endurance)}:{}),...(peLoop?{peLoop:peLoopMetadata(peLoop)}:{}),timeOrigin:corunRun?rows[0].timeOrigin:retention?(rows[0].timeOrigin||'host-receipt'):rows[0].source==='4200A-KXCI-SMU-PULSE'?'instrument-after-mpulse':
     pulseRun&&rows[0].xSegment!=null?'instrument-per-segment':pulseRun||rows[0].source!=='4200A-KXCI-TI'?'instrument':'host-elapsed',...(pulseRun?{pulseResource:rows[0].pulseResource,pulseMode:rows[0].pulseMode,pulseProgram:rows[0].pulseProgram||'pulse-sweep'}:{}),...(scope?.pageId&&scope?.routineId?{dktsScope:Object.fromEntries(Object.entries(scope).filter(([key])=>key!=='settings'))}:{}),...(scope?.settings?{dktsSettings:scope.settings}:{}),
    acquisition:{runId:id,timestamp:String(startedAt||''),sequenceIndex:0,provenance:'source'},
    dktsRun:{finishedAt:String(finishedAt||''),runState,provenance:'kxci-native-acquisition',...(rdPrefix?{rdPrefix}:{}),...(recovered===true?{recovered:true}:{})},
    dataAssignments:[OWNER]},
   columns
  });
  if(table.kind!=='data.table'||table.rowCount!==rows.length)
   throw Error('DKDS DataTable conversion did not preserve original row count');
  const result=ctx.data.artifacts.publish(table);
  // R-20261210-017: a batch (startup recovery) captures the project once at the end, not per record.
  if(capture!==false)ctx.project?.capture?.();
  return Object.freeze({artifactId:table.id,rows:rows.length,published:result?.changed!==false,
   canonical:true,unprocessed:true});
 }
// P1-04: one table per independent time event, holding exactly that event's
// instants of the hardware-timed grid (values untouched; the instrument sample
// number is kept). Every requested signal stays in each row.
function publishTimeEvents(ctx,opts){
 const {timeEvents:events,timeEventGrid:grid}=opts.scope;
 if(!Number.isSafeInteger(grid)||grid<1)throw Error('Invalid time event grid');
 const artifacts=[];
 for(const [i,e] of events.entries()){
  const rows=[];
  for(const row of opts.rows){
   const k=(row.sequence-1)%grid,d=k-e.offset;
   if(d>=0&&d%e.stride===0&&d/e.stride<e.points)rows.push({...row,instrumentSample:row.sequence,eventIndex:i+1,sequence:rows.length+1});
  }
  if(!rows.length)continue;
  const label=e.terminal+' '+(e.quantity==='Voltage'?'V':'I');
  artifacts.push(publishRaw(ctx,{...opts,runId:opts.runId+'-e'+(i+1),rows,scope:{...opts.scope,eventLabel:label,...(e.signal?{timeSignals:[e.signal]}:{})}}));
 }
 if(!artifacts.length)throw Error('No time event received any instrument sample');
 return {...artifacts[0],rows:opts.rows.length,artifacts,canonical:true,unprocessed:true};
}
// Only the native private scope chooses this CSPRNG run identity. A
// concrete ID is stable across retries and independent of wall-clock time.
const pairedRunId=id=>typeof id==='string'&&/^dkts-routine-paired-[a-f0-9]{32}$/.test(id)&&!id.endsWith('0'.repeat(32));
function sameAppendArtifact(a,b,root=true){
 if(Object.is(a,b))return true;
 if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;
 const seq=v=>Array.isArray(v)||ArrayBuffer.isView(v)&&!(v instanceof DataView);
 if(seq(a)||seq(b)){
  if(!seq(a)||!seq(b)||a.length!==b.length)return false;
  for(let i=0;i<a.length;i++)if(!sameAppendArtifact(a[i],b[i],false))return false;
  return true;
 }
 const keys=o=>Object.keys(o).filter(k=>!root||!['createdAt','updatedAt'].includes(k)).sort();
 const ak=keys(a),bk=keys(b);
 return ak.length===bk.length&&ak.every((key,i)=>key===bk[i]&&sameAppendArtifact(a[key],b[key],false));
}
function appendOnlyContext(ctx,current){
 const source=ctx.data.artifacts,owner=ctx.project?.current?.();
 const check=()=>{if(current?.()!==true||ctx.project?.current?.()!==owner)throw Error('Original paired measurement project changed; journal kept');};
 const store={...source,publish(artifact,options={}){
  check();const existing=source.get?.(artifact.id);
  if(existing){
   if(!sameAppendArtifact(existing,artifact))throw Error('Conflicting existing paired measurement; kept journal: '+artifact.id);
   return {id:artifact.id,artifact:existing,changed:false};
  }
  // Core also refuses overwrite atomically; a synchronous event/other
  // listener cannot cause a later child of this run to hit a new project.
  const written=source.publish(artifact,{...options,appendOnly:true});
  check();
  const actual=source.get?.(artifact.id);
  if(!sameAppendArtifact(actual,artifact))throw Error('Original paired measurement publication changed; journal kept: '+artifact.id);
  return written;
 }};
 return {...ctx,data:{...ctx.data,artifacts:store},project:{...ctx.project,capture:()=>{check();const captured=ctx.project?.capture?.();check();return captured;}}};
}
function publishRun(ctx,opts){
 const rows=opts.rows;
 if(Array.isArray(opts.scope?.timeEvents)&&opts.scope.timeEvents.length>1)return publishTimeEvents(ctx,opts);
 if(rows?.length&&rows[0].source==='4200A-KXCI-PMU-SMU-CORUN'){
  const groups=new Map(),meta=rows.find(row=>row.corunMetadata)?.corunMetadata;
  rows.forEach((row,i)=>{if(row.sequence!==i+1||row.source!=='4200A-KXCI-PMU-SMU-CORUN')throw Error('Invalid co-run sequence');const key=row.corunChannel;if(!/^PMU[1-4]-[12]$/.test(key)&&key!=='D')throw Error('Invalid co-run channel');if(!groups.has(key))groups.set(key,[]);const g=groups.get(key);g.push({...row,corunRunSequence:row.sequence,sequence:g.length+1});});
  const artifacts=[];for(const [key,group] of groups){if(meta)group[0].corunMetadata=meta;
    const host=key==='D',role=host?'drain':group.some(r=>'gateVoltageV' in r||'gateCurrentA' in r)?'gate':'body';
    const scope={...opts.scope,pageName:(opts.scope?.pageName||'PMU SMU Co-run')+' · '+key,savedColumns:null,xColumn:host?'corunHostBeginS':'corunPmuTimeS',outputColumns:[role+'CurrentA',role+'VoltageV']};
    artifacts.push(publishRaw(ctx,{...opts,scope,runId:opts.runId+'-'+key,rows:group}));
  }return {...artifacts[0],rows:rows.length,artifacts,canonical:true,unprocessed:true};
 }
 if(!rows?.length||rows[0].source!=='4200A-KXCI-PMU')return publishRaw(ctx,opts);
 const groups=new Map();let sequence=0;for(const row of rows){
  if(row.sequence!==++sequence)throw Error('PMU run sequence is not contiguous');
  if(row.source!=='4200A-KXCI-PMU')throw Error('Mixed measurement sources');
  if(!groups.has(row.pulseResource))groups.set(row.pulseResource,[]);
  const group=groups.get(row.pulseResource);
  if(row.pulseChannelSequence!==undefined&&row.pulseChannelSequence!==group.length+1)throw Error('PMU channel sequence is not contiguous');
  group.push({...row,pulseRunSequence:row.sequence,sequence:group.length+1});
 }
 const artifacts=[];
 for(const [resource,group] of groups){
  let scope=opts.scope;
  const mapped=scope?.pulseTerminals?.[resource];
  if(mapped||groups.size>1){
   // Older captures lack the compiled map. Use explicit wiring or unambiguous parser
   // role fields, never group order or the other terminal's label.
   const wiring=scope?.settings?.terminals?.filter(t=>t.resource===resource&&SYMBOLS[t.logical])||[];
   const roles=Object.keys(ROLE_LETTER).filter(role=>group[0][role+'VoltageV']!=null&&group[0][role+'CurrentA']!=null);
   const terminal=mapped||(wiring.length===1?wiring[0].logical:roles.length===1?ROLE_LETTER[roles[0]]:null);
   scope={...scope,pulseTerminal:terminal};
   // R-20261223-001: each terminal keeps the signals its own table steps ask for.
   if(terminal&&Array.isArray(scope.readSignals)&&Array.isArray(scope.savedColumns)){
    const role=Object.keys(ROLE_LETTER).find(name=>ROLE_LETTER[name]===terminal),asks=quantity=>scope.readSignals.includes(quantity+terminal.toLowerCase());
    if(asks('I')||asks('V'))scope.savedColumns=[...new Set([...scope.savedColumns,...['pulse',role].flatMap(name=>[name+'VoltageV',name+'CurrentA'])])]
     .filter(key=>!/^(?:pulse|gate|body|drain|source)(?:Voltage|Current)[VA]$/.test(key)||(key.startsWith('pulse')||key.startsWith(role))&&asks(/Current/.test(key)?'I':'V'));
   }
  }
  artifacts.push(publishRaw(ctx,{...opts,scope,runId:groups.size>1?opts.runId+'-'+resource:opts.runId,rows:group}));
 }
 return {...artifacts[0],rows:rows.length,artifacts,canonical:true,unprocessed:true};
}
function publishSequence(ctx,opts){
 const groups=new Map(),stageResults=opts.stageResults||[];
 for(const [i,row] of opts.rows.entries()){
  if(row.sequence!==i+1||!Number.isSafeInteger(row.routineCycle)||!Number.isSafeInteger(row.stageIndex)||!row.pageId)throw Error('Invalid native routine provenance');
  const key=row.routineCycle+':'+row.stageIndex;
  if(!groups.has(key))groups.set(key,[]);
  const rows=groups.get(key);
  if(row.stageSequence!==rows.length+1||rows[0]&&row.pageId!==rows[0].pageId)throw Error('Routine stage row sequence mismatch');
  rows.push({...row,routineSequence:row.sequence,sequence:row.stageSequence});
 }
 const artifacts=[],errors=[],interleaved=new Map();
 for(const [key,rows] of groups){
  const stage=stageResults.find(s=>s.routineCycle===rows[0].routineCycle&&s.stageIndex===rows[0].stageIndex);
  if(!stage||stage.pageId!==rows[0].pageId){errors.push('Stage '+key+' status missing');continue;}
  if(stage.hybrid?.interleaved&&stage.hybrid.phase==='post-burst'){
   if(rows.length!==1||rows[0].interleavePoint!==stage.hybrid.burst){errors.push('Interleave point '+key+' provenance mismatch.');continue;}
   const id=stage.routineCycle+':'+stage.pageId,entry=interleaved.get(id)||{stage,rows:[],phases:[]};
   entry.rows.push(rows[0]);entry.phases.push({point:stage.hybrid.burst,pmuIdleObservedAtMs:stage.hybrid.pmuIdleObservedAtMs});
   interleaved.set(id,entry);continue;
  }
  // Keep the complete acquisition-time scope for every stage, including ordinary repeats.
  // Result fields are stage-local diagnostics, not part of the saved measurement settings.
  const {state,shutdown,error,rows:rowCount,stress,...recordedScope}=stage;
  const scope={...recordedScope,markCompliance:stage.markCompliance===true,routineRunId:opts.runId,
   ...(stage.stress?{stress:stage.stress}:{})};
  try{const p=publishRun(ctx,{...opts,scope,runId:opts.runId+'-c'+stage.routineCycle+'-s'+stage.stageIndex,runState:stage.state,rows});artifacts.push(...(p.artifacts||[p]));}
  catch(e){errors.push('Stage '+key+': '+String(e.message||e));}
 }
 for(const {stage,rows,phases} of interleaved.values()){
  const drainKept=['drainCurrentA','drainVoltageV'].filter(key=>!Array.isArray(stage.savedColumns)||stage.savedColumns.includes(key));
  const scope={pageId:stage.pageId,routineId:stage.routineId,pageName:stage.pageName.replace(/ · SMU 段后 \d+$/,' · 交错扫描'),
   pageKind:'smu-post-burst',routineCycle:stage.routineCycle,routineRunId:opts.runId,
   hybrid:{phase:'post-burst',interleaved:true,timeOrigin:'host-observed-pmu-idle',phases},
   savedColumns:['interleavePoint','programmedGatePmuV','programmedBodyPmuV','programmedDrainSmuV',...drainKept,'timeS'],
   xColumn:'programmedGatePmuV',outputColumns:drainKept};
  try{
   const ordinal=stage.stageIndex;
   const p=publishRun(ctx,{...opts,scope,runId:opts.runId+'-c'+stage.routineCycle+'-interleaved-'+ordinal,
    rows:rows.map((row,index)=>({...row,sequence:index+1}))});
   artifacts.push(...(p.artifacts||[p]));
  }catch(e){errors.push('Interleave '+stage.pageId+': '+String(e.message||e));}
 }
 return {rows:opts.rows.length,artifacts,errors,canonical:true,unprocessed:true};
}
 const api=Object.freeze({originalRange,pundSummary,pundMetadata,enduranceSummary,enduranceMetadata,peLoopSummary,peLoopMetadata,publishRaw,publishRun,pairedRunId,sameAppendArtifact,appendOnlyContext,publishSequence,statusSummary,assignAxes,localStamp,owner:OWNER,fields:FIELDS.map(x=>x[0])});
 window.DKDSPluginModules.define(OWNER,'measurementData',api,{replace:true});
})();

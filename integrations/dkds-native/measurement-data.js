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
  ['sequence','序号','','index'],['routineSequence','流程接收顺序','','index'],['routineCycle','流程循环','','index'],['stageIndex','流程阶段','','index'],['timeSegment','时间偏置段','','index'],['timeS','测量时间','s','x'],
  ['plannedTimeS','计划采样时间','s','raw'],
  ['segmentStartS','段实际起始时间','s','raw'],['plannedSegmentStartS','段计划起始时间','s','raw'],['segmentWidthS','段实际时长','s','raw'],['readDurationS','读数耗时','s','raw'],
  ['retentionTriggerS','读出触发时间','s','raw'],['retentionInstrumentTimeS','仪器读出内部时间','s','raw'],
  ['retentionResistanceOhm','阻态保持电阻','Ω','derived'],['sampleStartS','主机采样起点','s','raw'],['sampleWindowOverrun','采样窗口超时','','raw'],
  ['plannedXCurrentA','Xsweep 设定电流','A','raw'],['plannedPCurrentA','Psweep 设定电流','A','raw'],['xCurrentA','Xsweep 实测电流','A','raw'],['pCurrentA','Psweep 实测电流','A','raw'],
  ['plannedSourceVoltageV','源极设定电压','V','raw'],['plannedDrainVoltageV','漏极设定电压','V','raw'],['plannedGateVoltageV','栅极设定电压','V','raw'],
  ['plannedSourceCurrentA','源极设定电流','A','raw'],['plannedDrainCurrentA','漏极设定电流','A','raw'],['plannedGateCurrentA','栅极设定电流','A','raw'],
  ['plannedXVoltageV','Xsweep 设定电压','V','raw'],['plannedPVoltageV','Psweep 设定电压','V','raw'],
  ['plannedPBaseV','Psweep 基线设定','V','raw'],['plannedPPeakV','Psweep 峰值设定','V','raw'],
  ['pulseChannelSequence','通道原始点序','','index'],['pulseRunSequence','任务接收顺序','','index'],
  ['pulseVoltageV','脉冲实测电压','V','x'],['pulseCurrentA','脉冲实测电流','A','y'],
  ['drainVoltageV','漏极电压','V','x'],['drainCurrentA','漏极电流','A','y'],
  ['gateVoltageV','栅极电压','V','group'],['gateCurrentA','栅极电流','A','y'],
  ['sourceVoltageV','源极电压','V','group'],['sourceCurrentA','源极电流','A','y'],['bodyVoltageV','衬底电压','V','group'],['bodyCurrentA','衬底电流','A','y'],
  ['xVoltageV','Xsweep 电压','V','x'],['pVoltageV','Psweep 电压','V','group'],
  ['cycle','整体循环','','index'],['xRepeat','Xsweep 重复','','index'],
  ['xSegment','Xsweep 扫描段','','index'],['point','Xsweep 点序','','index'],
  ['pRepeat','Psweep 重复','','index'],['pSegment','Psweep 扫描段','','index'],
  ['pPoint','Psweep 点序','','index'],
  ['complianceFlag','触及限流标记','','raw'],['instrumentSample','仪器采样序号','','index'],['eventIndex','测量事件','','index']
 ];
 const STRINGS=[
  ['pulseResource','脉冲通道'],['pulseMode','脉冲采集方式'],['pulseProgram','脉冲任务类型'],['pulseStatusRaw','脉冲原始状态'],
  ['timeOrigin','时间来源'],['source','采集协议来源'],['measurementStatus','测量状态'],['measurementCompleteness','采样完整性'],
  ['complianceRole','触及限流端口'],['rawKxciResponse','KXCI 原始响应'],
  ['rawKxciResponses','各端口原始响应 JSON'],
  ['measurementStatusByRole','端口状态 JSON'],
  ['measurementOrder','采样端口顺序 JSON'],
  // Rev F 5-2: every SMU reading carries a status letter (N normal, C in
  // compliance). Flat per-port columns let the Data Center filter/plot points
  // without parsing the JSON column above.
  ['drainStatus','漏极点状态'],['gateStatus','栅极点状态'],['sourceStatus','源极点状态'],['bodyStatus','衬底点状态']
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
 // R-20261210-018: electrical columns use the accepted symbols, the same as the plot axes
 // (Vds, Ids, Vg, Ig …); set values say 设定. A sweep or pulse column takes the symbol of its
 // terminal; only when no terminal is known does it keep the Xsweep / Psweep wording.
 const SYMBOLS=Object.freeze({D:['Vds','Ids'],G:['Vg','Ig'],S:['Vs','Is'],B:['Vb','Ib']});
 const MEASURED=Object.freeze({timeS:'t',drainVoltageV:'Vds',drainCurrentA:'Ids',gateVoltageV:'Vg',gateCurrentA:'Ig',
  sourceVoltageV:'Vs',sourceCurrentA:'Is',bodyVoltageV:'Vb',bodyCurrentA:'Ib'});
 const PLANNED=/^planned(Drain|Gate|Source|Body)(Voltage|Current)/;
 const ROLE_TERMINAL=Object.freeze({Drain:'D',Gate:'G',Source:'S',Body:'B'});
 function sweepTerminal(role,scope){
  const saved=Object.entries(scope?.settings?.dc?.terminals||{}).find(([,row])=>row?.role===role)?.[0];
  return scope?.sweepTerminals?.[role]||saved||null;
 }
 function pulseTerminal(scope){
  const timing=scope?.settings?.timing;
  return (scope?.settings?.kind==='time'?timing?.pmu?.terminal:timing?.terminal)||null;
 }
 function columnName(key,name,scope){
  if(MEASURED[key])return MEASURED[key];
  if(key==='plannedTimeS')return 't 计划';
  const planned=PLANNED.exec(key);
  if(planned)return SYMBOLS[ROLE_TERMINAL[planned[1]]][planned[2]==='Voltage'?0:1]+' 设定';
  const sweep=/^(planned)?([xpXP])(Voltage|Current)/.exec(key);
  if(sweep){
   const symbol=SYMBOLS[sweepTerminal(sweep[2].toUpperCase(),scope)];
   return symbol?symbol[sweep[3]==='Voltage'?0:1]+(sweep[1]?' 设定':''):name;
  }
  const pulse=/^pulse(Voltage|Current)/.exec(key);
  if(pulse){
   const symbol=SYMBOLS[pulseTerminal(scope)];
   return symbol?symbol[pulse[1]==='Voltage'?0:1]:pulse[1]==='Voltage'?'Vpulse':'Ipulse';
  }
  return name;
 }
 // R-20261201-013 (FS-Pro organisation): one test = one X axis. DC tables use the
 // Xsweep terminal's voltage, time tests use the measurement time; a Psweep is
 // the curve group; measured currents are Y. Every other numeric channel stays
 // in the table as 'raw' so nothing is lost, but plots never guess the axis.
 function assignAxes(columns,{kind,retention,pulseRun,scope}={}){
  if(pulseRun)return columns;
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
   else if(/CurrentA$/.test(c.key)&&!/^(planned|x|p)/.test(c.key))c.role=c.values.some(Number.isFinite)?'y':'raw';
   else if(c.role==='x'||c.role==='group')c.role='raw';
  }
  return columns;
 }
 // FS-Pro style record name: test name #n (routine cycle), local wall time.
 function localStamp(value){const d=new Date(value);if(Number.isNaN(d.getTime()))return '';
  const p=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())+' '+p(d.getHours())+':'+p(d.getMinutes())+':'+p(d.getSeconds());}
 function publishRaw(ctx,{runId,rows,serial,startedAt,finishedAt,runState,source,scope,capture}={}){
  if(!ctx?.data?.model?.createTable||!ctx?.data?.artifacts?.publish)
   throw Error('DKDS Data Center model/Artifact publication is unavailable');
  if(!['completed','stopped','failed'].includes(runState))
   throw Error('Only finalized instrument runs can be published');
  const id=safeId(runId),instrument=safeId(serial);
  if(!/^[A-Za-z0-9._:-]{1,90}$/.test(id)||!instrument)
   throw Error('Verified KXCI run ID and instrument serial are required');
  if(!Array.isArray(rows)||rows.length<1)
   throw Error('No actual KXCI samples to publish');
  for(let i=0;i<rows.length;i++){
   const row=rows[i];
   const pulse=row?.source==='4200A-KXCI-PMU',smuPulse=row?.source==='4200A-KXCI-SMU-PULSE',timed=row?.source==='4200A-KXCI-SMU-TIMED';
   const partial=row?.measurementCompleteness==='partial';
   // Time bias rows carry only the selected signals; a skipped reading stays empty.
   // R-20261209-004: Point By Point rows hold only the Outputs read (e.g. Ig without Id).
   const pointByPoint=row?.source==='4200A-KXCI-TI';
   const hasSmuValues=timed||pointByPoint||row?.source==='4200A-KXCI-DO'?(partial||TIMED_SIGNALS.some(key=>Number.isFinite(row?.[key]))||Number.isFinite(row?.bodyCurrentA)):(Number.isFinite(row?.drainCurrentA)||smuPulse&&partial&&row?.drainCurrentA===null)&&
    (Number.isFinite(row?.drainVoltageV)||partial&&['4200A-KXCI-TI','4200A-KXCI-SMU-PULSE'].includes(row?.source));
   if(!['4200A-KXCI-TI','4200A-KXCI-DO','4200A-KXCI-RD','4200A-KXCI-PMU','4200A-KXCI-SMU-PULSE','4200A-KXCI-SMU-TIMED'].includes(row?.source)||row.sequence!==i+1||
      !Number.isFinite(row.timeS)||!(pulse?Number.isFinite(row.pulseVoltageV)&&Number.isFinite(row.pulseCurrentA):hasSmuValues)||!row.rawKxciResponse||
      !['complete','partial'].includes(row.measurementCompleteness))
    throw Error('Malformed/mixed/synthetic KXCI original record at '+(i+1));
  }
  const pulseRun=rows[0].source==='4200A-KXCI-PMU';
  if(rows.some(row=>(row.source==='4200A-KXCI-PMU')!==pulseRun||
    (row.source==='4200A-KXCI-SMU-PULSE')!==(rows[0].source==='4200A-KXCI-SMU-PULSE')||
    (row.source==='4200A-KXCI-SMU-TIMED')!==(rows[0].source==='4200A-KXCI-SMU-TIMED')))
   throw Error('Mixed pulse acquisition sources require separate tables');
  if(pulseRun&&rows.some(row=>row.pulseResource!==rows[0].pulseResource||row.pulseMode!==rows[0].pulseMode||row.pulseProgram!==rows[0].pulseProgram))throw Error('Mixed pulse channels or acquisition modes require separate tables');
  // Numeric acquisition channels stay in original units. Missing measurements
  // are NaN in the numeric DataTable; their null/status/response information
  // remains preserved verbatim in the raw metadata/text columns.
  const retention=rows[0].timeOrigin==='host-receipt',markCompliance=scope?.markCompliance===true;
  // Optional provenance columns that are empty for this run (routine indices of
  // a single test, unused planned levels …) are omitted instead of being stored
  // as all-NaN columns; core acquisition columns are always kept.
  const columns=FIELDS.filter(([key])=>!key.startsWith('retention')||retention).filter(([key])=>pulseRun?key!=='complianceFlag'&&rows.some(row=>row[key]!=null):
   !key.startsWith('pulse')&&!['plannedPBaseV','plannedPPeakV'].includes(key)&&(key==='complianceFlag'?markCompliance:ALWAYS_KEPT.has(key)&&rows.some(row=>key in row)||rows.some(row=>row[key]!=null))).map(([key,name,unit,role])=>({
   key,unit,dtype:'float64',
   // U7: PMU spot readings carry the sample time inside each pulse, not when the pulse ran.
   ...(pulseRun&&key==='timeS'&&rows[0].pulseMode==='spot'?{name:'脉冲内采样时刻',role:'raw'}:{name:columnName(key,name,scope),role}),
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
  assignAxes(columns,{kind:scope?.pageKind,retention,pulseRun,scope});
  for(const [key,name] of STRINGS.filter(([key])=>(pulseRun||!key.startsWith('pulse'))&&!(pulseRun&&STATUS_ROLES[key])&&(markCompliance||!COMPLIANCE_COLUMNS.has(key))&&(!saved||markCompliance&&COMPLIANCE_COLUMNS.has(key)))){
   if(STATUS_ROLES[key]){columns.push({key,name,unit:'',role:'raw',dtype:'string',values:rows.map(row=>pointStatus(row,STATUS_ROLES[key]))});continue;}
   columns.push({key,name,unit:'',role:'raw',dtype:'string',
    values:rows.map(row=>
     key==='rawKxciResponses'||key==='measurementStatusByRole'||key==='measurementOrder'
      ?JSON.stringify(row[key]??null):String(row[key]??''))});
  }
  const table=ctx.data.model.createTable({
   id:'dkts:kxci:'+id,
   name:scope?.pageName?[scope.pageName+(scope.routineCycle?' #'+scope.routineCycle:''),scope.eventLabel,scope.settingsSummary,
    pulseRun?rows[0].pulseResource:null,localStamp(startedAt)||startedAt].filter(Boolean).join(' · '):'4200A '+id,
   semanticType:'science.transport.iv',
   transient:false,
   source:source||{name:'KI4200A '+instrument},
   metadata:{instrument:'KI4200A',instrumentSerial:instrument,
    rawInstrumentResponse:true,...(pulseRun?{}:{pointStatus:statusSummary(rows)}),timeOrigin:retention?'host-receipt':rows[0].source==='4200A-KXCI-SMU-PULSE'?'instrument-after-mpulse':
     pulseRun&&rows[0].xSegment!=null?'instrument-per-segment':pulseRun||rows[0].source!=='4200A-KXCI-TI'?'instrument':'host-elapsed',...(pulseRun?{pulseResource:rows[0].pulseResource,pulseMode:rows[0].pulseMode,pulseProgram:rows[0].pulseProgram||'pulse-sweep'}:{}),...(scope?.pageId&&scope?.routineId?{dktsScope:Object.fromEntries(Object.entries(scope).filter(([key])=>key!=='settings'))}:{}),...(scope?.settings?{dktsSettings:scope.settings}:{}),
    acquisition:{runId:id,timestamp:String(startedAt||''),sequenceIndex:0,provenance:'source'},
    dktsRun:{finishedAt:String(finishedAt||''),runState,provenance:'kxci-native-acquisition'},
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
function publishRun(ctx,opts){
 const rows=opts.rows;
 if(Array.isArray(opts.scope?.timeEvents)&&opts.scope.timeEvents.length>1)return publishTimeEvents(ctx,opts);
 if(!rows?.length||rows[0].source!=='4200A-KXCI-PMU')return publishRaw(ctx,opts);
 const groups=new Map();let sequence=0;for(const row of rows){
  if(row.sequence!==++sequence)throw Error('PMU run sequence is not contiguous');
  if(row.source!=='4200A-KXCI-PMU')throw Error('Mixed measurement sources');
  if(!groups.has(row.pulseResource))groups.set(row.pulseResource,[]);
  const group=groups.get(row.pulseResource);
  if(row.pulseChannelSequence!==undefined&&row.pulseChannelSequence!==group.length+1)throw Error('PMU channel sequence is not contiguous');
  group.push({...row,pulseRunSequence:row.sequence,sequence:group.length+1});
 }
 const artifacts=[];for(const [resource,group] of groups)artifacts.push(publishRaw(ctx,{...opts,runId:groups.size>1?opts.runId+'-'+resource:opts.runId,rows:group}));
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
 const artifacts=[],errors=[];
 for(const [key,rows] of groups){
  const stage=stageResults.find(s=>s.routineCycle===rows[0].routineCycle&&s.stageIndex===rows[0].stageIndex);
  if(!stage||stage.pageId!==rows[0].pageId){errors.push('Stage '+key+' status missing');continue;}
  const scope={pageId:stage.pageId,routineId:stage.routineId,pageName:stage.pageName,pageKind:stage.pageKind,...(stage.savedColumns?{savedColumns:stage.savedColumns}:{}),markCompliance:stage.markCompliance===true,routineCycle:stage.routineCycle,stageIndex:stage.stageIndex,routineRunId:opts.runId,...(stage.timeSignals?{timeSignals:stage.timeSignals}:{})};
  try{const p=publishRun(ctx,{...opts,scope,runId:opts.runId+'-c'+stage.routineCycle+'-s'+stage.stageIndex,runState:stage.state,rows});artifacts.push(...(p.artifacts||[p]));}
  catch(e){errors.push('Stage '+key+': '+String(e.message||e));}
 }
 return {rows:opts.rows.length,artifacts,errors,canonical:true,unprocessed:true};
}
 const api=Object.freeze({publishRaw,publishRun,publishSequence,statusSummary,assignAxes,localStamp,owner:OWNER,fields:FIELDS.map(x=>x[0])});
 window.DKDSPluginModules.define(OWNER,'measurementData',api,{replace:true});
})();

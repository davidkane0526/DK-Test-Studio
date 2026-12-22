(() => {
 'use strict';
 const owner='com.dkts.keithley-4200',schema='dkts.4200.bench-evidence.v1',PREFIX='dkts:bench:';
 const copy=x=>x==null?null:JSON.parse(JSON.stringify(x));
 const validId=id=>typeof id==='string'&&/^[A-Za-z0-9._:-]{1,100}$/.test(id);
 const artifactId=runId=>PREFIX+runId;
 const offCommands=/^(?:DV[1-9]|AB|ME4|ZE|:PMU:ABORT|:PMU:OUTPUT:STATE [1-8],0)$/;
 const MAX_EVENTS=32768,RECENT=128,MAX_PRIORITY=64,RAW_BUDGET=8*1024*1024,PRIORITY_BUDGET=2*1024*1024;
 const MAX_EXPORT_BYTES=16*1024*1024,MAX_EXPORT_ROWS=250000;
 const utf8Bytes=text=>/[^\u0000-\u007f]/.test(text)?new TextEncoder().encode(text).byteLength:text.length;
 const limitMessage='Evidence exceeds the local size limit (16 MiB or 250,000 rows). In History, export full raw CSV separately for each record.';
 function exportBudget(maxBytes){
  const maximum=Math.min(MAX_EXPORT_BYTES,integer(maxBytes)??MAX_EXPORT_BYTES);
  let remaining=maximum;
  return {add(value){remaining-=utf8Bytes(JSON.stringify(value));if(remaining<0)throw Error(limitMessage);},maximum};
 }
 const integer=n=>Number.isSafeInteger(n)&&n>=0?n:null;
 function createRecorder({rawBudget=RAW_BUDGET,eventBudget=MAX_EVENTS,priorityBudget=PRIORITY_BUDGET}={}){
  let total=0,raw=0,criticalRaw=0,rejected=0,latest=null;
  const first=[],tail=[],priority=new Map(),requests=[],transitions=[];
  const keep=(list,entry,max)=>{list.push(entry);if(list.length>max)list.shift();};
  const promote=(entry,wire)=>{
   if(priority.has(entry.sequence))return;
   if(priority.size>=MAX_PRIORITY){
    const oldest=priority.get(priority.keys().next().value);
    if(oldest.priorityBytes){criticalRaw-=oldest.priorityBytes;oldest.entry.responseBase64=null;oldest.entry.rawDisposition='budget-omitted';}
    priority.delete(oldest.entry.sequence);
   }
   let priorityBytes=0;
   if(entry.rawDisposition==='budget-omitted'&&typeof wire==='string'&&criticalRaw+wire.length<=priorityBudget){
    priorityBytes=wire.length;criticalRaw+=priorityBytes;entry.responseBase64=wire;entry.rawDisposition=entry.transport==='rejected-prefix'?'received-prefix':'exact-frame';
   }
   priority.set(entry.sequence,{entry,priorityBytes});
  };
  function observe({sequence,command,sentAt,durationMs,error,wire,byteCount,transport,hostWrote}){
   total++;
   if(transport!=='frame')rejected++;
   const size=typeof wire==='string'?wire.length:0;
   const exact=wire!=null&&raw+size<=rawBudget;
   if(exact)raw+=size;
   const entry={sequence,command,sentAt,durationMs,wireRequestSuffix:'NUL',delivery:byteCount>0?'peer-replied':hostWrote===true?'host-socket-write':'attempted-host-write-unverified',
    transport,byteCount:integer(byteCount),responseBase64:exact?wire:null,
    rawDisposition:wire==null?'not-forwarded':exact?(transport==='rejected-prefix'?'received-prefix':'exact-frame'):'budget-omitted',
    error:error||null};
   latest={entry,wire};
   if(first.length<eventBudget)first.push(entry);else keep(tail,entry,RECENT);
   if(transport!=='frame'||offCommands.test(command))promote(entry,wire);
  }
  function rejectedReply(command,phase,error){
   if(!latest||latest.entry.command!==command)return;
   const {entry,wire}=latest;
   if(!entry.rejection)rejected++;
   entry.rejection={phase,message:String(error?.message||error)};
   promote(entry,wire);
  }
  function transition(value){
   if(transitions.at(-1)?.state!==value)keep(transitions,{state:value,at:new Date().toISOString(),afterExchange:latest?.entry.sequence??0},RECENT);
  }
  function stopRequested(){
   if(!requests.length)requests.push({kind:'operator-or-lifecycle-stop',at:new Date().toISOString(),afterExchange:latest?.entry.sequence??0});
  }
  function snapshot(){
   const bySequence=new Map();
   for(const entry of [...first,...tail,...Array.from(priority.values(),p=>p.entry)])bySequence.set(entry.sequence,entry);
   const entries=[...bySequence.values()].sort((a,b)=>a.sequence-b.sequence);
   const omittedExchanges=Math.max(0,total-entries.length),omittedBodies=entries.filter(x=>x.rawDisposition==='budget-omitted').length;
   const hostBytesUnavailable=entries.filter(x=>x.rawDisposition==='not-forwarded').length;
   const hostPrefixes=entries.filter(x=>x.rawDisposition==='received-prefix').length;
   return {observedExchanges:total,recordedExchanges:entries.length,omittedExchanges,omittedBodies,hostBytesUnavailable,hostPrefixes,
    rejectedExchanges:rejected,complete:!omittedExchanges&&!omittedBodies&&!hostBytesUnavailable&&!hostPrefixes,
    stopRequests:requests.slice(),transitions:transitions.slice(),entries};
  }
  return Object.freeze({observe,rejectedReply,transition,stopRequested,snapshot});
 }
 function equipment(connection){
  const inventory=connection?.inventory,identity=connection?.identity;
  const fw=slot=>slot?.physicalIdentityVerified===true&&typeof slot.firmwareVersion==='string'&&slot.firmwareVersion.trim()?slot.firmwareVersion.trim():null;
  const cards=(inventory?.slots||[]).filter(c=>!['empty','unknown'].includes(c.family)).map(slot=>({
   family:slot.family,channel:slot.channel??null,slot:slot.physicalSlotNo??slot.slot??null,logicalName:slot.physicalName||null,
   model:slot.physicalModel||null,serial:slot.physicalSerialNo||null,hardwareVersion:slot.hardwareVersion||null,
   firmware:fw(slot),firmwareSource:fw(slot)?'SystemUtil instrumentinfo/fwver (cached, identity matched)':null,
   identityVerified:slot.physicalIdentityVerified===true,ratingsVerified:slot.ratingsVerified===true
  }));
  return {chassis:identity?{model:identity.model||null,serial:identity.serial||null,idnRaw:identity.raw||null,idnVersion:identity.version||null,
    firmwareFromIdnIsNotCardFirmware:true,softwareVersion:inventory?.systemInfo?.softwareVersion||null,
    platformVersion:inventory?.systemInfo?.platformVersion||null,clariusVersion:inventory?.systemInfo?.clariusVersion||null}:null,
   cards,systemInfoFailure:inventory?.systemInfoError||null,
   ports:(inventory?.ports||[]).map(p=>({id:p.id,slot:p.slot??null,family:p.family,card:p.card??null,subchannel:p.subchannel??null,rpm:p.hasRpm===true})),
   cachedInstrumentInfo:(inventory?.instrumentInfoRecords||[]).map(p=>p.raw).filter(v=>v!=null)};
 }
 function finish({runId,description,run,scope,equipment:hardware,wiring,protection,recorder,pluginVersion}){
  const shutdown=run.shutdown||'unknown',diagnostics=recorder.snapshot();
  return {schema,runId,run:{...description,state:run.state,plannedOrEstimatedRows:integer(run.totalPoints),collectedRows:integer(run.totalRows),
    startedAt:run.startedAt??null,finishedAt:run.finishedAt??null,error:run.error||null,
    stages:copy(run.stageResults||[]),...(run.drainPreTriggerSnapshot?{drainPreTriggerSnapshot:copy(run.drainPreTriggerSnapshot)}:{})},software:{pluginVersion:pluginVersion||null},
   equipment:hardware,wiring:copy(wiring),protection:copy(protection),settings:copy(scope),
   shutdown:{state:shutdown,physicalConfidence:shutdown==='checked-on-instrument'?'confirmed':shutdown==='not-started'?'not-started':'unknown',
    failedToConfirm:['failed','unconfirmed'].includes(shutdown),
    commandExchangeIds:diagnostics.entries.filter(x=>offCommands.test(x.command)).map(x=>x.sequence)},
   diagnostics};
 }
 function publish(ctx,report,ids=[],{capture=true,archiveError=null}={}){
  if(!report||report.schema!==schema||!validId(report.runId))throw Error('Invalid bench evidence receipt');
  const data=ctx.data;
  const receipt={...report,archiveError,artifactIds:[...new Set(ids.filter(x=>typeof x==='string'&&x.startsWith('dkts:kxci:')))]};
  // Annotation, not a DataTable. Command replies never enter scientific inputs/plots.
  const artifact=data.model.createAnnotation({id:artifactId(report.runId),name:'4200A bench evidence · '+report.runId,
   semanticType:'dkts.4200.diagnostics',annotationType:schema,targetId:receipt.artifactIds[0]||'',
   source:{name:'DKTS observed acquisition diagnostics'},
   metadata:{dktsBenchRunId:report.runId,dktsBenchFinishedAt:report.run.finishedAt,dktsBenchState:report.run.state,
    dktsBenchArtifactIds:receipt.artifactIds,dktsBenchDiagnosticStatus:report.diagnostics.complete?'captured':'partial'},payload:receipt});
  data.artifacts.publish(artifact);
  if(capture)ctx.project?.capture?.();
  return artifact.id;
 }
 function reports(store){
  return (store.listMetadata?.({kind:'annotation'})||[]).filter(x=>x.id===artifactId(x.metadata?.dktsBenchRunId)&&validId(x.metadata?.dktsBenchRunId))
   .map(x=>({runId:x.metadata.dktsBenchRunId,ids:x.metadata.dktsBenchArtifactIds??[],finishedAt:x.metadata.dktsBenchFinishedAt||''}))
   .sort((a,b)=>b.finishedAt.localeCompare(a.finishedAt));
 }
 function validSource(meta,id){
  return meta?.id===id&&meta.kind==='data.table'&&meta.metadata?.rawInstrumentResponse===true&&!meta.metadata?.synthetic&&
   meta.metadata?.dktsRun?.provenance==='kxci-native-acquisition'&&id==='dkts:kxci:'+meta.metadata?.acquisition?.runId;
 }
 function runForSelection(store,selected=[]){
  const receipts=reports(store);
  if(!selected.length)return receipts[0]?.runId||null;
  const ids=[...new Set(selected)].filter(Boolean);
  const runs=ids.map(id=>{
   const meta=store.listMetadata?.({id})?.[0];
   if(!validSource(meta,id))return null;
   return meta.metadata.benchRunId||receipts.find(x=>x.ids.includes(id))?.runId||meta.metadata.dktsScope?.routineRunId||meta.metadata.acquisition.runId;
  });
  return runs.length&&runs.every(r=>validId(r)&&r===runs[0])?runs[0]:null;
 }
 function header(col){return (col.name||col.key)+(col.unit?'('+col.unit+')':'');}
 function tableCsv(ctx,store,info,reader,budget){
  const revision=store.artifactRevision?.(info.id)??info.artifactRevision;
  if(!Number.isSafeInteger(revision))throw Error('Archived Artifact revision unavailable: '+info.id);
  const read=(col,start,limit)=>{
   const part=store.readColumnRange(info.id,col.id??col.key,{start,limit});
   if(!part||part.artifactRevision!=null&&part.artifactRevision!==revision)throw Error('Archived Artifact changed: '+info.id);
   return part.values;
  };
  const chunks=[],columns=[],cell=ctx.io.csv.cell;
  const append=line=>{budget.add(line);chunks.push(line);};
  for(let offset=0;offset<info.rowCount;offset+=256){
   const range=reader.originalRange(info,offset,256,read);
   if(!offset){
    columns.push(...range.map(({key,name,unit,dtype})=>({key,name,unit,dtype})));
    append(columns.map(col=>cell(header(col))).join(','));
   }
   for(let i=0;i<range[0].values.length;i++)append(range.map(c=>{
    const v=c.values[i];return cell(v==null||typeof v==='number'&&!Number.isFinite(v)?'':Object.is(v,-0)?'-0':v);
   }).join(','));
  }
  if((store.artifactRevision?.(info.id)??info.artifactRevision)!==revision)throw Error('Archived Artifact changed: '+info.id);
  const meta=info.metadata;
  const result={artifactId:info.id,name:info.name,revision,rowCount:info.rowCount,
   scope:meta.dktsScope||null,settings:meta.dktsSettings||null,timeOrigin:meta.timeOrigin||null,rawSource:info.source,
   pulse:meta.pulseResource?{resource:meta.pulseResource,mode:meta.pulseMode,program:meta.pulseProgram,
    highOrWaveformStatusColumn:'pulseStatusRaw',lowStatusColumn:columns.some(c=>c.key==='pulseLowStatusRaw')?'pulseLowStatusRaw':null,
    statusInterpretation:'unverified'}:null,
   acquisition:meta.acquisition,quality:meta.dktsQuality||meta.pointStatus||null,columns,rawCsv:''};
  // Each CSV line has already been counted as a JSON string. Its two quote
  // bytes cover its escaped LF inside rawCsv, so this remains a safe upper bound.
  budget.add(result);return {...result,rawCsv:chunks.join('\n')};
 }
 function bundle(ctx,runId,{selected=[],record=null,maxBytes}={}){
  if(!validId(runId))throw Error('Select one original measurement run');
  const store=ctx.data.artifacts;
  if(selected.length&&runForSelection(store,selected)!==runId)throw Error('Selected artifacts do not belong to this run');
  const sidecar=store.get(artifactId(runId));
  const receipt=sidecar?.kind==='annotation'&&sidecar.annotationType===schema&&sidecar.payload?.runId===runId?sidecar.payload:null;
  const reader=ctx.modules.require('measurementData'),ids=new Set([...selected,...(receipt?.artifactIds||[]),...(record?.id===runId?record.artifactIds||[]:[])]);
  const tables=[],missingArtifacts=[];
  const sources=(store.listMetadata?.({kind:'data.table'})||[]).filter(t=>validSource(t,t.id));
  for(const table of sources)if(table.metadata.benchRunId===runId||table.metadata.dktsScope?.routineRunId===runId||table.metadata.acquisition.runId===runId)ids.add(table.id);
  const matches=sources.filter(t=>ids.has(t.id));
  if(!receipt&&!matches.length)throw Error('No evidence from this project for this run');
  const total=matches.reduce((n,t)=>n+t.rowCount,0);
  if(total>MAX_EXPORT_ROWS)throw Error(limitMessage);
  for(const id of ids)if(!matches.some(t=>t.id===id))missingArtifacts.push(id);
  const details={...(receipt||{})};delete details.schema;delete details.runId;delete details.artifactIds;
  const diagnostics=details.diagnostics??null;delete details.diagnostics;
  const run=details.run||{state:record?.state||matches[0]?.metadata?.dktsRun?.runState||'unknown',
   startedAt:matches[0]?.metadata?.acquisition?.timestamp??null,finishedAt:matches[0]?.metadata?.dktsRun?.finishedAt??null,
   collectedRows:integer(record?.rows),plannedOrEstimatedRows:null};
  const envelope={schema,runId,createdAt:new Date().toISOString(),...details,run,legacyEvidence:!receipt,
   shutdown:details.shutdown||{state:record?.shutdown||'unknown',physicalConfidence:'unknown'},
   coverage:{rowsExported:total,missingArtifacts,rawTables:matches.length,
    diagnosticStatus:!diagnostics?'legacy-or-unavailable':diagnostics.complete?'captured':'partial',
    missingCardFirmware:details.equipment?.cards.filter(card=>card.firmware==null).map(({family,channel,slot})=>({family,channel,slot}))??null,
    captureStatus:run.state==='completed'&&!matches.some(t=>t.metadata?.dktsQuality?.receivedRowsComplete===false)&&!missingArtifacts.length&&matches.length&&!details.archiveError?'completed':
     run.state==='stopped'||run.state==='failed'||run.state==='interrupted'?'partial-or-no-data':'unknown'},
   diagnostics,tables};
  const budget=exportBudget(maxBytes);
  budget.add(envelope);
  // Bound total materialization before making a whole CSV string or a native
  // bridge payload. One separator per table is included in the byte budget.
  for(const id of ids){
   const table=matches.find(t=>t.id===id);
   if(table){budget.add(',');tables.push(tableCsv(ctx,store,table,reader,budget));}
  }
  return envelope;
 }
 async function save(ctx,runId,opts){
  const payload=bundle(ctx,runId,opts),summary=payload.coverage,content=JSON.stringify(payload);
  if(utf8Bytes(content)>MAX_EXPORT_BYTES)throw Error(limitMessage);
  const saved=await ctx.io.saveText({defaultName:'DKTS_4200A_'+runId.replace(/:/g,'-')+'_evidence.json',
   content,filters:[{name:'4200A Bench Evidence',extensions:['json']}]});
  return saved?summary:null;
 }
 const api=Object.freeze({schema,createRecorder,equipment,finish,publish,reports,runForSelection,bundle,save,artifactId});
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 if(typeof window!=='undefined'&&window.DKDSPluginModules)window.DKDSPluginModules.define(owner,'benchEvidence',api,{replace:true});
})();

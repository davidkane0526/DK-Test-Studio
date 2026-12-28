(()=>{
'use strict';
// Narrow saved routine admission and original archive identity for the one
// existing direct-SMU fixed-bias System Mode timing family. No commands,
// timing synthesis, output changes, device access or alternate executor.
const ROLE=Object.freeze({D:'drain',G:'gate',S:'source'});
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const integer=n=>Number.isSafeInteger(n)&&n>0;
const single=(rows,key)=>Array.isArray(rows)&&rows.length===1&&rows[0]===key;
const empty=rows=>Array.isArray(rows)&&rows.length===0;
function pageSpec(page){
 const t=page?.timing,e=t?.events?.[0];
 if(page?.kind!=='time'||page.template!=='time'||page.timeline||page.stress||page.stepPlan||t?.mode!=='native-fixed'||
    !Array.isArray(t.segments)||t.segments.length!==1||!Array.isArray(t.events)||t.events.length!==1||
    !Object.hasOwn(ROLE,e?.terminal)||!['Current','Voltage'].includes(e.quantity)||!Array.isArray(page.terminals)||page.terminals.length!==4)return null;
 const ports=Object.fromEntries(page.terminals.map(row=>[row.logical,row.resource]));
 if(!['D','G','S','B'].every(k=>Object.hasOwn(ports,k))||Object.keys(ports).length!==4||ports.B!=='None'||
    Object.values(ports).some(r=>!['None','GNDU'].includes(r)&&!/^SMU[1-8]$/.test(r))||
    !/^SMU[1-8]$/.test(ports.D)||!/^SMU[1-8]$/.test(ports[e.terminal]))return null;
 // Use the same existing native time-event whole-microsecond normalization
 // and documented single instrument task/cycle bounds, not a new time rule.
 const clock=value=>{const n=Number(value),us=Math.round(n*1e6);return Number.isFinite(n)&&Math.abs(n*1e6-us)<=1e-3?us/1e6:NaN;};
 const points=Number(e.points),cycles=Number(t.cycles),startS=clock(e.startS),intervalS=clock(e.intervalS),windowS=Number(e.averageS);
 if(!integer(points)||points>4096||!integer(cycles)||cycles>10000||!integer(points*cycles)||
    !Number.isFinite(startS)||startS<0||startS>100||!Number.isFinite(intervalS)||intervalS<0||intervalS>10||!Number.isFinite(windowS))return null;
 const quantity=e.quantity==='Current'?'I':'V',role=ROLE[e.terminal],channel=Number(ports[e.terminal].slice(3));
 // The existing saved native-fixed compatibility policy reads all active
 // voltage/current functions even with one selected plot event. Keep those
 // original DO/RD columns and sidecar values, never narrow the instrument.
 const rawSignals=Object.freeze(['S','D','G'].filter(k=>/^SMU[1-8]$/.test(ports[k])).flatMap(k=>['V','I'].map(q=>Object.freeze({
  name:q+ports[k].slice(3),role:ROLE[k],quantity:q,column:ROLE[k]+(q==='I'?'CurrentA':'VoltageV'),plot:q+k.toLowerCase() }))));
 return Object.freeze({signal:quantity+e.terminal.toLowerCase(),column:role+(quantity==='I'?'CurrentA':'VoltageV'),role,quantity,channel,rawSignals,
  nativeSignal:quantity+channel,timestamp:'CH'+ports.D.slice(3)+'T',points,cycles,expectedRows:points*cycles,startS,intervalS,windowS});
}
function scopeSpec(scope){
 const p=pageSpec(scope?.settings);
 if(!p||scope.pageKind!=='time'||scope.pageId!==scope.settings.id||scope.routineId!==scope.settings.routineId||
    scope.stress||scope.hybrid||scope.corun||scope.stopCapability||scope.timeEvents!==undefined||scope.timeEventGrid!==undefined||
    !single(scope.timeSignals,p.signal)||!same(scope.savedColumns,['timeS',p.column]))return null;
 return p;
}
function timingMatches(t,p){
 return !!t&&t.count===p.points&&t.cycles===p.cycles&&t.startS===p.startS&&t.intervalS===p.intervalS&&t.windowS===p.windowS&&
  ['IT1','IT2','IT3'].includes(t.integration)&&Number.isFinite(t.durationS)&&t.events===undefined&&t.schedule===undefined&&!t.retention;
}
function compiledFixedTime(page,entry,stage){
 const p=pageSpec(page),original=scopeSpec(entry?.scope),compiledScope=scopeSpec(stage?.scope),input=entry?.input,c=stage?.compiled,s=c?.system;
 if(!p||!original||!compiledScope||!same(original,p)||!same(compiledScope,p)||
    !same(entry.scope.settings,page)||!same(stage.scope.settings,entry.scope.settings)||
    input?.executionMode!=='system'||input.pageKind!=='time'||input.timeList||input.smuListPulse||input.smuTimed||input.dcList||
    input.retentionPlan||input.retentionSchedule||input.corunTopology||!empty(input.rpmRoutes)||!single(input.requestedOutputs,p.signal)||
    c?.commandMode!=='KXCI-SYSTEM-ME1'||c.canExecute!==true||c.physicalVerified!==true||c.capabilityVerified!==true||c.requiresInterlock!==false||
    c.stopCapability||c.pulse||c.smuPulse||c.corun||c.stages||!s||s.stopCapability||s.retentionSmu||s.retentionSchedule||s.timeList||s.dcList||!empty(s.rpmRoutes)||
    !timingMatches(input.timeProgram,p)||!timingMatches(c.timeProgram,p)||!timingMatches(s.timing,p)||
    c.totalPoints!==p.expectedRows||s.count!==p.points||s.cycles!==p.cycles||!single(s.requestedOutputs,p.signal)||
    !Array.isArray(s.xValues)||s.xValues.length!==1||s.pRole!==null||!empty(s.pValues)||s.timestamp!==p.timestamp||
    !same(s.signals,p.rawSignals.map(({name,role,quantity})=>({name,role,quantity})))||
    !Array.isArray(input.plotSignals)||!same([...input.plotSignals].sort(),p.rawSignals.map(x=>x.plot).sort())||
    c.channels?.[p.role]!==p.channel||!Array.isArray(s.cleanup))return false;
 // Same real System Mode cleanup route, not an instrument timed module.
 const stop=s.cleanup.indexOf('ME4'),off=s.cleanup.indexOf('ZE'),standby=s.cleanup.indexOf('SS');
 return stop>=0&&standby>stop&&off>standby;
}
function originalStageSpec(stage,original){
 const p=scopeSpec(stage),o=scopeSpec(original);
 if(!p||!o||!same(p,o)||stage.pageId!==original.pageId||stage.routineId!==original.routineId||
    !same(stage.settings,original.settings)||!Number.isSafeInteger(stage.rows)||stage.rows<0||stage.rows>p.expectedRows||
    stage.state==='completed'&&stage.rows!==p.expectedRows)return null;
 return p;
}
function originalRow(row,p,parse){
 if(!p||typeof parse!=='function'||!['4200A-KXCI-DO','4200A-KXCI-RD'].includes(row?.source)||
    row.measurementCompleteness!==(row.source==='4200A-KXCI-DO'?'complete':'partial')||
    !same(row.measurementOrder,p.rawSignals.map(x=>x.name))||!Number.isFinite(row.timeS)||row.timeS<0||
    row.source==='4200A-KXCI-RD'&&row.timeS===0||!Number.isFinite(row[p.column])||
    !integer(row.cycle)||row.cycle>p.cycles||!integer(row.point)||row.point>p.points||row.stageSequence!==(row.cycle-1)*p.points+row.point)return false;
 const raw=row.rawKxciResponses,primary=p.rawSignals.find(x=>x.role==='drain'&&x.quantity==='I')?.name;
 if(!raw||Object.keys(raw).length!==p.rawSignals.length+1||typeof raw.timestamp!=='string'||raw[primary]!==row.rawKxciResponse)return false;
 try{
  const times=parse(raw.timestamp);
  if(times.length!==1||times[0].literal!==raw.timestamp||!Object.is(times[0].value,row.timeS))return false;
  const byRole={};let complianceRole=null;
  // Exact existing systemRows status fold, on the exact original raw tuple.
  for(const signal of p.rawSignals){
   const text=raw[signal.name];if(typeof text!=='string')return false;
   const values=parse(text);if(values.length!==1||values[0].literal!==text||!Object.is(values[0].value,row[signal.column]))return false;
   const value=values[0],before=byRole[signal.role];
   byRole[signal.role]=before==='C'||value.status==='C'?'C':before==='N'&&value.status==='N'?'N':before?'unknown':value.status;
   if(value.status==='C')complianceRole=signal.role;
  }
  const status=complianceRole?'C':Object.values(byRole).every(x=>x==='N')?'N':'unknown';
  return Object.keys(byRole).length===Object.keys(row.measurementStatusByRole||{}).length&&Object.keys(byRole).every(k=>byRole[k]===row.measurementStatusByRole[k])&&
   row.complianceRole===complianceRole&&row.measurementStatus===status;
 }catch{return false;}
}
const api=Object.freeze({pageSpec,scopeSpec,compiledFixedTime,originalStageSpec,originalRow});
if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(typeof window!=='undefined'&&window.DKDSPluginModules)window.DKDSPluginModules.define('com.dkts.keithley-4200','pairedSmuTimePolicy',api,{replace:true});
})();

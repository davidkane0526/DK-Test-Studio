(() => {
 'use strict';
 // Closed local projection. No run/project identifiers, editable metadata,
 // raw samples, native transport or capability objects leave this module.
 const connections=new Set(['disconnected','connecting','connected','error']);
 const tests=new Set(['iv','dc','transfer','output','dualgate','dualgate-sync','pund','endurance','pe-loop','prog-erase','retention','arb','pmu-smu-corun','pmu-smu-hybrid','pmu-smu-interleave','time','smu-list-pulse','pulse','cv','stress','bti','hci','pmu-smu-timeline']);
 const runKinds=new Set(['test','routine']);
 const runStates=new Set(['running','stopping','completed','stopped','failed']);
 const count=value=>Number.isSafeInteger(value)&&value>=0;
 const unavailable=()=>Error('Paired test context unavailable.');
 function activeRun(status){
  // activeProjectRun is the runtime's project identity comparison; its outer
  // runId is an app run identity, not the runner's internal job ID. Do not
  // inspect another project's run metadata, counters or samples.
  if(status.activeProjectRun!==true||typeof status.runId!=='string'||!status.runId.trim()||
     status.run?.state==='idle')return null;
  const kind=status.runInfo?.kind,state=status.run?.state;
  const rows=status.run?.totalRows,points=status.run?.totalPoints??null;
  if(!runKinds.has(kind)||!runStates.has(state)||!count(rows)||(points!==null&&!count(points)))throw unavailable();
  return Object.freeze({kind,state,rows,points});
 }
 function createSnapshot({status,active,catalogTemplateOf,staged}){
  return ()=>{
   try{
    if(staged())throw unavailable();
    const current=status(),connection=current?.connection?.phase,shutdownUnknown=current?.shutdownUnknown;
    if(!connections.has(connection)||typeof shutdownUnknown!=='boolean')throw unavailable();
    const selected=catalogTemplateOf(active());
    const selectedTestKind=tests.has(selected)?selected:null;
    const run=activeRun(current);
    // A synchronous local read cannot be published as a staged candidate.
    if(staged())throw unavailable();
    return Object.freeze({schema:1,connection,selectedTestKind,activeRun:run,shutdownUnknown});
   }catch{
    // Never expose source errors, private project names, paths or identities.
    throw unavailable();
   }
  };
 }
 window.DKDSPluginModules.define('com.dkts.keithley-4200','pairedTestContext',Object.freeze({createSnapshot}),{replace:true});
})();

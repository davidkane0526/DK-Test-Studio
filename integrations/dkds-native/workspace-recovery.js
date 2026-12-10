/* DKTS workspace recovery (R-20261201-006): what is kept for a 4200A project.
   The storage and the restore rules come from the host (ctx.recovery). */
'use strict';
(() => {
 const SCHEMA='dkts.workspace-recovery.v1';
 const validResult=result=>Array.isArray(result?.rows)&&result.rows.length>0;
 // R-20261209-041: a project closed without saving must not come back, but the
 // records of the projects still open must stay. Only the snapshot points at the
 // closed project: replace it with the open one, or drop it when nothing is open.
 // Its runs become unreferenced; load() skips them and prune() expires them.
 async function forgetProject(recovery,storage,current){
  if(current){await recovery.saveSnapshot(current);await recovery.prune();}
  else await storage.delete('snapshot');
 }
 const attach=host=>Object.freeze({SCHEMA,forgetProject,
  create:(storage,options={})=>host.create(storage,{...options,schema:SCHEMA,validResult}),
  memoryStorage:()=>host.memoryStorage(),
  indexedDbStorage:(factory,name='dkts-workspace-recovery-v1')=>host.indexedDbStorage(factory,name)});
 const api=Object.freeze({attach});
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 if(typeof window!=='undefined'&&window.DKDSPluginModules)window.DKDSPluginModules.define('com.dkts.keithley-4200','workspaceRecovery',api,{replace:true});
})();

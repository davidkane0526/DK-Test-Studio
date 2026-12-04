/* DKTS workspace recovery (R-20261201-006): what is kept for a 4200A project.
   The storage and the restore rules come from the host (ctx.recovery). */
'use strict';
(() => {
 const SCHEMA='dkts.workspace-recovery.v1';
 const validResult=result=>Array.isArray(result?.rows)&&result.rows.length>0;
 const attach=host=>Object.freeze({SCHEMA,
  create:(storage,options={})=>host.create(storage,{...options,schema:SCHEMA,validResult}),
  memoryStorage:()=>host.memoryStorage(),
  indexedDbStorage:(factory,name='dkts-workspace-recovery-v1')=>host.indexedDbStorage(factory,name)});
 const api=Object.freeze({attach});
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 if(typeof window!=='undefined'&&window.DKDSPluginModules)window.DKDSPluginModules.define('com.dkts.keithley-4200','workspaceRecovery',api,{replace:true});
})();

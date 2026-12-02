/* DKTS workspace recovery (R-20261201-006): what is kept for a 4200A project.
   The storage and the restore rules are in framework-recovery.js. */
'use strict';
(() => {
 const base=()=>typeof window!=='undefined'&&window.DKDSPluginModules?
  window.DKDSPluginModules.require('com.dkts.keithley-4200','frameworkRecovery'):require('./framework-recovery.js');
 const SCHEMA='dkts.workspace-recovery.v1';
 const validResult=result=>Array.isArray(result?.rows)&&result.rows.length>0;
 const create=(storage,options={})=>base().create(storage,{...options,schema:SCHEMA,validResult});
 const memoryStorage=()=>base().memoryStorage();
 const indexedDbStorage=(factory,name='dkts-workspace-recovery-v1')=>base().indexedDbStorage(factory,name);

 const api=Object.freeze({create,memoryStorage,indexedDbStorage,SCHEMA});
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 if(typeof window!=='undefined'&&window.DKDSPluginModules)window.DKDSPluginModules.define('com.dkts.keithley-4200','workspaceRecovery',api);
})();

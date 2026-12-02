(()=>{
 'use strict';
 // Shared context of the 4200A workbench files.
 //  app  - functions and fixed values that one file offers to the others
 //  late - the same functions, looked up when called, so files may call each other
 //  ws   - the workbench state that changes while it is open
 function create(){
  const app=Object.create(null),ws=Object.create(null),calls=new Map();
  const late=new Proxy(Object.freeze({}),{get(_,name){
   if(!calls.has(name))calls.set(name,(...args)=>{
    if(typeof app[name]!=='function')throw Error('Workbench function is not ready: '+String(name));
    return app[name](...args);
   });
   return calls.get(name);
  }});
  return Object.freeze({app,late,ws});
 }
 window.DKDSPluginModules.define('com.dkts.keithley-4200','panelContext',Object.freeze({create}),{replace:true});
})();

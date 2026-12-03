(()=>{
 'use strict';
 // The draggable touch number pad.
 // Part of the 4200A workbench: see panel-context.js for "late", "app" and "ws".
 function attach({ctx,app,late,ws}){
  const {tr,fsproField}=late;
  const {units,PAGE,touchNumeric}=app;
  Object.assign(app,{openNumericPad});
  const pad=ctx.ui.parts.createNumericPad({units,tr,field:fsproField});
  if(touchNumeric)ws.stopDialogPad=pad.serveDialogs();
  function openNumericPad(input,title,commit){
   if(!touchNumeric||!input)return;
   ws.pad?.close?.();ws.pad=null;
   pad.open(input,title,commit,{host:ws.editorRegion?.closest?.('#'+PAGE)||null,
    opened:pop=>{ws.pad=pop;},closed:pop=>{if(ws.pad===pop)ws.pad=null;}});
  }
 }
 window.DKDSPluginModules.define('com.dkts.keithley-4200','numericPadPanel',Object.freeze({attach}),{replace:true});
})();

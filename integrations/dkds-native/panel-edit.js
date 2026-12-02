(()=>{
 'use strict';
 // Project edits that are validated before they are saved.
 // Part of the 4200A workbench: see panel-context.js for "late", "app" and "ws".
 function attach({ctx,app,late,ws}){
  const {tr,state,active,saveProject,persist,refreshParameterIssue,showEditor,render}=late;
  const {model,segmentDrafts}=app;
  Object.assign(app,{commitTransaction,change,changeSweep,changeSegment,removeSweepSegment,revealSweepIssue});
  function commitTransaction(fn){
   try{persist(fn());}
   catch(error){ctx.status.set('参数无效：'+String(error.message||error));render();}
  }
  function change(logical,key,value){
   commitTransaction(()=>model.edit(state(),logical,{[key]:value}));
  }
  function changeSweep(key,value){
   commitTransaction(()=>model.editSweep(state(),{[key]:value}));
  }
  function displaySegmentError(error){
   const message=String(error?.message||error);
   if(message.startsWith('SWEEP_DIRECTION'))return tr('扫描起止值不同时，步进不能为 0。','A sweep with different endpoints requires a nonzero step.');
   if(message.startsWith('SWEEP_ENDPOINT'))return tr('该步进无法恰好到达终止值。','The step cannot reach the exact endpoint.');
   if(message.startsWith('SWEEP_STEP'))return tr('起始值与终止值相同时，步进须为 0。','Identical endpoints require zero step.');
   if(message.startsWith('SWEEP_POINTS'))return tr('该扫描段超过 4096 个点。','This segment exceeds 4096 points.');
   if(message.startsWith('Invalid numeric input'))return tr('这里需要有效的数字。','Enter a valid number.');
   return message;
  }
  function changeSegment(axis,index,key,value,live=false){
   const pageId=active().id,segmentKey=axis+'-'+index;
   const drafts=segmentDrafts.get(pageId)||new Map();
   const values={...drafts.get(segmentKey)?.values,[key]:value};
   try{
    const next=model.editSegment(state(),axis,index,values);
    drafts.delete(segmentKey);
    if(!drafts.size)segmentDrafts.delete(pageId);
    if(ws.sweepIssue?.pageId===pageId&&ws.sweepIssue.axis===axis&&ws.sweepIssue.index===index)ws.sweepIssue=null;
    if(live){
     saveProject(next);
     const page=next.pages.find(row=>row.id===pageId);
     const segments=axis==='X'?page.sweep.xSegments:page.sweep.pSegments;
     for(const control of ws.parameters.querySelectorAll?.('[data-dkts-sweep-key][data-dkts-parameter-path]')||[]){
      const [owner,row,field]=control.getAttribute('data-dkts-parameter-path').split('.');
      if(owner!==axis||field==='range'||field==='speed'||(Number(row)===index&&field===key)||
         drafts.get(axis+'-'+row)?.values[field]!==undefined)continue;
      if(segments[row]?.[field]!==undefined)control.value=segments[row][field];
     }
     refreshParameterIssue(page);
    }else persist(next);
   }catch(error){
    const message=displaySegmentError(error);
    drafts.set(segmentKey,{axis,index,key,values,message});
    segmentDrafts.set(pageId,drafts);
    if(live)refreshParameterIssue(active());
    else{ctx.status.set(message);render();}
   }
  }
  function removeSweepSegment(axis,index){
   commitTransaction(()=>{
    const pageId=active().id,next=model.removeSegment(state(),axis,index);
    const drafts=segmentDrafts.get(pageId);
    if(drafts){
     const shifted=new Map();
     for(const draft of drafts.values()){
      if(draft.axis===axis&&draft.index===index)continue;
      const i=draft.axis===axis&&draft.index>index?draft.index-1:draft.index;
      shifted.set(draft.axis+'-'+i,{...draft,index:i});
     }
     if(shifted.size)segmentDrafts.set(pageId,shifted);else segmentDrafts.delete(pageId);
    }
    if(ws.sweepIssue?.pageId===pageId)ws.sweepIssue=null;
    return next;
   });
  }
  function revealSweepIssue(pageId,axis,index,key,message){
   ws.sweepIssue={pageId,axis,index,key,message};
   showEditor(pageId,'sweep');
   const row=index===null?ws.parameters.querySelector?.('[data-dkts-sweep-panel="'+axis+'"]'):
    ws.parameters.querySelector?.('[data-dkts-sweep-row="'+axis+'-'+index+'"]');
   const control=row?.querySelector?.('[data-dkts-sweep-key="'+key+'"]');
   control?.scrollIntoView?.({block:'nearest'});
   control?.focus?.({preventScroll:true});
   ctx.status.set(message);
  }

 }
 window.DKDSPluginModules.define('com.dkts.keithley-4200','editPanel',Object.freeze({attach}),{replace:true});
})();

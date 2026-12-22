(()=>{
 'use strict';
 // Starting a test and the notices around it.
 // Part of the 4200A workbench: see panel-context.js for "late", "app" and "ws".
 function attach({ctx,app,late,ws}){
  const {tr,t,state,openRunResults,revealSweepIssue,pageParameterIssue,pulseEditorInfo,render}=late;
  const {model,units,measurementRuntime}=app;
  Object.assign(app,{askRunCount,compactAlert,openExecution});
  // R-20261201-007: the only input remains the run count. Show any timed-stop
  // limitation inline, without adding an approval step.
  async function askRunCount(title,value=1,deferredStop=false){
   const notice=deferredStop?'\n'+tr('SMU 定时阶段不能即时停止，输出可能持续到该阶段结束。','An SMU timed stage cannot stop immediately and may source until the stage ends.'):'';
   let message=title+notice;
   for(;;){
    const result=await ctx.ui.dialogs.show({title:tr('测试次数','Number of runs'),message,size:'comfortable',
     defaultAction:'dkts-execute',cancelAction:'cancel',
     input:{type:'number',label:tr('测试次数','Number of runs'),value:String(value)},
     actions:[{id:'cancel',label:t('取消'),kind:'secondary'},
      {id:'dkts-execute',label:tr('执行','Run'),kind:'danger',autofocus:true}]});
    if(result?.action!=='dkts-execute')return null;
    value=String(result.value??'').trim();
    if(/^[1-9][0-9]*$/.test(value)&&Number(value)<=10000)return Number(value);
    message=tr('测试次数须为 1–10000 的整数。','Enter a whole number from 1 to 10000.')+notice;
   }
  }
  // R-20261201-015 item 10: one-line preflight notices use a compact centred
  // popover instead of the full-width modal dialog.
  function compactAlert({title,message}){
   return ctx.ui.parts.showCompactAlert({units,title,message,ok:tr('知道了','OK'),id:'dkts-compact-alert-ok'});
  }
  async function handleMeasurementAction(page,prepared,count=1){
   const current=measurementRuntime.status();
   if(current.run.running){
    try{measurementRuntime.stop();}finally{app.endStandingMeasurement?.();}
    return;
   }
   if(!page||!prepared?.canExecute||ws.runConfirmationPending)return;
   ws.runConfirmationPending=true;
   try{
   const latest=state().pages.find(item=>item.id===page.id);
   if(!latest||pageParameterIssue(latest)||JSON.stringify({...latest,sweep:{...latest.sweep,loops:page.sweep.loops}})!==JSON.stringify(page)){
    ctx.status.set(tr('参数已变化，请重新检查后执行。','The parameters changed. Review them and run again.'));
    return;
   }
   const {pulse,smuPulse}=prepared.compiled||{};
   if(prepared.deferredCompilation){
    const latestRoute=pulseEditorInfo(page);
    if(!latestRoute?.canExecute||latestRoute.signature!==prepared.signature){
     ctx.status.set(latestRoute?.reason||tr('脉冲输出路径已变化，请重新检查后执行。','The pulse output path changed. Review it and run again.'));
     return;
    }
   }else if(pulse||smuPulse){
    const latestPrepared=measurementRuntime.prepare(page);
    if(!latestPrepared.canExecute||JSON.stringify(latestPrepared.input)!==JSON.stringify(prepared.input)){
     ctx.status.set(tr('脉冲输出路径已变化，请重新检查后执行。','The pulse output path changed. Review it and run again.'));
     return;
    }
   }
   let started;
   try{
    if(count>1){
     // Repeated runs use the native routine executor: one record per run.
     const repeated=prepared.deferredCompilation?null:measurementRuntime.prepareRoutine([page],String(count));
     if(repeated&&!repeated.canExecute){
      await compactAlert({title:tr('执行前检查','Execution preflight'),message:repeated.reason||tr('此测试暂不支持多次执行。','This test cannot run repeatedly.')});
      return;
     }
     ws.runPageId=page.id;
     started=measurementRuntime.startRoutine([page],String(count),true,page.name);
    }else{
     ws.runPageId=page.id;
     started=measurementRuntime.start(page,true);
    }
    const points=prepared.deferredCompilation?(started?.totalPoints??started?.prepared?.pointCount):prepared.pointCount;
    const countText=!prepared.deferredCompilation&&count>1?count+' × ':'';
    ctx.status.set(tr('4200A 测量已启动','4200A started')+(Number.isSafeInteger(points)?
     tr(' · 计划 ',' · Planned ')+countText+points.toLocaleString()+tr(' 点',' points'):''));
   }catch(error){
    ws.runPageId=null;
    ctx.status.set(tr('测量启动失败：','Unable to start: ')+String(error.message||error));
   }
   if(started)openRunResults(page,started.runId);
   else render();
   }finally{ws.runConfirmationPending=false;}
  }
  async function openExecution(page){
   if(measurementRuntime.status().run.running){
    if(ws.runPageId===page.id)handleMeasurementAction();
    else ctx.status.set(tr('另一项测试正在运行。','Another test is running.'));
    return;
   }
   page=state().pages.find(row=>row.id===page.id);
   if(!page)return;
   const issue=pageParameterIssue(page);
   if(issue){
    ctx.status.set(issue.message);
    if(issue.path&&ws.editorOpen&&ws.editorPageId===page.id&&app.parameterInput?.(issue.path))app.jumpToParameter?.(issue.path);
    return;
   }
   if(['dc','time','pulse','retention'].includes(page.kind)){
    const prepared=pulseEditorInfo(page)||measurementRuntime.prepare(page);
    if(!prepared.canExecute){
     await compactAlert({title:tr('执行前检查','Execution preflight'),message:prepared.compiled?.blockedReason||prepared.reason||tr('执行前检查未通过','Execution preflight failed')});
     return;
    }
    if(ws.executionDialogOpen||ws.runConfirmationPending)return;
    ws.executionDialogOpen=true;
    let count=null;
    try{count=await askRunCount(page.name,1,Boolean(prepared.stopCapability));}finally{ws.executionDialogOpen=false;}
    if(count)await handleMeasurementAction(page,prepared,count);
    return;
   }
   if(page.timing){
    await ctx.ui.dialogs.alert({title:'暂无法执行',message:'此测试执行器尚未接入'});
    return;
   }
   if(ws.executionDialogOpen||ws.runConfirmationPending)return;
   ws.executionDialogOpen=true;
   try{
    let value=page.sweep.loops, message=page.name;
    for(;;){
     const result=await ctx.ui.dialogs.show({title:tr('执行次数设置','Execution count'),message,
      defaultAction:'dkts-execute',cancelAction:'cancel',
      input:{type:'number',label:tr('执行次数','Execution count'),value},
      actions:[
       {id:'cancel',label:t('取消'),kind:'secondary'},
       {id:'dkts-execute',label:tr('执行','Run'),kind:'danger',autofocus:true}
      ]});
     if(result?.action!=='dkts-execute')return;
     value=result.value.trim();
     if(!/^[1-9][0-9]*$/.test(value)||Number(value)>10000){
      message=tr('执行次数须为 1–10000 的整数。','Enter a whole number from 1 to 10000.');
      continue;
     }
     const currentPage=state().pages.find(row=>row.id===page.id);
     if(!currentPage)return;
     const parameterIssue=pageParameterIssue(currentPage);
     if(parameterIssue){ctx.status.set(parameterIssue.message);return;}
     const candidate=model.editSweep(model.select(state(),page.id),{loops:value});
     const planned=candidate.pages.find(row=>row.id===page.id);
     if(!['iv','transfer','output'].includes(planned.kind)){
      await ctx.ui.dialogs.alert({title:tr('暂无法执行','Execution unavailable'),
       message:tr('此测试类型的执行器尚未接入。','An executor is not available for this test type.')});
      return;
     }
     const summary=model.summary(planned);
     if(!summary.ready){
      revealSweepIssue(page.id,summary.reason.includes('Psweep')?'P':'X',null,'port',summary.reason);
      return;
     }
     const prepared=measurementRuntime.prepare(planned);
     if(!prepared.canExecute){
      await compactAlert({title:tr('执行前检查','Execution preflight'),
       message:prepared.reason||tr('执行前检查未通过。','Execution preflight failed.')});
      return;
     }
     await handleMeasurementAction(planned,prepared);
     return;
    }
   }catch(error){
    await compactAlert({title:tr('执行前检查','Execution preflight'),message:String(error?.message||error)});
   }finally{ws.executionDialogOpen=false;}
  }
 }
 window.DKDSPluginModules.define('com.dkts.keithley-4200','runPanel',Object.freeze({attach}),{replace:true});
})();

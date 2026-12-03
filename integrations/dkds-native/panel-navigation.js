(()=>{
 'use strict';
 // Project tree, templates, routines and layout switching.
 // Part of the 4200A workbench: see panel-context.js for "late", "app" and "ws".
 function attach({ctx,app,late,ws}){
  const {tr,t,testIconKey,popoverShouldSkip,popoverOpened,popoverClosed,state,active,persist,openRunResults,
   commitTransaction,askRunCount,compactAlert,openExecution,dcLayout,pageParameterIssue,syncRunButton,render,
   patchStore}=late;
  const {model,units,navigationPreferences,templateGroups,userTemplates,testIcons,ICON_SPACER,newTestKinds,
   runButtons,measurementRuntime}=app;
  Object.assign(app,{applyFrameLayout,updateEditorLayout,openTestType,showEditor,showPageGraphs,
   updateTreeSelection,renameDevice,addTreeMenu,useSetupTemplate,renderRoutine});
  // Phones stack the frames: two 170px columns clipped titles and hid the Data menu.
  const narrowPlots=()=>Number(globalThis.innerWidth)>0&&globalThis.innerWidth<=620;
  function applyFrameLayout(){
   ws.frameGroup?.setColumns?.(ws.frameLayout==='1'||narrowPlots()?1:2);
   ws.plotRegion?.setAttribute?.('data-dkts-plot-columns',ws.frameLayout==='1'||narrowPlots()?'1':'2');
   for(let i=0;i<ws.frameCards.length;i++)if(ws.frameCards[i]?.style)
    ws.frameCards[i].style.display=ws.frameLayout==='1'&&i>0||ws.frameLayout==='2'&&i>1?'none':'';
  }
  function updateEditorLayout(){
   // A Page and the plot overview share the same workspace surface.
   if(ws.workRegion&&ws.editorRegion&&ws.plotRegion){
    ws.workRegion.setAttribute?.('data-dkts-editor-open',ws.editorOpen?'true':'false');
    ws.editorRegion.hidden=!ws.editorOpen;
    ws.plotRegion.hidden=ws.editorOpen;
    if(!ws.editorOpen)for(const item of ws.plots)item?.requestRender?.('graph-visible');
   }
  }
  function openTestType(kind){
   ws.projectSurface?.close();
   ws.editorOpen=true;ws.plotScope='page';
   ws.editorSection='sweep';
   persist(model.add(state(),kind));
  }
  function showEditor(id,section){
   ws.projectSurface?.close();ws.editorOpen=true;ws.plotScope='page';ws.editorSection=section;
   persist(model.select(state(),id));
   ws.parameters.scrollTop=0;
  }
  function showRoutine(id){
   ws.projectSurface?.close();ws.editorOpen=false;ws.plotScope='routine';
   persist(model.selectRoutine(state(),id));
  }
  function showPageGraphs(id,keepNavigation=false){
   ws.projectSurface?.close();ws.editorOpen=false;ws.plotScope='page';
   if(!keepNavigation){persist(model.select(state(),id));return;}
   patchStore(model.select(state(),id));
   ctx.project.capture?.();
   render(true);
  }
  function updateTreeSelection(item,selected){
   item?.classList?.toggle('selected',selected);
   item?.setAttribute?.('aria-selected',String(selected));
  }
  const viewGlyph=showingSettings=>showingSettings?'▥':'⚙︎';
  async function renameDevice(device){
   const label=tr('器件名称','Device name');
   const name=await ctx.ui.dialogs.prompt({title:tr('重命名器件','Rename device'),input:{label,value:device.name},
    cancelLabel:t('取消'),confirmLabel:t('保存')});
   if(typeof name==='string'&&name.trim()!==device.name)commitTransaction(()=>model.editDevice(state(),{name:name.trim()},device.id));
  }
  function addTreeMenu(host,items){
   function open(event,anchor){
    const box=anchor?.getBoundingClientRect?.();
    if(!box||!ctx.ui.contextMenus?.open)return;
    ws.treeMenu?.dispose?.();
    ws.treeMenu=ctx.ui.contextMenus.open({anchor,
     x:event?.type==='contextmenu'?event.clientX:box.left,
     y:event?.type==='contextmenu'?event.clientY:box.bottom+3,items:items()});
   }
   host?.addEventListener?.('contextmenu',event=>{
    event.preventDefault();
    open(event,host);
   });
   return open;
  }
  // Template entries read as a left-aligned list, like the navigation tree.
  const alignTemplateEntry=(action,iconKey)=>{
   if(action?.element&&iconKey){
    const glyph=units.layout.create(null,{variant:'identity',tagName:'span',className:'dkts-template-icon'});
    glyph.setAttribute('aria-hidden','true');
    glyph.setAttribute('data-dkts-icon',iconKey);
    action.element.prepend(glyph);
   }
   if(action?.element)units.layout.apply(action.element,{variant:'identity',geometry:{alignSelf:'stretch',justifyContent:'flex-start'}});
   return action;
  };
  const savedTemplates=()=>{
   const rows=userTemplates.get('items');
   return Array.isArray(rows)?rows:[];
  };
  async function saveSetupTemplate(kind,id){
   try{
    const setup=model.templateSnapshot(state(),kind,id);
    const name=await ctx.ui.dialogs.prompt({title:tr('保存为模板','Save as template'),
     input:{label:tr('模板名称','Template name'),value:setup.name},cancelLabel:t('取消'),confirmLabel:t('保存')});
    if(name==null)return;
    const label=String(name).trim(),items=savedTemplates();
    if(!label||label.length>64)throw Error(tr('模板名须为 1–64 个字符。','Use a template name of 1–64 characters.'));
    if(items.some(item=>item.kind===kind&&item.name===label))
     throw Error(tr('已有同名模板。','A template with that name already exists.'));
    if(items.length>=100)throw Error(tr('最多保存 100 个用户模板。','Save up to 100 user templates.'));
    userTemplates.set({items:[...items,{...setup,name:label}]});
    templateGroups[kind]=false;
    ws.templatesCollapsed=false;
    navigationPreferences.set({templatesCollapsed:ws.templatesCollapsed,templateGroups});
    render();
    ws.librarySection.querySelector?.('#dkts-template-group-'+kind)?.scrollIntoView?.({block:'nearest'});
   }catch(error){await ctx.ui.dialogs.alert({title:tr('保存为模板','Save as template'),message:String(error.message||error)});}
  }
  function useSetupTemplate(setup){
   try{
    const next=model.insertSetup(state(),setup);
    ws.projectSurface?.close();
    ws.editorOpen=setup.kind==='test';
    ws.plotScope=ws.editorOpen?'page':'routine';
    ws.editorSection='sweep';
    persist(next);
   }catch(error){void ctx.ui.dialogs.alert({title:tr('应用模板','Use template'),message:String(error.message||error)});}
  }
  async function duplicateTreeItem(kind,item){
   const title=kind==='test'?tr('复制测试','Copy test'):tr('复制流程','Copy routine');
   let value='1',message=item.name;
   for(;;){
    const entry=await ctx.ui.dialogs.prompt({title,message,input:{type:'number',min:1,max:128,step:1,
     label:tr('复制次数','Number of copies'),value},cancelLabel:t('取消'),confirmLabel:tr('复制','Copy')});
    if(entry==null)return;
    value=String(entry).trim();
    if(!/^[1-9][0-9]*$/.test(value)||Number(value)>128){
     message=tr('请输入 1–128 的整数。','Enter an integer from 1 to 128.');continue;
    }
    try{
     const next=model.duplicateSetup(state(),kind,item.id,value);
     ws.editorOpen=kind==='test'&&ws.editorOpen;
     ws.plotScope=kind==='test'?'page':'routine';
     ws.editorSection='sweep';
     persist(next);
    }catch(error){await ctx.ui.dialogs.alert({title,message:String(error.message||error)});}
    return;
   }
  }
  function openRoutineSettings(routine,anchor){
   if(popoverShouldSkip('routine',anchor,ws.routineSettings))return;
   ws.routineSettings?.close();
   const rows=state().pages.filter(page=>page.routineId===routine.id);
   const order=rows.map(page=>page.id),names=new Map(rows.map(page=>[page.id,page.name]));
   const pop=units.popover.create(null,{variant:'picker',className:'dkts-routine-settings',anchor,placement:'bottom-start',
    title:tr('流程设置','Routine settings')+' · '+routine.name,role:'dialog',dismissOnOutside:true,
    onClose:()=>{popoverClosed('routine');if(ws.routineSettings===pop)ws.routineSettings=null;}});
   ws.routineSettings=pop;popoverOpened('routine',anchor);
   const list=dcLayout(pop.body,'dkts-routine-sort-list');
   const renderRows=()=>{
    list.replaceChildren();
    order.forEach((id,index)=>{
     const row=dcLayout(list,'dkts-routine-sort-row');
     units.note.create(row,{variant:'meta',text:(index+1)+'. '+names.get(id)});
     for(const [offset,glyph,label] of [[-1,'↑',tr('上移','Move up')],[1,'↓',tr('下移','Move down')]]){
      const target=index+offset;
      const button=units.action.create(row,{id:'dkts-sort-'+id+'-'+(offset<0?'up':'down'),label:glyph,variant:'quiet',direct:true,
       enabled:target>=0&&target<order.length,onInvoke:()=>{
        [order[index],order[target]]=[order[target],order[index]];
        renderRows();
       }}).element;
      button?.setAttribute('aria-label',label+' '+names.get(id));
     }
    });
   };
   renderRows();
   const controls=dcLayout(pop.body,'dkts-routine-sort-actions');
   units.action.create(controls,{label:tr('循环次数','Loop count')+' · '+routine.loops,variant:'quiet',direct:true,onInvoke:()=>{
    pop.close();void editRoutineLoops(routine);
   }});
   units.action.create(controls,{id:'dkts-apply-routine-order',label:t('应用'),variant:'primary',direct:true,
    enabled:Boolean(rows.length),onInvoke:()=>{
     pop.close();
     commitTransaction(()=>model.reorderTests(state(),routine.id,order));
    }});
  }
  async function editRoutineLoops(routine){
   const label=tr('流程循环次数','Routine loop count');
   let value=routine.loops,message=routine.name;
   for(;;){
    const draft=await ctx.ui.dialogs.prompt({title:label,message,input:{type:'number',label,value},
     cancelLabel:t('取消'),confirmLabel:t('保存')});
    if(draft===null)return;
    value=draft.trim();
    if(/^[1-9][0-9]*$/.test(value)&&Number(value)<=10000){
     commitTransaction(()=>model.setRoutineLoops(state(),routine.id,value));
     return;
    }
    message=tr('循环次数须为 1–10000 的整数。','Enter a whole number from 1 to 10000.');
   }
  }
  async function executeRoutineFromTree(routine){
   const {run,runInfo,activeProjectRun}=measurementRuntime.status();
   if(run.running){if(activeProjectRun&&runInfo?.routineId===routine.id)measurementRuntime.stop();return;}
   if(ws.runConfirmationPending)return;ws.runConfirmationPending=true;
   try{const snapshot=state(),pages=snapshot.pages.filter(p=>p.routineId===routine.id),current=snapshot.routines.find(r=>r.id===routine.id);
    const issue=pages.find(page=>pageParameterIssue(page));if(issue)throw Error(issue.name+'：'+pageParameterIssue(issue).message);
    // R-20261201-007: only the run count is asked; it is the routine loop count.
    ws.runConfirmationPending=false;
    const count=await askRunCount(current.name+' · '+pages.length,Number(current.loops)||1);
    ws.runConfirmationPending=true;
    if(!count)return;
    if(String(count)!==String(current.loops)){patchStore(model.setRoutineLoops(state(),routine.id,String(count)));ctx.project.capture?.();}
    const loops=String(count);
    const prepared=measurementRuntime.prepareRoutine(pages,loops);if(!prepared.canExecute)throw Error(prepared.reason);
    const latest=state();if(JSON.stringify(latest.pages.filter(p=>p.routineId===routine.id))!==JSON.stringify(pages)||pages.some(p=>pageParameterIssue(p)))throw Error('流程参数已变化，请重新检查后执行。');
    ws.runPageId=pages[0].id;
    const started=measurementRuntime.startRoutine(pages,loops,true,current.name);
    openRunResults(pages[0],started.runId,true);
   }catch(e){if(!measurementRuntime.status().run.running)ws.runPageId=null;await compactAlert({title:tr('流程执行检查','Routine preflight'),message:String(e.message||e)});}
   finally{ws.runConfirmationPending=false;}
  }
  function renderRoutine(treeHost,routine,s){
   const routinePages=s.pages.filter(page=>page.routineId===routine.id);
   const routineHost=units.layout.create(treeHost,{variant:'identity',className:'dkts-tree-routine'});
   routineHost?.setAttribute?.('data-dkts-routine',routine.id);
   const routineRow=units.layout.create(routineHost,{variant:'identity',className:'dkts-tree-row'});
   const routineItem=units.list.create(routineRow,{variant:'compact'}).item({leading:ICON_SPACER,title:routine.name,attributes:{'data-dkts-test-icon':'routine',title:routine.name},
    selected:ws.plotScope==='routine'&&routine.id===s.activeRoutineId,
    onInvoke:()=>showRoutine(routine.id)});
   routineItem?.setAttribute?.('data-dkts-routine-item','true');
   addTreeMenu(routineRow,()=>[
    {id:'routine-execute',label:measurementRuntime.status().activeProjectRun&&measurementRuntime.status().runInfo?.routineId===routine.id&&measurementRuntime.status().run.running?tr('停止流程','Stop routine'):tr('执行流程','Run routine'),onInvoke:()=>executeRoutineFromTree(routine)},
    {id:'routine-settings',label:tr('流程设置','Routine settings'),onInvoke:()=>openRoutineSettings(routine,more?.element)},
    {id:'routine-copy',label:tr('复制','Copy'),onInvoke:()=>duplicateTreeItem('routine',routine)},
    {id:'routine-template',label:tr('保存为模板','Save as template'),onInvoke:()=>saveSetupTemplate('routine',routine.id)},
    {id:'show-plots',label:t('绘图区'),onInvoke:()=>showRoutine(routine.id)},
    ...newTestKinds.map(kind=>({id:'add-'+kind.id,label:tr('新增 ','Add ')+t(kind.label),icon:testIcons[kind.id],
     onInvoke:()=>{ws.projectSurface?.close();ws.editorOpen=true;ws.plotScope='page';ws.editorSection='sweep';
      persist(model.add(model.selectRoutine(state(),routine.id),kind.id));}}))
   ]);
   const menuLabel=tr('流程设置','Routine settings')+' · '+routine.name;
   const more=units.action.create(routineRow,{id:'dkts-routine-menu-'+routine.id,label:'⚙',title:menuLabel,
    variant:'quiet',direct:true,className:'dkts-tree-more',onInvoke:()=>openRoutineSettings(routine,more?.element)});
   more?.element?.setAttribute?.('aria-label',menuLabel);
   more?.element?.setAttribute?.('aria-haspopup','dialog');
   const pagesHost=units.layout.create(routineHost,{variant:'identity',className:'dkts-tree-pages'});
   for(const page of routinePages){
    const pageHost=units.layout.create(pagesHost,{variant:'identity',className:'dkts-project-page dkts-tree-row'});
    pageHost?.setAttribute?.('data-dkts-page-select',page.id);
    pageHost?.setAttribute?.('data-dkds-ai-target',page.id);
    const pageItem=units.list.create(pageHost,{variant:'compact'}).item({leading:ICON_SPACER,title:page.name,attributes:{title:page.name,'data-dkts-test-kind':page.kind,'data-dkts-test-icon':testIconKey(page)},
     selected:ws.plotScope==='page'&&page.id===s.activeId,
     onInvoke:()=>ws.projectSurface?.isCollapsed?.()?openRailMenu(page,pageItem):showPageGraphs(page.id,true)});
    pageItem?.setAttribute?.('data-dkts-page-item','true');
    pageItem?.addEventListener?.('dblclick',()=>showEditor(page.id,'sweep'));
    const settingsOpen=ws.editorOpen&&page.id===s.activeId;
    const viewLabel=settingsOpen?tr('数据图','Data plots'):tr('设置','Settings');
    const view=units.action.create(pageHost,{id:'dkts-page-view-'+page.id,label:viewGlyph(settingsOpen),title:viewLabel,
     variant:'quiet',direct:true,className:'dkts-tree-page-view',
     onInvoke:()=>ws.editorOpen&&active().id===page.id?showPageGraphs(page.id):showEditor(page.id,'sweep')});
    view?.element?.setAttribute?.('aria-label',viewLabel+' · '+page.name);
    const stopping=measurementRuntime.status().run.running&&ws.runPageId===page.id&&measurementRuntime.status().activeProjectRun;
    const issue=pageParameterIssue(page);
    const executionLabel=stopping?tr('停止测试','Stop test'):tr('执行测试','Run test');
    const run=units.action.create(pageHost,{id:'dkts-run-'+page.id,label:stopping?'■':'▶',
     title:executionLabel,variant:'quiet',direct:true,className:'dkts-tree-run',
     enabled:stopping||(!measurementRuntime.status().run.running&&!issue),
     onInvoke:()=>openExecution(page)});
    run?.element?.setAttribute?.('data-dkds-ai-target','run:'+page.id);
    runButtons.set(page.id,run?.element);
    syncRunButton(page,issue);
    run?.element?.setAttribute?.('aria-label',executionLabel+' · '+page.name);
    if(stopping)run?.element?.setAttribute?.('data-dkts-running','true');
    addTreeMenu(pageHost,()=>[
     {id:'test-copy',label:tr('复制','Copy'),onInvoke:()=>duplicateTreeItem('test',page)},
     {id:'test-template',label:tr('保存为模板','Save as template'),onInvoke:()=>saveSetupTemplate('test',page.id)},
     {id:'edit',label:tr('编辑页面','Edit page'),onInvoke:()=>showEditor(page.id,'sweep')},
     {id:'rename',label:page.kind==='dc'?tr('重命名测试','Rename test'):tr('页面名称与信息','Name and page info'),
      onInvoke:async()=>{
       if(page.kind!=='dc'){showEditor(page.id,'info');return;}
       const label=tr('测试名称','Test name');
       const name=await ctx.ui.dialogs.prompt({title:tr('重命名测试','Rename test'),
        input:{label,value:page.name},cancelLabel:t('取消'),confirmLabel:t('保存')});
       if(name?.trim()&&name.trim()!==page.name)
        commitTransaction(()=>model.editPage(model.select(state(),page.id),{name:name.trim()}));
      }},
     {id:'remove',label:tr('删除页面','Delete page'),enabled:state().pages.length>1,
      onInvoke:async()=>{
       const confirmed=await ctx.ui.dialogs.confirm({title:tr('删除页面','Delete page'),
        message:page.name,confirmLabel:tr('删除','Delete'),destructive:true});
       if(confirmed)persist(model.remove(state(),page.id));
      }}
    ]);
   }
  }
  // R-20261201-013: with the navigation collapsed to its icon rail, tapping a
  // test icon offers its plots, parameters and run without reopening the panel.
  let railMenu=null;
  function openRailMenu(page,anchor){
   const rect=(anchor?.closest?.('.dkts-tree-row')||anchor)?.getBoundingClientRect?.();
   if(railMenu?.element?.dataset?.dktsRailPage===page.id){railMenu.close();return;}
   railMenu?.close?.();
   showPageGraphs(page.id,true);
   const running=measurementRuntime.status().run.running;
   const stopping=running&&ws.runPageId===page.id&&measurementRuntime.status().activeProjectRun;
   const issue=pageParameterIssue(page);
   // Mounted at document level: plot frames form their own stacking layers.
   const pop=units.popover.create(null,{variant:'picker',header:false,ariaLabel:page.name,
    role:'group',className:'dkts-rail-menu',anchor,
    point:rect?{clientX:rect.left,clientY:rect.top}:undefined,dismissOnOutside:true,
    onClose:()=>{if(railMenu===pop){railMenu=null;anchor?.setAttribute?.('aria-expanded','false');}}});
   railMenu=pop;
   if(pop.element?.dataset)pop.element.dataset.dktsRailPage=page.id;
   if(rect){pop.element?.style?.setProperty('--dkts-rail-width',rect.width+'px');
    pop.element?.style?.setProperty('--dkts-rail-height',rect.height+'px');
    pop.element?.style?.setProperty('--dkts-rail-left',rect.left+'px');pop.element?.style?.setProperty('--dkts-rail-top',rect.top+'px');}
   anchor?.setAttribute?.('aria-expanded','true');
   const list=units.layout.create(pop.body,{variant:'identity',className:'dkts-rail-menu-actions'});
   const action=(id,icon,label,invoke,enabled=true,title=label)=>{
    const button=units.action.create(list,{id:id+'-'+page.id,label:icon,title,variant:'quiet',direct:true,
     enabled,onInvoke:()=>{pop.close();invoke();}}).element;
    button?.setAttribute?.('aria-label',label);
   };
   action('rail-collapse','',tr('收起','Collapse'),()=>{});
   const lead=list?.firstElementChild;
   lead?.classList?.add('dkts-rail-anchor');
   const origin=anchor?.querySelector?.('.dkds-list-item-leading');
   if(origin&&typeof getComputedStyle==='function')
    lead?.style?.setProperty('--dkts-icon',getComputedStyle(origin).getPropertyValue('--dkts-icon'));
   action('rail-settings','⚙',tr('参数设置','Parameters'),()=>showEditor(page.id,'sweep'));
   const runLabel=stopping?tr('停止测试','Stop test'):tr('执行测试','Run test');
   action('rail-run',stopping?'■':'▶',runLabel,()=>openExecution(page),
    Boolean(stopping||(!running&&!issue)),issue||runLabel);
  }
  Object.assign(app,{viewGlyph,alignTemplateEntry,savedTemplates});
 }
 window.DKDSPluginModules.define('com.dkts.keithley-4200','navigationPanel',Object.freeze({attach}),{replace:true});
})();

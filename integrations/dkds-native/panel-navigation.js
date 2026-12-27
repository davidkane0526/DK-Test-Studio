(()=>{
 'use strict';
 // Project tree, templates, routines and layout switching.
 // Part of the 4200A workbench: see panel-context.js for "late", "app" and "ws".
 function attach({ctx,app,late,ws}){
  const {tr,t,testIconKey,popoverShouldSkip,popoverOpened,popoverClosed,state,active,persist,openRunResults,
   commitTransaction,askRunCount,compactAlert,openExecution,dcLayout,pageParameterIssue,syncRunButton,render,
   patchStore,saveProject,owner,isCurrent}=late;
  const {popoverWithBody,model,units,navigationPreferences,templateGroups,userTemplates,testIcons,ICON_SPACER,newTestKinds,
   runButtons,measurementRuntime,ACTIVITY,compactPageLabel}=app;
  Object.assign(app,{presenceStep,presenceArrived,applyFrameLayout,updateEditorLayout,openTestType,showEditor,showPageGraphs,
   updateTreeSelection,renameDevice,addTreeMenu,bindTouchTreeMenus,useSetupTemplate,renderRoutine});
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
    ctx.ui.parts.setShown(ws.editorRegion,ws.editorOpen);
    ctx.ui.parts.setShown(ws.plotRegion,!ws.editorOpen);
    if(!ws.editorOpen)for(const item of ws.plots)item?.requestRender?.('graph-visible');
   }
  }
  function openTestType(kind){
   ws.projectSurface?.close();
   ws.editorOpen=true;ws.plotScope='page';
   ws.editorSection='sweep';
   persist(model.add(state(),kind));
  }
  // R-20261208-018: an AI parameter edit shown step by step (DKDS draws the touch point and trail).
  // Display only: the edit is saved once, after the last step, and the editor then shows the saved values.
  const presenceWait=ms=>new Promise(resolve=>{const timeout=ctx.ui?.dom?.timeout;if(typeof timeout==='function')timeout(resolve,ms);else resolve();});
  const presenceTab=(page,path)=>{
   if(/^(?:timing\.)?corun\.graceMs$/.test(path))return 'strategy';
   if(/^(?:timing\.)?corun\.(?:firstMs|intervalMs|pairs|plc)$/.test(path))return 'target';
   return page?.kind!=='dc'||!path?'sweep':/^dc\.strategy\./.test(path)?'strategy':/^dc\.target\./.test(path)?'target':'sweep';
  };
  function presenceKeys(path){
   const parts=String(path).split('.');
   const short=String(path).replace(/^dc\.(terminals|strategy)\./,'').replace(/^(dc|timing)\./,'');
   return [...new Set([short,...parts.map((_,index)=>parts.slice(index).join('.'))])];
  }
  function presenceControl(path){
   const host=ws.editor;
   if(!host?.querySelectorAll)return null;
   if(path==='type')return host.querySelector('[data-dkts-dc-field="preset"]');
   const all=[...host.querySelectorAll('[data-dkts-parameter-path]')],name=node=>node.getAttribute('data-dkts-parameter-path');
   for(const key of presenceKeys(path)){const hit=all.find(node=>name(node)===key);if(hit)return hit;}
   // A whole list (e.g. every segment) points at its first control.
   for(const key of presenceKeys(path)){const hit=all.find(node=>name(node).startsWith(key+'.'));if(hit)return hit;}
   return null;
  }
  function presenceClear(){
   for(const node of ws.workspace?.querySelectorAll?.('[data-dkds-ai-target^="edit:"]')||[])node.removeAttribute('data-dkds-ai-target');
  }
  async function presenceStep(pageId,path,index){
   presenceClear();
   if(path===null)return; // the page row carries its own target
   const page=state().pages.find(row=>row.id===pageId);
   if(!page)return;
   const tab=presenceTab(page,path);
   if(!ws.editorOpen||active()?.id!==pageId)showEditor(pageId,tab);
   else if(path!=='type'&&ws.editorSection!==tab){ws.editorSection=tab;render();}
   let control=presenceControl(path);
   if(!control&&page.kind==='dc')
    for(const other of ['sweep','target','strategy']){
     if(other===ws.editorSection)continue;
     ws.editorSection=other;render();
     if((control=presenceControl(path)))break;
    }
   if(!control)return;
   control.scrollIntoView?.({block:'nearest',inline:'nearest'});
   control.setAttribute('data-dkds-ai-target','edit:'+index);
   await presenceWait(60);
  }
  async function presenceArrived(pageId,path,value,index,firstPath){
   if(path===null){
    // Pressing the page row opens it on the tab of the first change.
    const page=state().pages.find(row=>row.id===pageId);
    if(page&&(!ws.editorOpen||active()?.id!==pageId))showEditor(pageId,presenceTab(page,firstPath));
    await presenceWait(120);
    return;
   }
   const control=ws.workspace?.querySelector?.('[data-dkds-ai-target="edit:'+index+'"]');
   if(!control||value===null||typeof value==='object')return;
   const text=String(value);
   if(control.tagName==='SELECT'){
    if([...control.options].some(option=>option.value===text))control.value=text;
    await presenceWait(260);
    return;
   }
   if(!('value' in control))return;
   control.value='';
   const step=Math.max(1,Math.ceil(text.length/12));
   for(let end=step;end<text.length+step;end+=step){control.value=text.slice(0,end);await presenceWait(55);}
   await presenceWait(200);
  }
  function showEditor(id,section){
   ws.projectSurface?.close();ws.editorOpen=true;ws.plotScope='page';ws.editorSection=section==='info'?'strategy':section==='stress'?'sweep':section;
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
  // Keep Core action identities, localized accessible names and paint; draw the existing marks in centered boxes.
  function paintTreeGlyph(button,icon){
   if(!button)return;
   button.textContent='';
   button.setAttribute?.('data-dkts-tree-glyph',icon);
  }
  async function renameDevice(device){
   const label=tr('器件名称','Device name');
   const name=await ctx.ui.dialogs.prompt({title:tr('重命名器件','Rename device'),input:{label,value:device.name},
    cancelLabel:t('取消'),confirmLabel:t('保存')});
   if(typeof name==='string'&&name.trim()!==device.name)commitTransaction(()=>model.editDevice(state(),{name:name.trim()},device.id));
  }
  async function renameTreeItem(kind,item){
   const routine=kind==='routine',title=routine?tr('重命名流程','Rename routine'):tr('重命名测试','Rename test');
   const label=routine?tr('流程名称','Routine name'):tr('测试名称','Test name');
   const origin=owner(),original=item.name;
   let value=original,message='';
   for(;;){
    const draft=await ctx.ui.dialogs.prompt({title,message,input:{label,value},cancelLabel:t('取消'),confirmLabel:t('保存')});
    if(typeof draft!=='string'||!isCurrent(origin))return;
    const current=state(),target=(routine?current.routines:current.pages).find(r=>r.id===item.id);
    if(!target||target.name!==original){ctx.status.set(t('重命名对象已变更，请重新打开菜单。'));return;}
    if(draft.trim()===original)return;
    let next;
    try{next=model.renameTreeItem(current,kind,item.id,draft);}
    catch(error){message=t(error.message);value=draft;continue;}
    // One history item, even when two adjacent edits are both renames.
    saveProject(next,{});render();
    return;
   }
  }
  const treeMenus=new WeakMap();
  // A touch drag and a context gesture share the row. A hold followed by
  // movement remains sortable; a stationary hold released opens its menu.
  // These listeners live only on this tree, never on the window.
  function bindTouchTreeMenus(root){
   let held=null,suppress=null;
   const far=(e,h)=>Math.hypot(e.clientX-h.x,e.clientY-h.y)>=7;
   root?.addEventListener?.('pointerdown',e=>{
    held=null;suppress=null;
    if(e.pointerType!=='touch'||e.isPrimary===false)return;
    const row=e.target.closest?.('[data-dkts-order-key]');
    if(!row||!treeMenus.has(row))return;
    const control=e.target.closest?.('button,input,select,textarea,a,[role="button"]');
    if(control&&control!==row.querySelector('[data-dkts-order-label]'))return;
    held={row,id:e.pointerId,x:e.clientX,y:e.clientY,at:e.timeStamp};
   },true);
   root?.addEventListener?.('pointermove',e=>{if(held&&e.pointerId===held.id&&far(e,held))held=null;},true);
   root?.addEventListener?.('pointercancel',()=>{held=null;},true);
   root?.addEventListener?.('contextmenu',()=>{held=null;},true);
   root?.addEventListener?.('pointerup',e=>{
    const h=held;held=null;
    if(!h||e.pointerId!==h.id||e.timeStamp-h.at<500||far(e,h)||!h.row.isConnected)return;
    e.preventDefault();suppress=h.row;
    treeMenus.get(h.row)?.({type:'contextmenu',clientX:h.x,clientY:h.y},h.row);
   },true);
   root?.addEventListener?.('click',e=>{
    if(suppress&&e.detail&&suppress.contains(e.target)){e.preventDefault();e.stopImmediatePropagation();}
    suppress=null;
   },true);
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
   if(host)treeMenus.set(host,open);
   host?.addEventListener?.('keydown',event=>{
    if(event.key!=='ContextMenu'&&!(event.shiftKey&&event.key==='F10'))return;
    event.preventDefault();event.stopPropagation();open(null,host);
    ws.treeMenu?.element?.querySelector?.('[role="menuitem"]:not(:disabled)')?.focus?.({preventScroll:true});
   });
   host?.addEventListener?.('contextmenu',event=>{
    event.preventDefault();
    open(event,host);
   });
   return open;
  }
  // Template entries read as a left-aligned list, like the navigation tree.
  const alignTemplateEntry=(action,iconKey)=>{
   if(action?.element&&iconKey){
    const glyph=units.layout.create(null,{variant:'identity',tagName:'span',className:'dkts-template-icon',geometry:{display:'inline-block'}});
    glyph.setAttribute('aria-hidden','true');
    glyph.setAttribute('data-dkts-icon',iconKey);
    action.element.prepend(glyph);
   }
   if(action?.element){
    units.layout.apply(action.element,{variant:'identity',geometry:{alignSelf:'stretch'}});
    units.action.listEntry(action,'single-line');
   }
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
    const entry=await ctx.ui.dialogs.prompt({title,message,size:'comfortable',input:{type:'number',min:1,max:128,step:1,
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
   let binding;
   const pop=popoverWithBody(null,{variant:'picker',className:'dkts-routine-settings',anchor,placement:'bottom-start',
    title:tr('流程设置','Routine settings')+' · '+routine.name,role:'dialog',dismissOnOutside:true,
    onClose:()=>{binding?.dispose();popoverClosed('routine');if(ws.routineSettings===pop)ws.routineSettings=null;}},{padding:'10px',display:'grid',gap:'8px'});
   ws.routineSettings=pop;popoverOpened('routine',anchor);
   binding=app.mountRoutineOrder(pop,routine,rows,()=>void editRoutineLoops(routine));
  }
  async function editRoutineLoops(routine){
   // The settings popover closes before this draft is confirmed or cancelled.
   if(ws.routineLoopPrompt)return;
   ws.routineLoopPrompt=true;
   try{await promptRoutineLoops(routine);}finally{ws.routineLoopPrompt=false;}
  }
  async function promptRoutineLoops(routine){
   const label=tr('流程循环次数','Routine loop count');
   let value=routine.loops,message=routine.name;
   for(;;){
    const draft=await ctx.ui.dialogs.prompt({title:label,message,size:'comfortable',input:{type:'number',label,value},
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
    const deferredStop=pages.some(page=>page.kind==='time'&&page.timing?.mode===model.SMU_TIMED_MODE);
    const count=await askRunCount(current.name+' · '+pages.length,Number(current.loops)||1,deferredStop);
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
  const {tree}=app;
  function renderRoutine(treeHost,routine,s){
   const routinePages=s.pages.filter(page=>page.routineId===routine.id);
   const routineHost=tree.group(treeHost);
   routineHost?.setAttribute?.('data-dkts-routine',routine.id);
   const routineRow=tree.row(routineHost);
   routineRow?.setAttribute?.('data-dkds-ai-target','routine:'+routine.id);
   const routineItem=units.list.create(routineRow,{variant:'compact'}).item({leading:ICON_SPACER,title:routine.name,attributes:{'data-dkts-test-icon':'routine',title:routine.name},
    selected:ws.plotScope==='routine'&&routine.id===s.activeRoutineId,
    onInvoke:()=>showRoutine(routine.id)});
   routineItem?.setAttribute?.('data-dkts-routine-item','true');
   tree.icon(routineItem);
   app.registerOrderRow(routineRow,routine,'routine',routine.deviceId,routineHost,routineItem,s.routines.filter(r=>r.deviceId===routine.deviceId).length>1);
   // R-20261211-020: run and view first, adding a test opens a second menu by category, settings and copies
   // next, delete last.
   const addTest=kind=>{ws.projectSurface?.close();ws.editorOpen=true;ws.plotScope='page';ws.editorSection='sweep';
    persist(model.add(model.selectRoutine(state(),routine.id),kind));};
   const addMenuItems=()=>{
    const items=[];
    for(const category of model.testCategories(newTestKinds)){
     const kinds=[category.parentKind,...category.kinds].filter(Boolean);
     if(!kinds.length)continue;
     if(items.length)items.push({type:'separator'});
     kinds.forEach((kind,index)=>items.push({id:'add-'+kind.id,label:t(kind.label),icon:testIcons[kind.id],onInvoke:()=>addTest(kind.id)}));
    }
    return items;
   };
   const removeRoutineItem=async()=>{
    const confirmed=await ctx.ui.dialogs.confirm({title:tr('删除流程','Delete routine'),
     message:routine.name+' · '+tr('连同其中 ','with its ')+routinePages.length+tr(' 个测试',' tests'),confirmLabel:tr('删除','Delete'),destructive:true});
    if(confirmed)persist(model.removeRoutine(state(),routine.id));
   };
   addTreeMenu(routineRow,()=>[
    {id:'routine-execute',label:measurementRuntime.status().activeProjectRun&&measurementRuntime.status().runInfo?.routineId===routine.id&&measurementRuntime.status().run.running?tr('停止流程','Stop routine'):tr('执行流程','Run routine'),onInvoke:()=>executeRoutineFromTree(routine)},
    {id:'show-plots',label:t('绘图区'),onInvoke:()=>showRoutine(routine.id)},
    {id:'routine-add-test',label:tr('新增测试','Add test')+' \u25b8',closeOnInvoke:false,onInvoke:({button})=>{
     const box=button?.getBoundingClientRect?.();if(!box)return;
     ws.treeSubMenu?.close?.();
     ws.treeSubMenu=ctx.ui.contextMenus.open({anchor:button,x:box.right+2,y:box.top,items:addMenuItems()});
    }},
    {type:'separator'},
    {id:'routine-settings',label:tr('流程设置','Routine settings'),onInvoke:()=>openRoutineSettings(routine,more?.element)},
    {id:'routine-rename',label:tr('重命名流程','Rename routine'),onInvoke:()=>renameTreeItem('routine',routine)},
    {id:'routine-copy',label:tr('复制','Copy'),onInvoke:()=>duplicateTreeItem('routine',routine)},
    {id:'routine-template',label:tr('保存为模板','Save as template'),onInvoke:()=>saveSetupTemplate('routine',routine.id)},
    {type:'separator'},
    {id:'routine-remove',label:tr('删除流程','Delete routine'),enabled:state().routines.length>1&&state().pages.length>routinePages.length,onInvoke:removeRoutineItem}
   ]);
   const menuLabel=tr('流程设置','Routine settings')+' · '+routine.name;
   const more=tree.action(routineRow,'more',{id:'dkts-routine-menu-'+routine.id,label:'⚙',title:menuLabel,
    onInvoke:()=>openRoutineSettings(routine,more?.element)});
   paintTreeGlyph(more?.element,'settings');
   more?.element?.setAttribute?.('aria-label',menuLabel);
   more?.element?.setAttribute?.('aria-haspopup','dialog');
   const pagesHost=tree.leaves(routineHost);
   for(const page of routinePages){
    const pageHost=tree.row(pagesHost,{leaf:true});
    pageHost?.setAttribute?.('data-dkts-page-select',page.id);
    pageHost?.setAttribute?.('data-dkds-ai-target',page.id);
    const pageItem=units.list.create(pageHost,{variant:'compact'}).item({leading:ICON_SPACER,title:compactPageLabel(page),attributes:{title:page.name,'aria-label':page.name,'data-dkts-test-kind':page.kind,'data-dkts-test-icon':testIconKey(page)},
     selected:ws.plotScope==='page'&&page.id===s.activeId,
     onInvoke:()=>ws.projectSurface?.isCollapsed?.()?openRailMenu(page,pageItem):showPageGraphs(page.id,true)});
    pageItem?.setAttribute?.('data-dkts-page-item','true');
    tree.icon(pageItem);
    app.registerOrderRow(pageHost,page,'page',routine.id,pageHost,pageItem,routinePages.length>1);
    pageItem?.addEventListener?.('dblclick',()=>showEditor(page.id,'sweep'));
    const settingsOpen=ws.editorOpen&&page.id===s.activeId;
    const viewLabel=settingsOpen?tr('数据图','Data plots'):tr('设置','Settings');
    const view=tree.action(pageHost,'view',{id:'dkts-page-view-'+page.id,activity:ACTIVITY,label:viewGlyph(settingsOpen),title:viewLabel,
     windowAutomation:{effect:'presentation',items:[{id:'settings',label:tr('设置','Settings')},{id:'plots',label:tr('数据图','Data plots')}]},
     onInvoke:({itemId}={})=>{
      const same=active()?.id===page.id,editing=same&&ws.editorOpen;
      const destination=itemId||(editing?'plots':'settings');
      if(destination==='settings'&&!editing)showEditor(page.id,'sweep');
      else if(destination==='plots'&&(ws.editorOpen||!same||ws.plotScope!=='page'))showPageGraphs(page.id);
      return {pageId:active()?.id||'',view:ws.editorOpen?'settings':'plots'};
     }});
    paintTreeGlyph(view?.element,settingsOpen?'plots':'settings');
    view?.element?.setAttribute?.('aria-label',viewLabel+' · '+page.name);
    const stopping=measurementRuntime.status().run.running&&ws.runPageId===page.id&&measurementRuntime.status().activeProjectRun;
    const issue=pageParameterIssue(page);
    const executionLabel=stopping?tr('停止测试','Stop test'):tr('执行测试','Run test');
    const run=tree.action(pageHost,'run',{id:'dkts-run-'+page.id,label:stopping?'■':'▶',
     title:executionLabel,
     enabled:stopping||(!measurementRuntime.status().run.running&&!issue),
     onInvoke:()=>openExecution(page)});
    paintTreeGlyph(run?.element,stopping?'stop':'run');
    run?.element?.setAttribute?.('data-dkds-ai-target','run:'+page.id);
    runButtons.set(page.id,run?.element);
    syncRunButton(page,issue);
    run?.element?.setAttribute?.('aria-label',executionLabel+' · '+page.name);
    if(stopping)run?.element?.setAttribute?.('data-dkds-running','true');
    addTreeMenu(pageHost,()=>[
     {id:'test-copy',label:tr('复制','Copy'),onInvoke:()=>duplicateTreeItem('test',page)},
     {id:'test-template',label:tr('保存为模板','Save as template'),onInvoke:()=>saveSetupTemplate('test',page.id)},
     {id:'edit',label:tr('编辑页面','Edit page'),onInvoke:()=>showEditor(page.id,'sweep')},
     {id:'rename',label:tr('重命名测试','Rename test'),onInvoke:()=>renameTreeItem('test',page)},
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
  const railDrawer=ctx.ui.parts.createRailDrawer({units});
  let railMenu=null;
  function openRailMenu(page,anchor){
   if(railMenu?.element?.dataset?.dktsRailPage===page.id){railMenu.close();return;}
   railMenu?.close?.();
   showPageGraphs(page.id,true);
   const running=measurementRuntime.status().run.running;
   const stopping=running&&ws.runPageId===page.id&&measurementRuntime.status().activeProjectRun;
   const issue=pageParameterIssue(page);
   // Mounted at document level: plot frames form their own stacking layers.
   const drawer=railDrawer.open(anchor,{label:page.name,iconFrom:anchor?.querySelector?.(ctx.ui.parts.part('list-item-leading')),
    collapse:{id:'rail-collapse-'+page.id,label:tr('收起','Collapse')},
    onClose:pop=>{if(railMenu?.pop===pop){railMenu=null;anchor?.setAttribute?.('aria-expanded','false');}}});
   railMenu=drawer;
   if(drawer.element?.dataset)drawer.element.dataset.dktsRailPage=page.id;
   anchor?.setAttribute?.('aria-expanded','true');
   const action=(id,icon,label,invoke,enabled,title)=>drawer.action(id+'-'+page.id,icon,label,invoke,enabled,title);
   action('rail-settings','⚙',tr('参数设置','Parameters'),()=>showEditor(page.id,'sweep'));
   const runLabel=stopping?tr('停止测试','Stop test'):tr('执行测试','Run test');
   action('rail-run',stopping?'■':'▶',runLabel,()=>openExecution(page),
    Boolean(stopping||(!running&&!issue)),issue||runLabel);
  }
  Object.assign(app,{paintTreeGlyph,alignTemplateEntry,savedTemplates});
 }
 window.DKDSPluginModules.define('com.dkts.keithley-4200','navigationPanel',Object.freeze({attach}),{replace:true});
})();

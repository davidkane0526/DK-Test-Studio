(()=>{
 'use strict';
 // Redraw of the project tree and the open page.
 // Part of the 4200A workbench: see panel-context.js for "late", "app" and "ws".
 function attach({ctx,app,late,ws}){
  const {tr,t,testIconKey,isTargetPlot,state,persist,syncGraphSettings,refreshRawTables,dcLayout,syncRunButton,
   targetPlotKey,createFramePlot,renderHistory,applyFrameLayout,updateEditorLayout,openTestType,
   updateTreeSelection,viewGlyph,renameDevice,addTreeMenu,alignTemplateEntry,savedTemplates,useSetupTemplate,
   renderRoutine,renderSharedPorts,renderEditor,syncInstrumentButtons,patchStore}=late;
  const {model,units,navigationPreferences,templateGroups,testIcons,ICON_SPACER,newTestKinds,planOnlyKinds,
   targetPlotKeys,runButtons}=app;
  Object.assign(app,{render});
  function renderSpecNavigation(s,p){
   ws.specNavigation.replaceChildren();
   const specs=s.specs.filter(spec=>spec.deviceId===s.activeDeviceId);
   if(!specs.length)return;
   units.header.create(ws.specNavigation,{kind:'section',variant:'section',title:t('关联规格'),meta:String(specs.length)});
   const list=units.list.create(ws.specNavigation,{variant:'compact'});
   for(const spec of specs)list.item({leading:'◇',title:spec.name,selected:p.kind==='dc'?p.dc.specIds.includes(spec.id):spec.id===p.associateSpecId,
    onInvoke:()=>{ws.projectSurface?.close();ws.editorOpen=true;ws.plotScope='page';ws.editorSection='sweep';persist(model.associateSpec(state(),spec.id));}});
  }
  function render(keepNavigation=false){
   if(!ws.nav||!ws.parameters)return;
   updateEditorLayout();
   ws.editorRegion?.setAttribute?.('lang',ws.language);
   ws.nav?.setAttribute?.('lang',ws.language);
   const s=state(),p=s.pages.find(page=>page.id===s.activeId);
   const previousKinds=ws.frameKinds;
   syncGraphSettings(s);applyFrameLayout();
   for(const [index,kind] of ws.frameKinds.entries())
    if(previousKinds[index]!==kind||isTargetPlot(kind)&&targetPlotKeys[index]!==targetPlotKey(p,kind))createFramePlot(index);
   syncInstrumentButtons();
   ws.updateGraphLanguage();
   refreshRawTables();
   renderHistory(s);
   for(const plot of ws.plots)plot?.requestRender?.('view-scope');
   if(keepNavigation){
    for(const row of ws.nav.querySelectorAll?.('[data-dkts-page-select]')||[]){
     const item=row.querySelector?.('[data-dkts-page-item]');
     updateTreeSelection(item,ws.plotScope==='page'&&row.getAttribute('data-dkts-page-select')===s.activeId);
     const button=row.querySelector?.('.dkts-tree-page-view');
     const label=tr('设置','Settings');
     if(button){
      button.textContent=viewGlyph(false);
      button.title=label;
      button.setAttribute('aria-label',label+' · '+s.pages.find(page=>page.id===row.getAttribute('data-dkts-page-select'))?.name);
     }
    }
    for(const page of s.pages)syncRunButton(page);
    for(const item of ws.nav.querySelectorAll?.('[data-dkts-routine-item]')||[])updateTreeSelection(item,false);
    renderSpecNavigation(s,p);
    renderEditor(p,s);
    return;
   }
   ws.treeMenu?.dispose?.();ws.treeMenu=null;
   runButtons.clear();
   ws.navigation.replaceChildren();
   ws.librarySection.replaceChildren();
   // Real DKDS Core Units own the Device/Routine/Page/Spec project tree.
   ws.projectControls.replaceChildren();
   const projectActions=units.layout.create(ws.projectControls,{variant:'identity',className:'dkts-project-actions'});
   const drawer=units.action.create(projectActions,{id:'dkts-project-toggle',
    label:t('导航'),title:t('打开或收起工程导航'),variant:'quiet',onInvoke:()=>ws.projectSurface?.toggle()});
   drawer?.element?.setAttribute?.('data-dkts-nav-toggle','true');
   for(const [id,label,onInvoke] of [
    ['add-device',t('+ Device'),()=>{ws.projectSurface?.close();ws.editorOpen=false;ws.plotScope='project';persist(model.addDevice(state()));}],
    ['add-routine',t('+ Routine'),()=>{ws.projectSurface?.close();ws.editorOpen=false;ws.plotScope='routine';persist(model.addRoutine(state()));}],
    ['add-spec',t('+ Spec'),()=>{ws.projectSurface?.close();ws.editorOpen=true;ws.plotScope='page';ws.editorSection='sweep';persist(model.addSpec(state()));}]
   ])units.action.create(projectActions,{id,label,variant:'quiet',direct:true,onInvoke});
   units.action.create(projectActions,{id:'add-test-page',label:t('+ Page'),menu:true,variant:'quiet',
    items:()=>newTestKinds.map(kind=>({id:'add-test-'+kind.id,label:t(kind.label),icon:testIcons[kind.id],onInvoke:()=>openTestType(kind.id)}))});
   renderSharedPorts(s);
   const projectHeader=units.header.create(ws.navigation,{kind:'panel',variant:'content',
    title:t('Project Explorer'),meta:'',actionHost:true});
   projectHeader.element?.setAttribute?.('data-dkts-workspace-heading','true');
   const closeNav=units.action.create(projectHeader.actions,{id:'close-project-drawer',label:'‹',
    title:t('收起工程导航'),variant:'quiet',direct:true,onInvoke:()=>ws.projectSurface?.toggle()});
   closeNav?.element?.setAttribute?.('data-dkts-nav-toggle','true');
   const treeHost=units.layout.create(ws.navigation,{variant:'stack-compact',className:'dkts-project-tree'});
   for(const item of s.devices){
    const branch=units.layout.create(treeHost,{variant:'stack-compact',className:'dkts-device-branch'});
    branch?.setAttribute?.('data-dkts-device',item.id);
    const deviceRow=units.layout.create(branch,{variant:'identity',className:'dkts-tree-row dkts-tree-device'});
    const deviceButton=units.list.create(deviceRow,{variant:'compact'}).item({leading:ICON_SPACER,title:item.name,
     attributes:{'data-dkts-test-icon':'device','data-dkts-device-item':item.id,title:item.name+' · '+tr('双击重命名器件','Double-click to rename device')},
     onInvoke:()=>{ws.projectSurface?.close();ws.editorOpen=false;ws.plotScope='project';
      patchStore(model.selectDevice(state(),item.id));ctx.project.capture?.();render(true);}});
    deviceButton?.addEventListener?.('dblclick',()=>renameDevice(item));
    addTreeMenu(deviceRow,()=>[{id:'rename-device',label:tr('重命名器件','Rename device'),onInvoke:()=>renameDevice(item)}]);
    const routines=units.layout.create(branch,{variant:'stack-compact',className:'dkts-device-routines'});
    for(const routine of s.routines.filter(r=>r.deviceId===item.id))
     renderRoutine(routines,routine,s);
   }
   ws.specNavigation=units.layout.create(ws.navigation,{variant:'identity'});
   renderSpecNavigation(s,p);
   const libraryHeader=units.header.create(ws.librarySection,{kind:'panel',variant:'content',
    title:t('TEST LIBRARY'),className:'dkts-library-heading',actionHost:true});
   const collapseTemplates=units.action.create(libraryHeader.actions,{
    id:'dkts-toggle-templates',label:'−',variant:'quiet',direct:true,onInvoke:()=>{
     ws.templatesCollapsed=!ws.templatesCollapsed;
     navigationPreferences.set({templatesCollapsed:ws.templatesCollapsed});
     syncTemplatePanel();
    }
   }).element;
   const syncTemplatePanel=()=>{
    ws.librarySection.setAttribute('data-dkts-library-collapsed',String(ws.templatesCollapsed));
    ws.templateSplit.handle.hidden=ws.templatesCollapsed;
    const label=ws.templatesCollapsed?tr('展开测试模板','Expand test templates'):tr('收起测试模板','Collapse test templates');
    collapseTemplates.textContent=ws.templatesCollapsed?'+':'−';
    collapseTemplates.title=label;
    collapseTemplates.setAttribute('aria-label',label);
    collapseTemplates.setAttribute('aria-expanded',String(!ws.templatesCollapsed));
    collapseTemplates.setAttribute('aria-controls','dkts-test-templates');
   };
   syncTemplatePanel();
   libraryHeader.element?.setAttribute?.('data-dkts-workspace-heading','true');
   const library=dcLayout(ws.librarySection,'dkts-template-groups');
   library.id='dkts-test-templates';
   const templates=savedTemplates();
   for(const [key,zh,en] of [['builtIn','内置模板','Built-in templates'],['test','用户测试模板','User test templates'],['routine','用户流程模板','User routine templates']]){
    const group=dcLayout(library,'dkts-template-group');
    const list=dcLayout(group,'dkts-test-library');
    list.id='dkts-template-group-'+key;
    let collapsed=templateGroups[key]??key!=='builtIn';
    const label=tr(zh,en);
    const button=units.action.create(group,{id:'dkts-template-toggle-'+key,label,variant:'quiet',direct:true,
     className:'dkts-template-toggle',onInvoke:()=>{
      collapsed=!collapsed;templateGroups[key]=collapsed;
      navigationPreferences.set({templateGroups});
      syncGroup();
     }}).element;
    if(button&&group.insertBefore)group.insertBefore(button,list);
    // Core action units default to align-self:end and centred text, which pushed
    // the group toggle to the right; keep it flush with the navigation tree.
    if(button)units.layout.apply(button,{variant:'identity',geometry:{alignSelf:'stretch',justifyContent:'space-between'}});
    function syncGroup(){
     list.hidden=collapsed;
     button?.setAttribute('aria-expanded',String(!collapsed));
     button?.setAttribute('aria-controls',list.id);
    }
    syncGroup();
    if(key==='builtIn'){
     for(const kind of newTestKinds)alignTemplateEntry(units.action.create(list,{id:'library-'+kind.id,label:t(kind.label),
      title:planOnlyKinds.has(kind.id)?tr('仅方案编辑','Plan editor only'):undefined,variant:'quiet',direct:true,onInvoke:()=>openTestType(kind.id)}),kind.id);
    }else{
     const rows=templates.filter(item=>item.kind===key);
     if(!rows.length)units.note.create(list,{variant:'meta',text:tr('暂无模板','No templates')});
     for(const [index,setup] of rows.entries())alignTemplateEntry(units.action.create(list,{id:'dkts-user-template-'+key+'-'+index,
      label:setup.name,variant:'quiet',direct:true,onInvoke:()=>useSetupTemplate(setup)}),(setup.kind==='test'?testIconKey(setup.pages?.[0]):'routine'));
    }
   }
   renderEditor(p,s);
  }
 }
 window.DKDSPluginModules.define('com.dkts.keithley-4200','renderPanel',Object.freeze({attach}),{replace:true});
})();

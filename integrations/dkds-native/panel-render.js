(()=>{
 'use strict';
 // Redraw of the project tree and the open page.
 // Part of the 4200A workbench: see panel-context.js for "late", "app" and "ws".
 function attach({ctx,app,late,ws}){
  const {tr,t,testIconKey,isTargetPlot,state,persist,syncGraphSettings,refreshRawTables,dcLayout,syncRunButton,
   targetPlotKey,createFramePlot,renderHistory,applyFrameLayout,updateEditorLayout,openTestType,
   updateTreeSelection,viewGlyph,renameDevice,addTreeMenu,alignTemplateEntry,savedTemplates,useSetupTemplate,
   renderRoutine,renderSharedPorts,renderEditor,syncInstrumentButtons,patchStore}=late;
  const {model,units,navigationPreferences,templateGroups,testIcons,ICON_SPACER,newTestKinds,testCategories,planOnlyKinds,
   targetPlotKeys,runButtons}=app;
  const {tree}=app;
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
     const button=row.querySelector?.(ctx.ui.parts.part('tree-view'));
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
   // R-20261211-019: a redraw empties and refills the tree, which put every scroll box around it back at the top
   // when the user only switched between plots and settings; keep where each one was.
   const scrolled=[];
   for(const start of [ws.navigation,ws.librarySection])
    for(let node=start;node&&node!==ws.nav?.parentElement;node=node.parentElement)
     if(node.scrollTop)scrolled.push([node,node.scrollTop]);
   ws.treeOrderBinding?.dispose();ws.treeOrderRoot=null;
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
   // R-20261211-019: + Page lists each base test (DC 测试, Pulse I–V, 时间扫描, C–V) with the tests derived
   // from it indented below; a base folded in the template tree shows here without its derived tests.
   units.action.create(projectActions,{id:'add-test-page',label:t('+ Page'),menu:true,variant:'quiet',
    items:()=>testCategories.flatMap((category,index)=>{
     const folded=templateGroups['builtIn:'+category.id]===true;
     const base=category.parentKind?[{id:'add-test-'+category.parentKind.id,icon:testIcons[category.parentKind.id],
      label:t(category.parentKind.label),onInvoke:()=>openTestType(category.parentKind.id)}]:[];
     const entries=folded&&base.length?[]:category.kinds.map(kind=>({id:'add-test-'+kind.id,
      icon:(base.length?'\u2003':'')+testIcons[kind.id],label:t(kind.label),onInvoke:()=>openTestType(kind.id)}));
     return [...(index?[{type:'separator'}]:[]),...base,...entries];
    })});
   renderSharedPorts(s);
   const projectHeader=units.header.create(ws.navigation,{kind:'panel',variant:'content',
    title:t('Project Explorer'),meta:'',actionHost:true});
   projectHeader.element?.setAttribute?.('data-dkts-workspace-heading','true');
   units.header.railChrome(projectHeader,true);
   // Unit stage 3: workspace heading actions sit centred on the heading row through public Layout geometry.
   if(projectHeader.actions)units.layout.apply(projectHeader.actions,{variant:'identity',geometry:{alignSelf:'center',margin:'0'}});
   const closeNav=units.action.create(projectHeader.actions,{id:'close-project-drawer',label:'‹',
    title:t('收起工程导航'),variant:'quiet',direct:true,onInvoke:()=>ws.projectSurface?.toggle()});
   closeNav?.element?.setAttribute?.('data-dkts-nav-toggle','true');
   const treeHost=tree.projectRoot(ws.navigation);
   for(const item of s.devices){
    const branch=tree.branch(treeHost);
    branch?.setAttribute?.('data-dkts-device',item.id);
    const deviceRow=tree.row(branch,{className:'dkts-tree-device'});
    const deviceButton=units.list.create(deviceRow,{variant:'compact'}).item({leading:ICON_SPACER,title:item.name,
     attributes:{'data-dkts-test-icon':'device','data-dkts-device-item':item.id,title:item.name+' · '+tr('双击重命名器件','Double-click to rename device')},
     onInvoke:()=>{ws.projectSurface?.close();ws.editorOpen=false;ws.plotScope='project';
      patchStore(model.selectDevice(state(),item.id));ctx.project.capture?.();render(true);}});
    tree.icon(deviceButton);
    app.registerOrderRow(deviceRow,item,'device',null,branch,deviceButton,s.devices.length>1);
    deviceButton?.addEventListener?.('dblclick',()=>renameDevice(item));
    addTreeMenu(deviceRow,()=>[{id:'rename-device',label:tr('重命名器件','Rename device'),onInvoke:()=>renameDevice(item)}]);
    const routines=tree.groups(branch);
    for(const routine of s.routines.filter(r=>r.deviceId===item.id))
     renderRoutine(routines,routine,s);
   }
   app.bindTouchTreeMenus(treeHost);
   app.bindTreeOrder(treeHost);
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
   units.header.railChrome(libraryHeader,true);
   if(libraryHeader.actions)units.layout.apply(libraryHeader.actions,{variant:'identity',geometry:{alignSelf:'center',margin:'0'}});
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
    if(button){
     const icon=units.layout.create(null,{variant:'identity',tagName:'span',className:'dkts-template-icon',geometry:{display:'inline-block'}});
     icon?.setAttribute('aria-hidden','true');
     icon?.setAttribute('data-dkts-icon',key==='builtIn'?'library':key==='routine'?'routine':'template-test');
     button.prepend?.(icon);
    }
    if(button&&group.insertBefore)group.insertBefore(button,list);
    if(button)units.layout.apply(button,{variant:'identity',geometry:{alignSelf:'stretch',justifyContent:'flex-start'}});
    function syncGroup(){
     list.hidden=collapsed;
     button?.setAttribute('aria-expanded',String(!collapsed));
     button?.setAttribute('aria-controls',list.id);
    }
    syncGroup();
    if(key==='builtIn'){
     // R-20261211-019: built-in templates as base tests with their derived tests below; the base test itself is
     // a template too, and the arrow beside it folds the derived ones.
     list.setAttribute('data-dkts-template-tree','true');
     const groups=tree.groups(tree.root(list));
     const templateItem=(row,kind)=>{
      const item=units.list.create(row,{variant:'compact'}).item({leading:ICON_SPACER,title:t(kind.label),
       attributes:{'data-action-id':'library-'+kind.id,'data-dkts-test-icon':kind.id,
        ...(planOnlyKinds.has(kind.id)?{title:tr('仅方案编辑','Plan editor only')}:{})},
       onInvoke:()=>openTestType(kind.id)});
      item?.classList?.add('dkts-template-entry');
      tree.icon(item);
     };
     for(const category of testCategories){
      const groupKey='builtIn:'+category.id;
      let folded=templateGroups[groupKey]===true;
      const branch=tree.group(groups);
      branch?.setAttribute?.('data-dkts-template-category',category.id);
      const heading=tree.row(branch,{className:'dkts-template-base'});
      const leaves=category.kinds.length?tree.leaves(branch):null;
      if(leaves)leaves.id='dkts-template-category-'+category.id;
      const base=category.parentKind;
      if(base)templateItem(heading,base);
      else units.note.create(heading,{variant:'meta',text:t(category.label)});
      const toggle=leaves?units.action.create(heading,{id:'dkts-template-category-'+category.id,label:'',variant:'quiet',direct:true,
       className:'dkts-template-fold',onInvoke:()=>{
        folded=!folded;templateGroups[groupKey]=folded;
        navigationPreferences.set({templateGroups});
        syncCategory();
       }}).element:null;
      toggle?.setAttribute('aria-label',tr('展开或收起 ','Expand or collapse ')+t(category.label));
      function syncCategory(){
       if(!leaves)return;
       leaves.hidden=folded;
       toggle?.setAttribute('aria-expanded',String(!folded));
       toggle?.setAttribute('aria-controls',leaves.id);
      }
      syncCategory();
      for(const kind of category.kinds){
       templateItem(tree.row(leaves,{leaf:true}),kind);
      }
     }
    }else{
     const rows=templates.filter(item=>item.kind===key);
     if(!rows.length)units.note.create(list,{variant:'meta',text:tr('暂无模板','No templates')});
     for(const [index,setup] of rows.entries())alignTemplateEntry(units.action.create(list,{id:'dkts-user-template-'+key+'-'+index,
      label:setup.name,variant:'quiet',direct:true,onInvoke:()=>useSetupTemplate(setup)}),(setup.kind==='test'?testIconKey(setup.pages?.[0]):'routine'));
    }
   }
   for(const [node,top] of scrolled)node.scrollTop=top;
   renderEditor(p,s);
  }
 }
 window.DKDSPluginModules.define('com.dkts.keithley-4200','renderPanel',Object.freeze({attach}),{replace:true});
})();

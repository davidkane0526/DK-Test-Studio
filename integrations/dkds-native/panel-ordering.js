(()=>{
 'use strict';
 // Order changes are project edits, never selection changes or execution commands.
 // Core owns pointer/touch/keyboard tracking, ghosts, insertion and reflow.
 function attach({ctx,app,late,ws}){
  const {model,units,measurementRuntime}=app,{tr,t,state,saveProject,dcLayout}=late;
  const blocked=()=>{const s=measurementRuntime.status();
   return !!(s.run?.running||s.closing||s.saving||ws.runConfirmationPending||ws.executionDialogOpen||ws.instrumentBusy);};
  const same=(a,b)=>a.length===b.length&&a.every((id,i)=>id===b[i]);
  const node=(host,tagName,className)=>units.layout.create(host,{tagName,variant:'identity',className});
  // Give the existing primary action (or checkbox) the keyboard shortcut.
  // The row contributes no visual affordance, layout column or extra tab stop.
  const markSurface=(row,primary,focusElement,enabled)=>{
   if(!enabled)return;
   row.setAttribute('data-sort-surface','');
   primary?.setAttribute?.('data-sort-surface','');
   focusElement?.setAttribute?.('aria-keyshortcuts','Alt+ArrowUp Alt+ArrowDown');
  };
  function orderNodes(nodes){
   // Do not rebuild controls: preserve focus, open editor drafts, scroll, and the
   // geometry used for Core's drop animation. Skip siblings already in place.
   if(!nodes.length)return;
   const parent=nodes[0].parentElement;
   if(!parent||nodes.some(n=>n.parentElement!==parent))return;
   const focus=parent.ownerDocument?.activeElement;
   for(let i=0;i<nodes.length;i++)if(parent.children[i]!==nodes[i])parent.insertBefore(nodes[i],parent.children[i]||null);
   if(focus&&parent.contains(focus)&&parent.ownerDocument.activeElement!==focus)focus.focus({preventScroll:true});
  }
  const entries=new WeakMap();
  function registerOrderRow(row,item,kind,parentId,container,label,canSort){
   const key=kind+':'+item.id;
   entries.set(row,{id:key,rawId:item.id,element:row,focusElement:label,label:item.name,kind,parentId,container,group:kind+':'+(parentId??''),canSort});
   row.setAttribute('data-dkts-order-key',key);
   label?.setAttribute?.('data-dkts-order-label','');
   markSurface(row,label,label,canSort);
  }
  const orderRows=()=>Array.from(ws.treeOrderRoot?.querySelectorAll?.('[data-dkts-order-key]')||[],row=>entries.get(row)).filter(Boolean);
  const siblings=(s,kind,parent)=>kind==='page'?s.pages.filter(p=>p.routineId===parent):
   kind==='routine'?s.routines.filter(r=>r.deviceId===parent):s.devices;
  function syncTreeOrder(kind,parent,order){
   const owned=orderRows().filter(row=>row.kind===kind&&row.parentId===parent);
   const nodes=new Map(owned.map(row=>[row.rawId,row.container]));
   if(order.length===nodes.size&&order.every(id=>nodes.has(id)))orderNodes(order.map(id=>nodes.get(id)));
  }
  function commitOrder(kind,parent,order,original){
   if(blocked())return false;
   const latest=state(),current=siblings(latest,kind,parent).map(r=>r.id);
   if(!same(current,original)){ctx.status.set(tr('列表已变化，请重新排序。','The list changed. Reopen it and reorder again.'));return false;}
   if(!same(current,order)){
    // A drop is a single undoable edit, not a typing burst. Save the newest
    // parameter values and keep the editor/render tree (and focus) untouched.
    saveProject(model.reorderSiblings(latest,kind,parent,order),{});
    syncTreeOrder(kind,parent,order);
   }
   return true;
  }
  function bindTreeOrder(root){
   ws.treeOrderRoot=root;
   ws.treeOrderBinding=ctx.ui.interactions.sortable(root,{
    rowSurface:true,items:orderRows,canMove:()=>!blocked()&&!ws.routineSettings&&!ws.projectSurface?.isCollapsed?.(),
    canStart:(event,item)=>{
     if(!item.canSort)return false;
     // Title/type icon and bare row space are one drag surface. Adjacent
     // commands (settings, running and future editors) own their own input.
     const action=event.target?.closest?.('button,input,select,textarea,a,label,[role="button"],[contenteditable="true"]');
     return !action||action===item.focusElement;
    },
    onMove:({ids,targetId,after})=>{
     if(ws.routineSettings||blocked()||ws.projectSurface?.isCollapsed?.())return;
     const rows=orderRows(),target=rows.find(row=>row.id===targetId),moved=ids.map(id=>rows.find(row=>row.id===id));
     if(!target||!moved.length||moved.some(row=>!row||row.group!==target.group))return;
     const order=siblings(state(),target.kind,target.parentId).map(row=>row.id);
     const next=model.orderedBlock(order,moved.map(row=>row.rawId),target.rawId,after);
     if(next!==order)commitOrder(target.kind,target.parentId,next,order);
    }
   });
  }
  function mountRoutineOrder(pop,routine,rows,editLoops){
   const initial=rows.map(r=>r.id),selected=new Set(),byId=new Map();let order=initial,anchor=null,apply=null;
   units.note.create(pop.body,{variant:'meta',text:tr('勾选可多选。直接拖动条目排序；触屏请按住后再拖。','Select steps to move them together. Drag a row, or touch and hold to drag.')});
   const list=dcLayout(pop.body,'dkts-routine-sort-list');
   list.setAttribute('role','group');list.setAttribute('aria-label',tr('测试步骤','Test steps'));
   const refresh=()=>{
    order.forEach((id,i)=>{
     const row=byId.get(id),on=selected.has(id);
     row.check.checked=on;row.element.setAttribute('data-dkts-order-selected',String(on));
     row.number.textContent=String(i+1).padStart(2,'0');
    });
    if(apply)apply.disabled=blocked()||same(order,initial);
   };
   const choose=(id,e)=>{
    if(e.shiftKey&&anchor!==null){
     const start=order.indexOf(anchor),end=order.indexOf(id);
     if(!e.ctrlKey&&!e.metaKey)selected.clear();
     order.slice(Math.min(start,end),Math.max(start,end)+1).forEach(key=>selected.add(key));
    }else{
     const toggle=e.ctrlKey||e.metaKey||e.detail===0||e.pointerType==='touch'||e.target?.closest?.('[data-dkts-order-check]');
     if(toggle){if(selected.has(id))selected.delete(id);else selected.add(id);}
     else{selected.clear();selected.add(id);}
     anchor=id;
    }
    refresh();
   };
   for(const {id,name} of rows){
    const element=dcLayout(list,'dkts-routine-sort-row');
    element.setAttribute('data-dkts-order-id',id);
    const {element:choice,input:check,label:title}=units.check.create(element,{kind:'checkbox',label:name,className:'dkts-order-choice'});
    check.setAttribute('aria-label',name);check.setAttribute('data-dkts-order-check','');
    title.classList.add('dkts-order-name');title.title=name;
    const number=node(choice,'span','dkts-order-number');number.setAttribute('aria-hidden','true');choice.insertBefore(number,title);
    choice.addEventListener('click',e=>{
     // Suppress only the label's forwarded second click. The real checkbox
     // keeps its normal keyboard activation and accessible checked state.
     if(e.target!==check)e.preventDefault();
     choose(id,e);
    });
    markSurface(element,choice,check,rows.length>1);
    byId.set(id,{id,element,focusElement:check,label:name,check,number});
   }
   list.addEventListener('keydown',e=>{
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'){e.preventDefault();order.forEach(id=>selected.add(id));refresh();}
   });
   const binding=ctx.ui.interactions.sortable(list,{
    rowSurface:true,items:()=>order.map(id=>byId.get(id)),canMove:()=>!blocked(),
    canStart:e=>rows.length>1&&!e.target?.closest?.('input,select,textarea,button,a,[contenteditable="true"]'),
    selectedIds:id=>selected.has(id)?order.filter(key=>selected.has(key)):[id],
    onMove:({ids,targetId,after})=>{if(blocked())return;const next=model.orderedBlock(order,ids,targetId,after);
     if(next!==order){order=next;orderNodes(order.map(id=>byId.get(id).element));refresh();}
    }
   });
   const controls=dcLayout(pop.body,'dkts-routine-sort-actions');
   units.action.create(controls,{label:tr('循环次数','Loop count')+' · '+routine.loops,variant:'quiet',direct:true,onInvoke:()=>{
    pop.close();editLoops();
   }});
   const footer=dcLayout(controls,'dkts-routine-sort-confirm');
   units.action.create(footer,{label:t('取消'),variant:'quiet',direct:true,onInvoke:()=>pop.close()});
   apply=units.action.create(footer,{id:'dkts-apply-routine-order',label:t('应用'),variant:'primary',direct:true,
    onInvoke:()=>{if(!blocked()&&commitOrder('page',routine.id,order,initial))pop.close();}}).element;
   refresh();return binding;
  }
  Object.assign(app,{mountRoutineOrder,bindTreeOrder,registerOrderRow});
 }
 window.DKDSPluginModules.define('com.dkts.keithley-4200','orderingPanel',Object.freeze({attach}),{replace:true});
})();

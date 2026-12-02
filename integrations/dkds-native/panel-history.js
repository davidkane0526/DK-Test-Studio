(()=>{
 'use strict';
 // History list: filters, selection and export.
 // Part of the 4200A workbench: see panel-context.js for "late", "app" and "ws".
 function attach({ctx,app,late,ws}){
  const {tr,plotLabel,state,scopeId,sources,selectedIds,historyRuns,saveGraphSetting,scopedSource,
   exportFrameImage}=late;
  const {units,ICON_SPACER,historyChoices,historyFilters}=app;
  Object.assign(app,{renderHistory,exportOriginalCsv});
  // After a reload the check boxes follow what plot window 1 still shows.
  const historyChoice=scope=>historyChoices.get(scope)||new Set(selectedIds(0));
  function chooseHistory(ids){
   const scope=scopeId(state())||'project',list=[...new Set(ids)].slice(0,100);
   historyChoices.set(scope,new Set(list));
   saveGraphSetting(0,'source',list.join('\n'));
  }
  // R-20261202-010: each history column is a button with its filter and sort order.
  const HISTORY_DAY=86400000;
  const historyFilter=scope=>historyFilters.get(scope)||{name:'',days:0,state:'',minRows:0,sort:''};
  const historyStamp=entry=>Date.parse(entry.run?.timestamp||entry.meta?.createdAt||'')||0;
  const historyRows=run=>run.entries.reduce((sum,entry)=>sum+(Number(entry.meta?.rowCount)||0),0);
  function filterHistory(groups,filter,now=Date.now()){
   const today=new Date(now);today.setHours(0,0,0,0);
   const from=filter.days?today.getTime()-(filter.days-1)*HISTORY_DAY:0;
   const order={old:(a,b)=>historyStamp(a.entries[0])-historyStamp(b.entries[0]),more:(a,b)=>historyRows(b)-historyRows(a),
    less:(a,b)=>historyRows(a)-historyRows(b),name:(a,b)=>a.name.localeCompare(b.name,ws.language,{numeric:true}),
    nameDown:(a,b)=>b.name.localeCompare(a.name,ws.language,{numeric:true})}[filter.sort];
   return groups.filter(group=>!filter.name||group.name===filter.name).map(group=>{
    const runs=group.runs.filter(run=>(!from||run.entries.some(entry=>historyStamp(entry)>=from))&&
     (!filter.state||run.entries.at(-1).run?.runState===filter.state)&&historyRows(run)>=filter.minRows);
    if(order)runs.sort(order);
    return {...group,runs,count:runs.reduce((sum,run)=>sum+run.entries.length,0)};
   }).filter(group=>group.runs.length);
  }
  function renderHistoryColumns(host,scope,groups){
   const filter=historyFilter(scope);
   const set=patch=>{historyFilters.set(scope,{...filter,...patch});renderHistory(state());};
   const item=(id,label,on,patch)=>({id:'history-'+id,label:(on?'✓ ':'　')+label,onInvoke:()=>set(patch)});
   const sorts=list=>list.map(([key,zh,en])=>item('sort-'+(key||'new'),tr(zh,en),filter.sort===key,{sort:key}));
   const names=[...new Set(groups.map(group=>group.name))];
   const dayText={0:tr('全部时间','Any time'),1:tr('今天','Today'),7:tr('最近 7 天','Last 7 days'),30:tr('最近 30 天','Last 30 days')};
   const stateText={'':tr('全部状态','Any status'),completed:tr('完成','Completed'),stopped:tr('已停止','Stopped'),failed:tr('失败','Failed')};
   const rowText=value=>value?'≥ '+value+tr(' 行',' rows'):tr('全部行数','Any size');
   const column=(id,label,active,items)=>{
    const button=units.action.create(host,{id:'dkts-history-column-'+id,label,title:tr('筛选与排序','Filter and sort'),variant:'quiet',menu:true,items}).element;
    button?.classList?.add('dkts-history-column');
    if(active)button?.setAttribute?.('data-dkts-filtered','true');
   };
   column('name',filter.name||tr('测试／数据源','Test / data source'),filter.name||/^name/.test(filter.sort),()=>[
    item('name-all',tr('全部测试','All tests'),!filter.name,{name:''}),...names.map((name,i)=>item('name-'+i,name,filter.name===name,{name})),
    ...sorts([['name','名称 A → Z','Name A → Z'],['nameDown','名称 Z → A','Name Z → A']])]);
   column('time',filter.days?dayText[filter.days]:tr('采集时间','Acquired'),filter.days||filter.sort==='old',()=>[
    ...[0,1,7,30].map(days=>item('days-'+days,dayText[days],filter.days===days,{days})),
    ...sorts([['','由新到旧','Newest first'],['old','由旧到新','Oldest first']])]);
   column('state',filter.state?stateText[filter.state]:tr('状态','Status'),filter.state,()=>
    Object.keys(stateText).map(value=>item('state-'+(value||'all'),stateText[value],filter.state===value,{state:value})));
   column('rows',filter.minRows?rowText(filter.minRows):tr('行数','Rows'),filter.minRows||['more','less'].includes(filter.sort),()=>[
    ...[0,50,100,1000].map(minRows=>item('rows-'+minRows,rowText(minRows),filter.minRows===minRows,{minRows})),
    ...sorts([['more','由多到少','Most rows first'],['less','由少到多','Fewest rows first']])]);
  }
  // One CSV with every stored row of the chosen records; values are copied as stored.
  async function exportHistory(ids,withPlot){
   const names=new Map(),runNames=new Map();
   for(const group of historyRuns())for(const run of group.runs)for(const entry of run.entries){
    runNames.set(entry.ref.artifactId,run.name);
    names.set(entry.ref.artifactId,run.name+(run.cycles>1&&entry.run.routineCycle?' · '+tr('循环 ','Cycle ')+entry.run.routineCycle:''));
   }
   const picked=ids.filter(id=>names.has(id)).map(id=>{
    const revision=ctx.data.artifacts.artifactRevision(id),table=ctx.data.artifacts.get(id);
    if(!Number.isInteger(revision)||table?.kind!=='data.table'||!table.columns?.length||!Number.isSafeInteger(table.rowCount)||
     table.columns.some(column=>column.values?.length!==table.rowCount))throw Error(tr('记录不完整：','Incomplete record: ')+names.get(id));
    return {id,revision,table};
   });
   if(!picked.length)throw Error(tr('没有可导出的记录','No records to export'));
   const rowCount=picked.reduce((sum,row)=>sum+row.table.rowCount,0);
   if(rowCount>250000)throw Error(tr('数据超过 250000 行，请分批导出','More than 250000 rows; export in parts'));
   const keys=[...new Set(picked.flatMap(row=>row.table.columns.map(column=>column.key)))];
   const columns=[{key:tr('记录','Record'),values:picked.flatMap(row=>Array(row.table.rowCount).fill(names.get(row.id)))},
    ...keys.map(key=>({key,values:picked.flatMap(row=>[...(row.table.columns.find(column=>column.key===key)?.values||Array(row.table.rowCount).fill(''))])}))];
   const csv=ctx.io.csv.table({columns,rowCount});
   if(picked.some(row=>ctx.data.artifacts.artifactRevision(row.id)!==row.revision))throw Error(tr('导出时数据有变化，请重试','Data changed during export; try again'));
   const name=ctx.io.names.safe(picked.length===1?names.get(picked[0].id):runNames.get(picked[0].id)+' ('+picked.length+')','Measurement').slice(0,96);
   if(await ctx.io.saveCsv(csv,'DKTS_4200A_'+name+'.csv')===false)return;
   if(withPlot&&await exportFrameImage(0,'png','DKTS_4200A_'+name)===false)return;
   ctx.status.set(tr('已导出 ','Exported ')+rowCount+tr(' 行数据',' rows')+(withPlot?tr('和图窗 1 的数据图',' and plot 1'):''));
  }
  function attachHistoryMenu(body,rows){
   body?.addEventListener?.('contextmenu',event=>{
    const row=event.target?.closest?.('.dkds-list-item');
    if(event.defaultPrevented||!row||!rows.contains(row)||!ctx.ui.contextMenus?.open)return;
    event.preventDefault();event.stopPropagation();
    const own=String(row.getAttribute('data-dkts-history-ids')||'').split('\n').filter(Boolean);
    const chosen=[...historyChoice(scopeId(state())||'project')];
    // Like a file list: a row outside the selection becomes the selection.
    const ids=own.every(id=>chosen.includes(id))?chosen:own;
    if(ids===own)chooseHistory(own);
    const run=withPlot=>()=>exportHistory(ids,withPlot).catch(error=>ctx.status.set(tr('导出失败：','Export failed: ')+String(error.message||error)));
    ws.treeMenu?.dispose?.();
    ws.treeMenu=ctx.ui.contextMenus.open({anchor:ws.historyHost,x:event.clientX,y:event.clientY,items:[
     {id:'history-export-data',label:tr('导出数据','Export data'),onInvoke:run(false)},
     {id:'history-export-both',label:tr('导出数据和数据图','Export data and plot'),onInvoke:run(true),enabled:ws.frameKinds[0]!=='raw'}]});
   });
  }
  // Mouse: drag a box. Touch: long press, then drag a box (a plain swipe scrolls).
  function attachHistoryBand(body,rows){
   if(!body?.addEventListener||!rows?.querySelectorAll)return;
   let start=null,armed=false,banding=false,box=null,hits=new Set(),suppressUntil=0;
   const leaves=()=>[...rows.querySelectorAll('[data-dkts-history-id]')];
   const reset=()=>{box?.remove();box=null;start=null;armed=banding=false;hits=new Set();
    for(const item of leaves())item.removeAttribute('data-dkts-history-band');};
   // A finger held still for 380 ms selects; moving earlier scrolls as usual.
   const arm=()=>{
    armed=true;globalThis.navigator?.vibrate?.(15);
    const item=document.elementFromPoint(start.x,start.y)?.closest?.('[data-dkts-history-id]');
    if(item){hits=new Set([item.getAttribute('data-dkts-history-id')]);item.setAttribute('data-dkts-history-band','true');}
   };
   const held=event=>event.timeStamp-start.time>=380;
   body.addEventListener('pointerdown',event=>{
    if(event.button!==0||!rows.contains(event.target))return;
    reset();suppressUntil=0;
    start={x:event.clientX,y:event.clientY,top:body.scrollTop,touch:event.pointerType!=='mouse',id:event.pointerId,time:event.timeStamp};
    if(!start.touch)armed=true;
   });
   body.addEventListener('pointermove',event=>{
    if(!start||event.pointerId!==start.id)return;
    const far=Math.hypot(event.clientX-start.x,event.clientY-start.y)>6;
    if(!armed){if(held(event))arm();else{if(far)reset();return;}}
    if(!banding&&!far)return;
    if(!banding){banding=true;try{body.setPointerCapture(event.pointerId);}catch{}
     box=document.createElement('div');box.className='dkts-history-band';document.body.appendChild(box);}
    const area=body.getBoundingClientRect();
    if(event.clientY>area.bottom-14)body.scrollTop+=10;else if(event.clientY<area.top+14)body.scrollTop-=10;
    const originY=start.y+start.top-body.scrollTop;
    const left=Math.max(area.left,Math.min(start.x,event.clientX)),right=Math.min(area.right,Math.max(start.x,event.clientX));
    const top=Math.min(originY,event.clientY),bottom=Math.max(originY,event.clientY);
    Object.assign(box.style,{left:left+'px',top:Math.max(area.top,top)+'px',width:Math.max(0,right-left)+'px',height:Math.max(0,Math.min(area.bottom,bottom)-Math.max(area.top,top))+'px'});
    hits=new Set();
    for(const item of leaves()){
     const rect=item.getBoundingClientRect(),hit=rect.bottom>=top&&rect.top<=bottom&&rect.right>=left&&rect.left<=right;
     if(hit){hits.add(item.getAttribute('data-dkts-history-id'));item.setAttribute('data-dkts-history-band','true');}
     else item.removeAttribute('data-dkts-history-band');
    }
   });
   body.addEventListener('pointerup',event=>{
    if(!start||event.pointerId!==start.id)return;
    if(start.touch&&!armed&&held(event))arm();
    const picked=[...hits],drag=banding,press=start.touch&&armed&&!banding,additive=event.ctrlKey||event.metaKey||event.shiftKey;
    reset();
    if(!drag&&!press)return;
    suppressUntil=event.timeStamp+400;
    const now=historyChoice(scopeId(state())||'project');
    if(press&&picked.length)chooseHistory(now.has(picked[0])?[...now].filter(id=>id!==picked[0]):[...now,...picked]);
    else if(drag&&picked.length)chooseHistory(additive?[...now,...picked]:picked);
   });
   body.addEventListener('pointercancel',reset);
   body.addEventListener('touchmove',event=>{if(armed&&start?.touch)event.preventDefault();},{passive:false});
   body.addEventListener('contextmenu',event=>{if(!start?.touch)return;if(!armed)arm();event.preventDefault();});
   body.addEventListener('click',event=>{if(event.timeStamp<suppressUntil){event.preventDefault();event.stopPropagation();suppressUntil=0;}},true);
  }
  function renderHistory(s){
   const oldTop=ws.historyHost.querySelector?.('.dkts-history-panel>[data-dkds-unit-panel-body=true]')?.scrollTop||0;
   document.querySelector?.('.dkts-history-band')?.remove?.();
   ws.historyHost.replaceChildren();
   const scope=scopeId(s)||'project';
   const everyGroup=historyRuns(sources(s)),everything=everyGroup.flatMap(group=>group.runs.flatMap(run=>run.entries));
   const groups=filterHistory(everyGroup,historyFilter(scope)),all=groups.flatMap(group=>group.runs.flatMap(run=>run.entries));
   const known=new Set(everything.map(entry=>entry.ref.artifactId));
   const selected=new Set([...historyChoice(scope)].filter(id=>known.has(id)));
   historyChoices.set(scope,selected);
   const panel=units.panel.create(ws.historyHost,{variant:'headed',title:tr('历史数据','History'),
    meta:(all.length<everything.length?all.length+' / ':'')+everything.length+tr(' 条记录',' records')+(selected.size?' · '+tr('已选 ','selected ')+selected.size:''),sizing:'fill',actionHost:true,className:'dkts-history-panel'});
   const actions=units.layout.create(panel.header.actionHost||panel.header.actions,
    {variant:'identity',className:'dkts-history-actions'});
   if(selected.size)units.action.create(actions,{id:'dkts-history-clear',label:tr('取消选择','Clear selection'),variant:'quiet',direct:true,
    onInvoke:()=>chooseHistory([])});
   if(!ctx.workspace.isAuxiliary?.())units.action.create(actions,{id:'dkts-history-data-center',
    label:tr('数据中心','Data Center'),variant:'quiet',direct:true,
    // Switch to the Data Center activity. Opening its page from this activity
    // left a blank, zero-size workspace on Android (bench 2026-12-01).
    // On Android the window-mode activity only opens embedded (the same call
    // the mobile host and MCP ui.activity.activate use).
    onInvoke:()=>void (async()=>{
     let opened=false;
     const embedded=()=>window.DKDSPlugins?.activities?.activateEmbedded?.('data-center',{invoke:true});
     // Android: go embedded first so the window attempt does not leave a failure status.
     if(window.ReactNativeWebView)try{opened=await embedded()===true;}catch{}
     if(!opened)try{opened=await ctx.ui.activities?.activate?.('data-center')===true;}catch{}
     if(!opened&&!window.ReactNativeWebView)try{opened=await embedded()===true;}catch{}
     if(!opened)ctx.workspace.openPage('builtin-data-center-data-center-page');
    })()});
   units.action.create(actions,{id:'dkts-history-plot',label:tr('显示到图窗','Show in plot'),
    variant:'quiet',menu:true,enabled:selected.size>0,items:()=>ws.frameKinds.slice(0,Number(ws.frameLayout))
     .map((kind,index)=>({id:'history-frame-'+index,label:tr('图窗 ','Plot ')+(index+1)+' · '+plotLabel(kind),
      onInvoke:()=>{
       saveGraphSetting(index,'source',[...selected].join('\n'));
       ctx.status.set(tr('已将历史数据放入图窗 ','History shown in plot ')+(index+1));
      }}))});
   const columns=units.layout.create(panel.body,{variant:'identity',className:'dkts-history-columns'});
   renderHistoryColumns(columns,scope,everyGroup);
   if(!all.length){
    units.note.create(panel.body,{variant:'meta',className:'dkts-history-empty',text:everything.length?tr('没有符合筛选条件的记录','No records match the filters'):tr('当前范围暂无历史数据','No history in this view')});
    return;
   }
   const rows=units.layout.create(panel.body,{variant:'stack-compact',className:'dkts-history-records'});
   const statusText=run=>({completed:tr('完成','Completed'),stopped:tr('已停止','Stopped'),failed:tr('失败','Failed')}[run?.runState]||'—');
   const timeText=(run,meta)=>{const stamp=run?.timestamp||meta?.createdAt;return stamp&&!Number.isNaN(Date.parse(stamp))?new Date(stamp).toLocaleString(ws.language):'—';};
   const order=all.map(entry=>entry.ref.artifactId);
   // Row click shows the row; the check box (or Ctrl / Shift) builds a selection.
   const addItem=(target,title,ids,values,{child=false,last=false,head=false}={})=>{
    const chosen=ids.filter(id=>selected.has(id)).length,mark=chosen===ids.length?'true':chosen?'mixed':'false';
    const item=target.item({leading:ICON_SPACER,leadingClassName:'dkts-history-check',title,selected:mark==='true',
     attributes:{'aria-pressed':mark,'data-dkts-history-ids':ids.join('\n'),'data-dkts-history-id':head?undefined:ids[0],
      'data-dkts-history-child':child?'true':undefined,'data-dkts-history-last':last?'true':undefined,'data-dkts-history-run':head?'true':undefined},
     onInvoke:info=>{
      const event=info?.event,toggle=event?.ctrlKey||event?.metaKey||event?.target?.closest?.('.dkts-history-check');
      let next=ids;
      if(toggle)next=mark==='true'?[...selected].filter(id=>!ids.includes(id)):[...selected,...ids];
      else if(event?.shiftKey&&selected.size){
       const marks=[...selected,...ids].map(id=>order.indexOf(id));
       next=order.slice(Math.min(...marks),Math.max(...marks)+1);
      }
      chooseHistory(next);
     }});
    const row=item?.querySelector?.('.dkds-list-item-content');
    if(row)for(const value of values)units.note.create(row,{variant:'meta',text:value});
   };
   const values=entry=>[timeText(entry.run,entry.meta),statusText(entry.run),String(entry.meta?.rowCount??'—')];
   for(const group of groups){
    if(groups.length>1)units.note.create(rows,{variant:'meta',className:'dkts-history-group',text:group.name+' · '+group.count});
    for(const {name,cycles,entries} of group.runs){
     const list=units.list.create(rows,{variant:'compact'});
     if(cycles<=1){
      for(const entry of entries)addItem(list,[name,entry.run.eventLabel,entry.meta?.metadata?.pulseResource].filter(Boolean).join(' · '),[entry.ref.artifactId],values(entry));
      continue;
     }
     const first=entries[0];
     addItem(list,name+' · '+cycles+tr(' 个循环',' cycles'),entries.map(entry=>entry.ref.artifactId),
      [timeText(first.run,first.meta),statusText(entries.at(-1).run),String(entries.reduce((sum,entry)=>sum+(Number(entry.meta?.rowCount)||0),0))],{head:true});
     for(const [i,entry] of entries.entries())
      addItem(list,[tr('循环 ','Cycle ')+entry.run.routineCycle,entry.run.eventLabel,entry.meta?.metadata?.pulseResource].filter(Boolean).join(' · '),
       [entry.ref.artifactId],values(entry),{child:true,last:i===entries.length-1});
    }
   }
   attachHistoryBand(panel.body,rows);
   attachHistoryMenu(panel.body,rows);
   if(oldTop&&panel.body)panel.body.scrollTop=oldTop;
  }
  async function exportOriginalCsv(index){
   // Full-resolution export belongs to canonical Data Center Artifact + DKDS IO.
   // Never use decimated ScientificPlot points as measurement originals.
   const ref=scopedSource(index);
   if(!ref){
    ctx.status.set(sources().length?'请选择一个具体数据源再导出':'尚无可导出的原始数据');
    return false;
   }
   const rev=ctx.data.artifacts.artifactRevision(ref.artifactId);
   if(!Number.isInteger(rev))throw Error('无法校验原始数据版本');
   const table=ctx.data.artifacts.get(ref.artifactId);
   if(!table||table.kind!=='data.table'||!Array.isArray(table.columns)||!table.columns.length)
    throw Error('选中数据源不是原始 DataTable');
   if(!Number.isSafeInteger(table.rowCount)||table.rowCount>250000)
    throw Error('原始数据过大或行数无效，请使用数据中心的完整导出功能');
   if(table.columns.some(column=>column.values?.length!==table.rowCount))
    throw Error('导出数据行数与 Data Center 原始记录不一致');
   const columns=table.columns.map(column=>({key:column.key,values:column.values}));
   const csv=ctx.io.csv.table({columns,rowCount:table.rowCount});
   const name=ctx.io.names.safe(ref.name,'Measurement').slice(0,96);
   if(ctx.data.artifacts.artifactRevision(ref.artifactId)!==rev)
    throw Error('导出时数据源已变更，请重试');
   await ctx.io.saveCsv(csv,'DKTS_4200A_'+name+'.csv');
   ctx.status.set('已通过 DKDS 导出 '+table.rowCount+' 条原始数据（未抽稀）');
   return true;
  }
 }
 window.DKDSPluginModules.define('com.dkts.keithley-4200','historyPanel',Object.freeze({attach}),{replace:true});
})();

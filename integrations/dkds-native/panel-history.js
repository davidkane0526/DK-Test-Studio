(()=>{
 'use strict';
 // History list: filters, selection and export.
 // Part of the 4200A workbench: see panel-context.js for "late", "app" and "ws".
 function attach({ctx,app,late,ws}){
  const {tr,plotLabel,state,scopeId,sources,selectedIds,sourceWith,historyRuns,saveGraphSetting,scopedSource,
   exportFrameImage}=late;
  const {units,ICON_SPACER,historyChoices,historyFilters,model}=app;
  const bench=app.benchEvidence;
  Object.assign(app,{renderHistory,exportOriginalCsv});
  const uiParts=ctx.ui.parts,{attachBandSelect}=uiParts,grouped=uiParts.createGroupedList({units:app.units});
  // After a reload the check boxes follow what plot window 1 still shows.
  const historyChoice=scope=>historyChoices.get(scope)||new Set(selectedIds(0));
  // R-20261209-004: plot 1 is kept for the newest data. A click shows the record in plot 2;
  // with more plots each new click takes the next one (2, 3, … then back to 2). One plot: plot 1.
  function historyFrame(next){
   const count=Math.max(1,Number(ws.frameLayout)||1);
   if(count===1)return 0;
   if(count===2)return 1;
   const last=Number.isInteger(ws.historyFrame)&&ws.historyFrame>0&&ws.historyFrame<count?ws.historyFrame:0;
   ws.historyFrame=next?(last>=count-1||last<1?1:last+1):last||1;
   return ws.historyFrame;
  }
  // The record's Outputs against its Xsweep, as the test asked for (older records keep the frame's plot).
  function outputsKind(ids){
   for(const id of ids){
    const scope=artifactMeta(id)?.metadata?.dktsScope;
    if(Array.isArray(scope?.outputColumns)&&scope.outputColumns.length&&scope.xColumn)
     return 'xy|'+scope.xColumn+'|'+scope.outputColumns.join(',');
   }
   return null;
  }
  const artifactMeta=id=>ctx.data.artifacts.listMetadata?.({id})?.[0]||null;
  function chooseHistory(ids,{next=false}={}){
   const scope=scopeId(state())||'project',list=[...new Set(ids)].slice(0,100);
   historyChoices.set(scope,new Set(list));
   const index=historyFrame(next&&list.length>0);
   const kind=list.length?outputsKind(list):null;
   if(kind&&model.parseXyKind(kind)&&ws.frameKinds[index]!==kind)saveGraphSetting(index,'kind',kind);
   app.showRecords(index,list);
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
   const stateText={'':tr('全部状态','Any status'),completed:tr('完成','Completed'),stopped:tr('已停止','Stopped'),failed:tr('失败','Failed'),interrupted:tr('中断','Interrupted')};
   const rowText=value=>value?'≥ '+value+tr(' 行',' rows'):tr('全部行数','Any size');
   const column=(id,label,active,items)=>{
    grouped.column(host,{key:id,id:'dkts-history-column-'+id,label,title:tr('筛选与排序','Filter and sort'),active,items});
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
  // R-20261209-004: delete records from the project after the user confirms.
  async function deleteHistory(ids){
   const names=[];
   for(const group of historyRuns())for(const run of group.runs)for(const entry of run.entries)
    if(ids.includes(entry.ref.artifactId))names.push(run.name+(run.cycles>1&&entry.run.routineCycle?' · '+tr('循环 ','Cycle ')+entry.run.routineCycle:''));
   if(!names.length)return;
   const confirmed=await ctx.ui.dialogs.confirm({title:tr('删除历史数据','Delete history records'),
    message:names.slice(0,8).join('\n')+(names.length>8?'\n… '+tr('共 ','total ')+names.length:''),
    detail:tr('数据会从工程和数据中心移除，保存工程后无法恢复。','The records are removed from the project and the Data Center; after saving the project this cannot be undone.'),
    confirmLabel:tr('删除','Delete'),cancelLabel:tr('取消','Cancel'),destructive:true});
   if(!confirmed)return;
   let removed=0;
   for(const id of ids){try{if(ctx.data.artifacts.remove(id)!==false)removed++;}catch{}}
   const scope=scopeId(state())||'project';
   historyChoices.set(scope,new Set([...historyChoice(scope)].filter(id=>!ids.includes(id))));
   for(let index=0;index<ws.frameSelections.length;index++){
    const kept=String(ws.frameSelections[index]||'').split('\n').filter(id=>id&&!ids.includes(id));
    if(kept.join('\n')!==String(ws.frameSelections[index]||''))saveGraphSetting(index,'source',kept.join('\n'));
   }
   ctx.project?.capture?.();
   app.refreshData?.();
   ctx.status.set(tr('已删除 ','Deleted ')+removed+tr(' 条历史数据',' history records'));
  }
  // Columns of a compact export: Xsweep and Psweep set values, the Outputs and the compliance flag.
  function compactKeys(table){
   const scope=artifactMeta(table.id)?.metadata?.dktsScope||table.metadata?.dktsScope;
   if(!Array.isArray(scope?.outputColumns)||!scope.outputColumns.length)return null;
   const has=key=>table.columns.some(column=>column.key===key&&Array.from(column.values||[]).some(value=>value!==null&&value!==''&&!Number.isNaN(value)));
   const flag=table.columns.find(column=>column.key==='complianceFlag');
   return [scope.xColumn,'plannedPVoltageV','plannedPCurrentA',...scope.outputColumns,
    ...(flag&&Array.from(flag.values).some(value=>value===1)?['complianceFlag']:[])].filter(key=>key&&has(key));
  }
  // R-20261210-023: a file header reads name(unit), like Vg(V), Id(A); a repeated name gets #2, #3.
  const headerName=column=>(column.name||column.key)+(column.unit?'('+column.unit+')':'');
  const uniqueHeaders=columns=>{const seen=new Map();return columns.map(column=>{const n=(seen.get(column.key)||0)+1;seen.set(column.key,n);
   return n>1?{...column,key:column.key+' #'+n}:column;});};
  // Full raw CSV is an export-only projection. The DataTable, table preview and compact
  // Outputs stay untouched. Never substitute a value from another channel or a nearby row.
  function originalColumns(table){
   try{return window.DKDSPluginModules.require('com.dkts.keithley-4200','measurementData').originalRange(table);}
   catch{throw Error(tr('原始数据与记录行不匹配：','Raw evidence does not match record rows: ')+(table.name||table.id));}
  }
  // Keep the reference display format when it round-trips. Only extend
  // precision where that presentation would change the recorded value.
  function rawValues(values){
   const formatted=model.formatDataColumn(values);
   return Array.from(values,(v,i)=>{
    if(typeof v!=='number')return v??'';
    if(!Number.isFinite(v))return '';
    if(Object.is(Number(formatted[i]),v))return formatted[i];
    return Object.is(v,-0)?'-0':String(v);
   });
  }
  async function exportHistory(ids,withPlot,full=false){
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
   if(full)for(const row of picked)row.table={...row.table,columns:originalColumns(row.table)};
   const compact=full?null:picked.map(row=>compactKeys(row.table));
   const keys=compact&&compact.every(Boolean)?[...new Set(compact.flat())]:
    [...new Set(picked.flatMap(row=>row.table.columns.map(column=>column.key)))];
   const label=key=>{const column=picked.map(row=>row.table.columns.find(item=>item.key===key)).find(Boolean);
    return column?headerName(column):key;};
   // R-20261210-019: the file holds ASCII only (Origin); records are numbered in the order exported.
   const columns=[{key:'Record',values:picked.flatMap((row,i)=>Array(row.table.rowCount).fill(i+1))},
    ...keys.map(key=>({key:label(key),values:picked.flatMap(row=>[...(row.table.columns.find(column=>column.key===key)?.values||Array(row.table.rowCount).fill(''))])}))];
   // R-20261210-021: numbers in the file share one length (E notation, trailing zeros).
   const csv=ctx.io.csv.table({columns:uniqueHeaders(columns).map(column=>({...column,values:full?rawValues(column.values):model.formatDataColumn(column.values)})),rowCount});
   if(picked.some(row=>ctx.data.artifacts.artifactRevision(row.id)!==row.revision))throw Error(tr('导出时数据有变化，请重试','Data changed during export; try again'));
   const name=ctx.io.names.safe(picked.length===1?names.get(picked[0].id):runNames.get(picked[0].id)+' ('+picked.length+')','Measurement').slice(0,96);
   if(await ctx.io.saveCsv(csv,'DKTS_4200A_'+name+'.csv')===false)return;
   const frame=historyFrame(false);
   if(withPlot&&await exportFrameImage(frame,'png','DKTS_4200A_'+name)===false)return;
   ctx.status.set(tr('已导出 ','Exported ')+rowCount+tr(' 行数据',' rows')+(withPlot?tr('和图窗 ',' and plot ')+(frame+1)+tr(' 的数据图',''):''));
  }
  function attachHistoryMenu(body,rows){
   body?.addEventListener?.('contextmenu',event=>{
    const row=event.target?.closest?.(ctx.ui.parts.part('list-item'));
    if(event.defaultPrevented||!row||!rows.contains(row)||!ctx.ui.contextMenus?.open)return;
    event.preventDefault();event.stopPropagation();
    const own=String(row.getAttribute('data-dkts-history-ids')||'').split('\n').filter(Boolean);
    const chosen=[...historyChoice(scopeId(state())||'project')];
    // Like a file list: a row outside the selection becomes the selection.
    const ids=own.every(id=>chosen.includes(id))?chosen:own;
    if(ids===own)chooseHistory(own);
    const run=(withPlot,full=false)=>()=>exportHistory(ids,withPlot,full).catch(error=>ctx.status.set(tr('导出失败：','Export failed: ')+String(error.message||error)));
    const frame=historyFrame(false);
    ws.treeMenu?.dispose?.();
    ws.treeMenu=ctx.ui.contextMenus.open({anchor:ws.historyHost,x:event.clientX,y:event.clientY,items:[
     {id:'history-export-data',label:tr('导出数据','Export data'),onInvoke:run(false)},
     {id:'history-export-both',label:tr('导出数据和数据图','Export data and plot'),onInvoke:run(true),enabled:ws.frameKinds[frame]!=='raw'},
     {id:'history-export-raw',label:tr('导出完整原始数据','Export full raw data'),onInvoke:run(false,true)},
     {id:'history-delete',label:tr('删除','Delete')+(ids.length>1?' ('+ids.length+')':''),destructive:true,onInvoke:()=>deleteHistory(ids)}]});
   });
  }
  function renderHistory(s){
   const oldTop=ws.historyHost.querySelector?.('.dkts-history-panel>'+ctx.ui.parts.part('panel-body'))?.scrollTop||0;
   ws.historyHost.replaceChildren();
   const scope=scopeId(s)||'project';
   const everyGroup=historyRuns(sources(s)),everything=everyGroup.flatMap(group=>group.runs.flatMap(run=>run.entries));
   const groups=filterHistory(everyGroup,historyFilter(scope)),all=groups.flatMap(group=>group.runs.flatMap(run=>run.entries));
   const known=new Set(everything.map(entry=>entry.ref.artifactId));
   const selected=new Set([...historyChoice(scope)].filter(id=>known.has(id)));
   historyChoices.set(scope,selected);
   const panel=units.panel.create(ws.historyHost,{variant:'headed',title:tr('历史数据','History'),
    meta:(all.length<everything.length?all.length+' / ':'')+everything.length+tr(' 条记录',' records')+(selected.size?' · '+tr('已选 ','selected ')+selected.size:''),sizing:'fill',actionHost:true,className:'dkts-history-panel'});
   app.panelHeaderChrome?.(panel.header,{minHeightPx:34,height:'auto',paddingPx:[2,9],gapPx:5,wrap:'always',inlineMetaGapPx:6});
   app.panelBodyBox?.(panel.body,{paddingPx:0,scroll:'local'});
   const actions=units.layout.create(panel.header.actionHost||panel.header.actions,
    {variant:'identity',className:'dkts-history-actions'});
   const historyAction=spec=>app.actionPresentation(units.action.create(actions,spec),'shrink');
   if(selected.size)historyAction({id:'dkts-history-clear',label:tr('取消选择','Clear selection'),variant:'quiet',direct:true,
    onInvoke:()=>chooseHistory([])});
   const picked=[...selected];
   const benchRunId=bench?.runForSelection(ctx.data.artifacts,picked);
   if(benchRunId)historyAction({id:'dkts-history-bench-evidence',label:picked.length?
    tr('导出现场证据','Export bench evidence'):tr('导出最近一次现场证据','Export latest bench evidence'),variant:'quiet',direct:true,
    onInvoke:()=>bench.save(ctx,benchRunId,{selected:picked,record:app.benchRunRecord?.(benchRunId)})
     .then(coverage=>{if(coverage)ctx.status.set(tr('现场证据已保存：','Bench evidence saved: ')+coverage.rowsExported+
       tr(' 行原始数据',' raw rows')+(coverage.diagnosticStatus==='captured'?'':tr('；诊断证据不完整，见文件说明','; see the report for missing diagnostics')));})
     .catch(error=>{
      const message=String(error.message||error);
      ctx.status.set(tr('导出现场证据失败：','Bench evidence export failed: ')+(message.startsWith('Evidence exceeds the local size limit')?
       tr('整包超过 16 MiB 或 250,000 行。请在历史数据中按记录分别导出完整原始 CSV。',message):message));
     })});

   if(!ctx.workspace.isAuxiliary?.())historyAction({id:'dkts-history-data-center',
    label:tr('数据中心','Data Center'),variant:'quiet',direct:true,
    // Switch to the Data Center activity. Opening its page from this activity
    // left a blank, zero-size workspace on Android (bench 2026-12-01).
    onInvoke:()=>void (async()=>{
     const opened=await ctx.ui.parts.openActivity(ctx.ui.activities,'data-center');
     if(!opened)ctx.workspace.openPage('builtin-data-center-data-center-page');
    })()});
   historyAction({id:'dkts-history-plot',label:tr('显示到图窗','Show in plot'),
    variant:'quiet',menu:true,enabled:selected.size>0,items:()=>ws.frameKinds.slice(0,Number(ws.frameLayout))
     .map((kind,index)=>({id:'history-frame-'+index,label:tr('图窗 ','Plot ')+(index+1)+' · '+plotLabel(kind),
      onInvoke:()=>{
       const shown=app.showRecords(index,[...selected]);
       ctx.status.set(shown===false?tr('图窗 ','Plot ')+(index+1)+tr(' 的图类型画不出所选数据，请换 X / Y','\'s plot type cannot draw the selection; choose X / Y'):
        tr('已将历史数据放入图窗 ','History shown in plot ')+(index+1)+(typeof shown==='string'?tr('，图类型改为 ',' as ')+plotLabel(shown):''));
      }}))});
   const columns=grouped.columns(panel.body,{id:'dkts-history',layout:[
    {key:'name',width:2,title:true},{key:'time',width:1.2},{key:'state',width:.55},{key:'rows',width:.4}]});
   renderHistoryColumns(columns,scope,everyGroup);
   if(!all.length){
    units.note.create(panel.body,{variant:'meta',className:'dkts-history-empty',text:everything.length?tr('没有符合筛选条件的记录','No records match the filters'):tr('当前范围暂无历史数据','No history in this view')});
    return;
   }
   const rows=grouped.records(panel.body);
   const statusText=run=>({completed:tr('完成','Completed'),stopped:tr('已停止','Stopped'),failed:tr('失败','Failed'),interrupted:tr('中断','Interrupted')}[run?.runState]||'—');
   const timeText=(run,meta)=>{const stamp=run?.timestamp||meta?.createdAt;return stamp&&!Number.isNaN(Date.parse(stamp))?new Date(stamp).toLocaleString(ws.language):'—';};
   const order=all.map(entry=>entry.ref.artifactId);
   // Row click shows the row; the check box (or Ctrl / Shift) builds a selection.
   const addItem=(target,title,ids,values,{head=false,trail=[]}={})=>{
    const chosen=ids.filter(id=>selected.has(id)).length,mark=chosen===ids.length?'true':chosen?'mixed':'false';
    grouped.record(target,{leading:ICON_SPACER,title,mark,values,head,trail,
     attributes:{'data-dkts-history-ids':ids.join('\n'),'data-dkts-history-id':head?undefined:ids[0]},
     onInvoke:info=>{
      const event=info?.event,toggle=event?.ctrlKey||event?.metaKey||event?.target?.closest?.(ctx.ui.parts.part('grouped-check'));
      let next=ids,fresh=false;
      if(toggle)next=mark==='true'?[...selected].filter(id=>!ids.includes(id)):[...selected,...ids];
      else if(event?.shiftKey&&selected.size){
       const marks=[...selected,...ids].map(id=>order.indexOf(id));
       next=order.slice(Math.min(...marks),Math.max(...marks)+1);
      }else fresh=true;
      chooseHistory(next,{next:fresh});
     }});
   };
   const values=entry=>[timeText(entry.run,entry.meta),statusText(entry.run),String(entry.meta?.rowCount??'—')];
   const rowSum=entries=>String(entries.reduce((sum,entry)=>sum+(Number(entry.meta?.rowCount)||0),0));
   for(const group of groups){
    // trail: for each level above, whether its line goes on below this row.
    const nested=groups.length>1;
    if(nested){
     const entries=group.runs.flatMap(run=>run.entries);
     addItem(grouped.list(rows),group.name+' · '+group.count,entries.map(entry=>entry.ref.artifactId),['','',rowSum(entries)],{head:true});
    }
    for(const [r,{name,cycles,entries}] of group.runs.entries()){
     const list=grouped.list(rows),trail=nested?[r<group.runs.length-1]:[];
     if(cycles<=1){
      for(const entry of entries)addItem(list,[name,entry.run.eventLabel,entry.meta?.metadata?.pulseResource].filter(Boolean).join(' · '),[entry.ref.artifactId],values(entry),{trail});
      continue;
     }
     const first=entries[0];
     addItem(list,name+' · '+cycles+tr(' 个循环',' cycles'),entries.map(entry=>entry.ref.artifactId),
      [timeText(first.run,first.meta),statusText(entries.at(-1).run),rowSum(entries)],{head:true,trail});
     for(const [i,entry] of entries.entries())
      addItem(list,[tr('循环 ','Cycle ')+entry.run.routineCycle,entry.run.eventLabel,entry.meta?.metadata?.pulseResource].filter(Boolean).join(' · '),
       [entry.ref.artifactId],values(entry),{trail:[...trail,i<entries.length-1]});
    }
   }
   attachBandSelect(panel.body,rows,{itemAttribute:'data-dkts-history-id',
    selection:()=>historyChoice(scopeId(state())||'project'),select:chooseHistory});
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
   const columns=uniqueHeaders(originalColumns(table).map(column=>({key:headerName(column),values:rawValues(column.values)})));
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

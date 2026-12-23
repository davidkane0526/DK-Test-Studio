(()=>{
 'use strict';
 // Timing previews, help marks and number formats.
 // Part of the 4200A workbench: see panel-context.js for "late", "app" and "ws".
 function attach({ctx,app,late,ws}){
  const {tr,t,scalarField,fsproField,outputsPicker,dcLayout,dcSelect,showPageGraphs,render}=late;
  const {popoverWithBody,units,ICON_SPACER}=app;
  const PLOT_MARGIN_BOTTOM=50,TICK_GAP=8; // R-20261213-003, see spacedXTicks
  Object.assign(app,{createPlanPlot,spacedXTicks,PLOT_MARGIN_BOTTOM,arbSegmentColor,closeTimeTimingTip,timeHelp,formatSi,pmuLoadChooser,
   timeWaitHelp,reciprocal,renderSamplingField,timingTableHeader,timingTablePager,formatSampleRate,stepTable,timingWorkspace,timeUnits,keepTablePlace});
  // R-20261212-008 item 7: a two-way text switch in the table header (no icon, no hover tip); the active view is
  // the pressed one, and pressing the other view toggles.
  function timingTableHeader(host,{showDetails,onToggle,labels}){
   if(!host)return;
   host.classList?.add('dkts-segment-header-actions');
   const names=labels||[tr('偏置','Level'),tr('段落','Segment')];
   const group=dcLayout(host,'dkts-view-switch');
   group?.setAttribute?.('role','group');
   group?.setAttribute?.('aria-label',tr('时序表显示方式','Timing table view'));
   names.forEach((name,index)=>{
    const active=Number(Boolean(showDetails))===index;
    const button=units.action.create(group,{id:'dkts-arb-segment-view-'+index,label:name,title:name,variant:'quiet',
     className:'dkts-view-switch-option',direct:true,onInvoke:active?()=>{}:onToggle}).element;
    button?.setAttribute('aria-pressed',String(active));
   });
  }
  // R-20261222-003: the one timing table. A row is a step: how long, which level on each terminal, what is read.
  // It only draws and reports edits; how the instrument runs the steps is decided by the model.
  const STEP_TRACKS=Object.freeze({step:40,start:66,duration:84,level:76,acquisition:104,actions:64});
  function stepTable(host,{id,label,unit,columns,signals,rows,page=0,field,onDuration,onLevel,onRead,onAdd,onRemove,maxRows=256}){
   const keys=['step','start','duration',...columns.map(column=>column.key),'acquisition','actions'];
   const min=key=>STEP_TRACKS[key]||STEP_TRACKS.level;
   const items=keys.map(key=>['step','start','actions'].includes(key)?{min:min(key),preferred:min(key),max:min(key),fixed:true}:
    {min:min(key),preferred:min(key)+20,max:200,grow:1});
   const total=keys.reduce((sum,key)=>sum+min(key),0)+6*(keys.length-1);
   const cellBox=parent=>units.layout.create(parent,{variant:'identity',geometry:{minWidth:'0',alignSelf:'center'}});
   const scroll=units.layout.create(host,{variant:'content-row',widthPolicy:{items:[{min:total,grow:1}],overflow:'scroll',gap:6,rowGap:4}});
   scroll?.setAttribute?.('data-dkts-timing-scroll',id);
   const table=units.layout.create(scroll,{variant:'identity',geometry:{display:'grid',rowGap:'4px',minWidth:'0'}});
   table?.setAttribute?.('data-dkts-timing-table',id);
   table?.setAttribute?.('role','table');table?.setAttribute?.('aria-label',label);
   const line=header=>{
    const row=units.layout.create(table,{variant:'content-row',widthPolicy:{items,overflow:'scroll',gap:6,rowGap:4}});
    row?.setAttribute?.('role','row');row?.setAttribute?.('data-dkts-timing-row',header?'header':'data');
    return Object.fromEntries(keys.map(key=>{
     const cell=cellBox(row);
     cell?.setAttribute?.('role',header?'columnheader':'cell');cell?.setAttribute?.('data-dkts-timing-col',key);
     return [key,cell];
    }));
   };
   const text=(parent,value)=>units.note.create(parent,{variant:'meta',text:value});
   const head=line(true);
   for(const [key,name] of [['step',tr('步','Step')],['start',tr('起始 (','Start (')+unit.name+')'],['duration',tr('时长 (','Duration (')+unit.name+')'],
    ...columns.map(column=>[column.key,column.label]),['acquisition',tr('采集','Read')]])text(head[key],name);
   const shown=rows.slice(page*32,(page+1)*32),starts=[],reads={};
   shown.forEach((row,offset)=>{
    const index=page*32+offset,cells=line(false),name=tr('第 ','Step ')+(index+1)+tr(' 步','');
    text(cells.step,String(index+1));
    const start=text(cells.start,row.start);starts.push({index,element:start?.element||start});
    if(row.durationFixed)text(cells.duration,row.duration);
    else field(cells.duration,name+' · '+tr('时长 (','Duration (')+unit.name+')',row.duration,value=>onDuration(index,value),row.durationPath);
    for(const column of columns)field(cells[column.key],name+' · '+column.label,row.levels[column.key],value=>onLevel(index,column.key,value),row.levelPaths?.[column.key]);
    reads[index]=readPicker(cells.acquisition,{name:name+' · '+tr('采集','Read'),value:row.read,path:row.readPath,signals:signals||[],onRead:text=>onRead(index,text)});
    app.controls4200.rowActions(cells.actions,{id:id+'-row-'+index,addTitle:tr('在后面加一步','Add a step after this one'),
     removeTitle:tr('删除这一步','Remove this step'),canAdd:rows.length<maxRows,canRemove:rows.length>1,
     onAdd:()=>onAdd(index),onRemove:rows.length>1?()=>onRemove(index):undefined});
   });
   // A value edit keeps the cursor: only the derived start times are rewritten.
   return {starts,refresh:next=>{for(const {index,element} of starts)if(element)element.textContent=next[index];},
    setReads:next=>{for(const [index,field] of Object.entries(reads))if(field?.control)field.control.value=next[index];}};
  }
  // Both timing tests: the preview goes beside the table only where the whole table still fits.
  function timingWorkspace(host){
   return units.layout.create(host,{variant:'identity',geometry:{display:'grid',gridTemplateColumns:'minmax(0,1fr)',minWidth:'0',gap:'8px',alignItems:'start'},
    responsiveGeometry:[{minWidth:1120,geometry:{gridTemplateColumns:'minmax(0,1.25fr) minmax(320px,.75fr)'}}]});
  }
  // R-20261223-001: the same signal picker as Outputs. A click adds or removes a signal; typing "Ig, Id" works too.
  function readPicker(host,{name,value,path,signals,onRead}){
   const parse=text=>{const picked=String(text||'').toLowerCase().split(/[\s,，;；]+/);return signals.filter(signal=>picked.includes(signal.toLowerCase()));};
   const format=list=>signals.filter(signal=>list.includes(signal)).join(', ');
   const field=fsproField(host,{kind:'input',label:false,value:format(parse(value)),
    attributes:{'aria-label':name,title:name,placeholder:tr('不采','None'),'data-dkts-parameter-path':path,'data-dkts-step-read':'true'},
    onInput:event=>{
     const typed=String(event.target.value).split(/[\s,，;；]+/).filter(Boolean);
     // Half a name is not a choice yet; it is dropped when the field loses focus.
     if(typed.length===parse(event.target.value).length)onRead(format(parse(event.target.value)));
    }});
   app.fieldInlineSize?.(field,'fill');
   outputsPicker(field,signals,onRead,()=>true,{parse,format,labels:{}});
   return field;
  }
  // Adding or removing a step redraws the page; the table stays scrolled where the user was working.
  function keepTablePlace(redraw){
   const find=()=>ws.editorRegion?.querySelector?.('[data-dkts-timing-scroll]'),left=find()?.scrollLeft||0,top=ws.parameters?.scrollTop||0;
   redraw();
   const next=find();
   if(next&&left)next.scrollLeft=left;
   if(ws.parameters&&top)ws.parameters.scrollTop=top;
  }
  // A timing table shows one time unit. Stored values keep their own unit (µs or s); only text is converted.
  function timeUnits(storedPerSecond,selected){
   const units={'µs':1e-6,ms:1e-3,s:1},factor=(units[selected]||1)*storedPerSecond;
   const clean=value=>String(Number(Number(value).toPrecision(12)));
   return {name:selected,options:Object.keys(units).map(value=>({value,label:value})),
    show:value=>String(value??'').trim()===''||!Number.isFinite(Number(value))?String(value??''):clean(Number(value)/factor),
    store:value=>String(value??'').trim()===''||!Number.isFinite(Number(value))?String(value??''):clean(Number(value)*factor)};
  }
  function timingTablePager(host,{count,page,onPage}){
   if(count<=32)return;
   const footer=dcLayout(host,'dkts-segment-footer');
   // The old Core's content-size minimum wins here; keep it while taking the track's width.
   app.fieldInlineSize(dcSelect(footer,false,String(page),Array.from({length:Math.ceil(count/32)},(_,i)=>({
    value:String(i),label:(i*32+1)+'–'+Math.min(count,(i+1)*32)
   })),value=>onPage(Number(value)),{key:'arb-page',ariaLabel:tr('行范围','Rows'),size:'content'}),'contentFill');
  }
  function createPlanPlot(host,page,title,xTitle,yTitle,getData,displayItems,renderControls){
   const card=units.panel.create(host,{variant:'plot-card',header:false,sizing:'content',className:'dkts-plan-plot-card'});
   ctx.ui.parts.markHeader(card.element,'compact');
   // The Core plot card keeps a 340px minimum: let the plot fill it rather than
   // leave a blank band under the axes.
   if(card.body)units.layout.apply(card.body,{variant:'identity',geometry:{display:'flex',flexDirection:'column',flex:'1 1 auto',minHeight:'0'}});
   const header=units.header.create(card.body,{kind:'plot',variant:'plot',title,actionHost:true});
   const actions=dcLayout(header.actions,'dkts-frame-actions');
   const viewAction=units.action.create(actions,{id:'dkts-plan-display',label:()=>ICON_SPACER,title:tr('显示','View'),menu:true,variant:'quiet',items:displayItems});
   ctx.ui.parts.plotIcon(viewAction,'view');
   const dataAction=units.action.create(actions,{id:'dkts-plan-data',label:()=>ICON_SPACER,title:t('数据'),menu:true,variant:'quiet',items:()=>{
    const rows=getData().rows;
    return [
     {id:'dkts-plan-csv',label:tr('导出计划 CSV','Export plan CSV'),enabled:rows.length>0,
      onInvoke:()=>{
       const columns=Object.keys(rows[0]).map(key=>({name:key,values:rows.map(row=>row[key])}));
       return ctx.io.saveCsv(ctx.io.csv.table({columns,rowCount:rows.length}),'DKTS_plan_'+page.id+'.csv');
      }},
     {id:'dkts-plan-measured',label:tr('打开实测图窗','Open measured plots'),onInvoke:()=>showPageGraphs(page.id)}
    ];
   }});
   ctx.ui.parts.plotIcon(dataAction,'data');
   renderControls?.(card.body);
   const plotHost=dcLayout(card.body,'dkts-plan-plot');
   const view=units.plotView.adopt('dkts-plan-'+page.id,card.element,{
    variant:'complete',title,plot:plotHost,header:header.element,actionsHost:header.actions,
    placements:['home','left','right','bottom','float','global'],stateVersion:'dkts-plan-v1',
    fileStem:'DKTS_plan_'+page.id,images:true,copy:true,csv:false,
    ...(ws.portableLayout?{portableSpec:{layout:ws.portableLayout}}:{})
   });
   // R-20261209-021: a time axis picks ns / µs / ms / s from what is shown; ticks are plain numbers.
   const timeUnit=String(xTitle).match(/\((µs|s)\)$/)?.[1],perSecond=timeUnit==='µs'?1e6:1,time={factor:1};
   let planPlot=null;
   const TIME_UNITS=[[1,'s'],[1e-3,'ms'],[1e-6,'µs'],[1e-9,'ns']];
   function timeAxis(curves){
    const domain=planPlot?.view?.()?.xDomain;
    const xs=Array.isArray(domain)&&domain.every(Number.isFinite)?domain:curves.flatMap(curve=>(curve.points||[]).map(p=>Number(p.x)));
    const max=Math.max(0,...xs.filter(Number.isFinite).map(Math.abs))/perSecond;
    const [seconds,name]=TIME_UNITS.find(([k])=>max>=k*0.9995)||TIME_UNITS.at(-1);
    time.factor=seconds*perSecond;
    if(planPlot?.spec)planPlot.spec.xTitle=String(xTitle).replace(/\((µs|s)\)$/,'('+name+')');
   }
   const timeTick=(value,index,nodes)=>{
    const v=Number(value);if(!Number.isFinite(v))return String(value);if(v===0)return '0';
    const ticks=Array.isArray(nodes)?nodes.map(node=>Number(node?.__data__)).filter(Number.isFinite):[];
    const step=ticks.length>1?Math.abs(ticks[1]-ticks[0])/time.factor:0,x=v/time.factor;
    const digits=step>0?Math.min(12,Math.max(3,Math.floor(Math.log10(Math.abs(x)))-Math.floor(Math.log10(step))+2)):4;
    return String(Number(x.toPrecision(digits)));
   };
   const margin={bottom:PLOT_MARGIN_BOTTOM};
   const plot=units.scientificPlot.create(plotHost,{variant:'curve',source:'dkts-plan-'+page.id,xTitle,yTitle,xTickFormat:spacedXTicks(timeUnit?timeTick:axisSiFormat),yTickFormat:yAxisSiFormat,margin,
    getCurves:()=>{const curves=getData().curves;if(timeUnit)timeAxis(curves);margin.left=yLabelRoom(curves);return curves;},getMarkers:()=>getData().markers,
    ...(renderControls?{legend:{interaction:'none'}}:{}),
    emptyText:()=>tr('无有效方案','No valid plan')});
   planPlot=plot;
   // The first paint ran before the title could follow the chosen unit.
   if(timeUnit){timeAxis(getData().curves);(plot.requestRender||plot.render)?.call(plot,'dkts-time-unit');}
   ws.disposeTimePreview=()=>{plot.dispose?.();view.dispose?.();};
   return plot;
  }
  const emptyPlanPlot=()=>({curves:[],markers:[],rows:[]});
  // R-20261212-012 item 8: lighter, softer segment colours; neighbours stay apart in hue.
  const arbSegmentColors=['#5b8def','#ee8a5f','#3fb39a','#a57fdc','#e27ba6','#86b85a','#d2a54c','#4cb5d3','#e07272','#8792e3'];
  function arbSegmentColor(ordinal){
   return arbSegmentColors[ordinal]||`hsl(${(ordinal*137.508)%360}, 58%, ${ordinal%2?60:66}%)`;
  }
  function timeIcon(host,glyph,label,kind){
   if(!host)return null;
   const icon=units.layout.create(host,{variant:'identity',tagName:'span',className:'dkts-time-icon '+kind});
   if(!icon)return null;
   host.classList?.add('dkts-time-icon-anchor');
   icon.textContent=glyph;
   icon.setAttribute('tabindex','0');
   icon.setAttribute('role',kind==='dkts-time-switch'?'button':'img');
   icon.setAttribute('aria-label',label);
   return icon;
  }
  function closeTimeTimingTip(){
   const tip=ws.timeTimingTip;
   ws.timeTimingTip=null;
   tip?.popover.close();
  }
  function bindTimeTip(icon,label,text,draw){
   if(!icon)return;
   icon.setAttribute('aria-description',text);
   const show=()=>{
    if(ws.timeTimingTip?.anchor===icon)return;
    closeTimeTimingTip();
    const popover=popoverWithBody(null,{variant:'picker',anchor:icon,placement:'bottom-start',offset:4,
     className:'dkts-smu-timing-popover'+(draw?'':' dkts-short-time-tip'),title:label,header:Boolean(draw),
     role:'tooltip',ariaLabel:label,close:false,dismissOnOutside:true,
     onClose:()=>{if(ws.timeTimingTip?.popover===popover)ws.timeTimingTip=null;}},draw?{padding:'10px',display:'grid',gap:'8px'}:undefined);
    ws.timeTimingTip={anchor:icon,popover};
    draw?.(popover.body);
    units.note.create(popover.body,{variant:'meta',text});
    popover.reposition?.();
   };
   for(const start of ['mouseenter','focus'])icon.addEventListener?.(start,show);
   for(const end of ['mouseleave','blur'])icon.addEventListener?.(end,()=>{if(ws.timeTimingTip?.anchor===icon)closeTimeTimingTip();});
   icon.addEventListener?.('keydown',event=>{if(event.key==='Escape')closeTimeTimingTip();});
  }
  // R-20261212-006: help marks use an explicit whitelist for non-obvious domain rules (getx() syntax,
  // dynamic endurance checkpoints, P-E methods, waveform-edited status). Routine field limits go to plan check.
  function timeHelp(host,label,text,essential=false){
   if(!essential)return null;
   const icon=timeIcon(host,'?',tr('说明 · ','Help · ')+label,'dkts-time-help');
   bindTimeTip(icon,label,text);
   return icon;
  }
  // R-20261213-003: Core places the X title at a fixed 10 px from the bottom and keeps d3's ~10 ticks at any
  // width, so on a narrow (tablet) plot the title sits on the tick numbers and the numbers touch. Until Core
  // lays this out itself, keep a taller bottom band (title clear of the ticks, like the Y side) and label only
  // every 2nd / 5th / 10th tick when the numbers would come closer than 8 px. 0 stays labelled.
  function tickLabelWidth(text,fontSize){
   // Generous per-glyph widths (em): a slightly wide guess only costs a little room.
   let em=0;for(const ch of String(text))em+=ch==='.'||ch===','||ch===' '?0.34:ch==='-'||ch==='−'?0.5:/[0-9]/.test(ch)?0.64:0.72;
   return em*fontSize;
  }
  // The Y title sits at a fixed spot left of the axis; widen the left band so the widest Y number
  // (from the same ~10 nice ticks d3 picks, after Core's 6 % padding) keeps 8 px from the title.
  function yLabelRoom(curves){
   const ys=(curves||[]).flatMap(curve=>(curve.points||[]).map(p=>Number(p.y))).filter(Number.isFinite);
   if(!ys.length)return 58;
   let lo=Math.min(...ys),hi=Math.max(...ys);const pad=((hi-lo)||1)*0.06;lo-=pad;hi+=pad;
   const raw=(hi-lo)/10,power=Math.floor(Math.log10(raw)),err=raw/Math.pow(10,power);
   const step=(err>=7.07?10:err>=3.16?5:err>=1.41?2:1)*Math.pow(10,power);
   const ticks=[];for(let v=Math.floor(lo/step)*step,n=0;v<=Math.ceil(hi/step)*step+step/2&&n<40;v+=step,n++)ticks.push(Math.abs(v)<step/1e6?0:Number(v.toPrecision(12)));
   const nodes=ticks.map(v=>({__data__:v}));
   const widest=Math.max(0,...ticks.map((v,i)=>tickLabelWidth(yAxisSiFormat(v,i,nodes),11)));
   return Math.max(58,Math.ceil(26+TICK_GAP+9+widest));
  }
  function spacedXTicks(format){
   let key='',keep=null;
   return function(value,index,nodes){
    if(!Array.isArray(nodes)||nodes.length<3||!Number.isInteger(index))return format(value,index,nodes);
    const xs=nodes.map(node=>Number(/translate\(\s*([-\d.e]+)/.exec(node?.parentNode?.getAttribute?.('transform')||'')?.[1]));
    const values=nodes.map(node=>Number(node?.__data__));
    const next=values.join(',')+'|'+xs.join(',');
    if(next!==key){
     key=next;keep=null;
     if(xs.every(Number.isFinite)){
      const size=parseFloat(window.getComputedStyle?.(nodes[0])?.fontSize)||11;
      const widths=values.map((v,i)=>tickLabelWidth(format(v,i,nodes),size));
      const zero=values.findIndex(v=>v===0),anchor=zero>=0?zero:0;
      for(const stride of [1,2,5,10,20]){
       const shown=values.map((v,i)=>i).filter(i=>Math.abs(i-anchor)%stride===0);
       let ok=true;for(let n=1;n<shown.length&&ok;n++){const a=shown[n-1],b=shown[n];ok=Math.abs(xs[b]-xs[a])-(widths[a]+widths[b])/2>=TICK_GAP;}
       if(ok||stride===20){keep=new Set(shown);break;}
      }
     }
    }
    return !keep||keep.has(index)?format(value,index,nodes):'';
   };
  }
  // Axis ticks: one SI prefix per axis, chosen from the largest tick, so a
  // current axis reads 0, 200n, 400n … instead of 0.0000002, 0.0000004 ….
  function axisSiFormat(value,index,nodes){
   const v=Number(value);if(!Number.isFinite(v))return String(value);
   const ticks=Array.isArray(nodes)&&nodes.length?nodes.map(n=>Number(n?.__data__)).filter(Number.isFinite):[v];
   let max=Math.max(...ticks.map(Math.abs),Math.abs(v));
   if(max===0||v===0)return '0';
   // Log axes span decades: give each tick its own prefix (1p, 1n, 1µ).
   const nonzero=ticks.map(Math.abs).filter(x=>x>0),min=nonzero.length?Math.min(...nonzero):max;
   if(max/min>=1e3)max=Math.abs(v);
   if(max>=0.01&&max<1e4)return String(Number(v.toPrecision(4)));
   const prefixes=[[1e9,'G'],[1e6,'M'],[1e3,'k'],[1e-3,'m'],[1e-6,'µ'],[1e-9,'n'],[1e-12,'p'],[1e-15,'f']];
   const [scale,prefix]=prefixes.find(([k])=>max>=k*0.9995)||prefixes.at(-1);
   return String(Number((v/scale).toPrecision(4)))+prefix;
  }
  // Core plots use d3's ~10 default ticks; on a tablet frame the Y labels
  // overlap. Beyond 7 ticks label every second one, keeping 0 labelled.
  function yAxisSiFormat(value,index,nodes){
   const count=Array.isArray(nodes)?nodes.length:0;
   if(count>7&&Number.isInteger(index)){
    const zero=nodes.findIndex(node=>Number(node?.__data__)===0),anchor=zero>=0?zero:0;
    if(Math.abs(index-anchor)%2===1)return '';
   }
   return axisSiFormat(value,index,nodes);
  }
  // Engineering notation for option labels: 1e-5 → "10 µA", 1000000 → "1 MΩ".
  function formatSi(value,unit=''){
   const n=Number(value);
   if(!Number.isFinite(n))return String(value)+(unit?' '+unit:'');
   if(n===0)return '0'+(unit?' '+unit:'');
   const prefixes=[[1e9,'G'],[1e6,'M'],[1e3,'k'],[1,''],[1e-3,'m'],[1e-6,'µ'],[1e-9,'n'],[1e-12,'p'],[1e-15,'f']];
   const [scale,prefix]=prefixes.find(([s])=>Math.abs(n)>=s*0.9995)||prefixes.at(-1);
   return String(Number((n/scale).toPrecision(4)))+' '+prefix+unit;
  }
  const PMU_LOAD_PRESETS=Object.freeze(['1000000','100000','10000','1000','50']);
  const pmuCustomLoad=new Set();
  // The PMU needs a load reference, but users should pick one rather than type it.
  // Presets cover the usual cases; "Custom" reveals the numeric field.
  function pmuLoadChooser(host,label,value,commit,rerender,makeField,key){
   const current=String(value??'').trim();
   // R-20261212-012 item 9: 自动 measures the load with a 0.05 V probe pulse before the run (not for retention,
   // whose first read is timed from the start).
   const allowAuto=key!=='retention',auto=allowAuto&&current==='auto';
   const isPreset=auto||PMU_LOAD_PRESETS.some(v=>current!==''&&Number(v)===Number(current));
   const custom=pmuCustomLoad.has(key)||(current!==''&&!isPreset);
   const options=[
    ...(current===''&&!custom?[{value:'',label:tr('请选择','Select')}]:[]),
    ...(allowAuto?[{value:'auto',label:tr('自动','Auto')}]:[]),
    {value:'1000000',label:'1 MΩ'},
    ...PMU_LOAD_PRESETS.slice(1).map(v=>({value:v,label:formatSi(v,'Ω')})),
    {value:'custom',label:tr('自定义…','Custom…')}];
   dcSelect(host,label,custom?'custom':auto?'auto':(isPreset?String(Number(current)):''),options,v=>{
    if(v==='custom'){pmuCustomLoad.add(key);rerender();return;}
    pmuCustomLoad.delete(key);commit(v);rerender();
   },{key:'pmu-load-'+key});
   if(custom)makeField(host,tr('自定义负载 (Ω)','Custom load (Ω)'));
  }
  function timeWaitHelp(field,label,text,phases,highlight){
   const icon=timeIcon(field.label,'?',tr('时序示意 · ','Timing diagram · ')+label,'dkts-time-help');
   bindTimeTip(icon,label,text,body=>{
    const diagram=dcLayout(body,'dkts-smu-timing-diagram');
    for(const [index,phase] of phases.entries()){
     const item=dcLayout(diagram,'dkts-smu-timing-phase');
     item.setAttribute('data-dkts-timing-phase',phase.read?'read':'wait');
     if(index===highlight)item.setAttribute('data-dkts-timing-focus','true');
     if(phase.level)item.setAttribute('data-dkts-timing-level','raised');
     dcLayout(item,'dkts-smu-timing-trace').setAttribute('aria-hidden','true');
     units.note.create(item,{variant:'meta',text:phase.label});
     units.note.create(item,{variant:'meta',text:phase.detail()});
    }
   });
  }
  function samplingNumber(value){
   const text=String(value??'').trim();
   const number=/^\+?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(text)?Number(text):NaN;
   return Number.isFinite(number)&&number>0?number:NaN;
  }
  function reciprocal(value,scale){
   const result=scale/samplingNumber(value);
   return Number.isFinite(result)&&result>0?String(result):'';
  }
  // R-20261212-012 item 5: a rate below 1000 reads as a plain number (10); 1000 and up in E form (1E+6).
  function formatSampleRate(value){
   const rate=samplingNumber(value);
   if(!Number.isFinite(rate))return value;
   const exact=Number(rate.toPrecision(12));
   return exact<1000?String(exact):exact.toExponential().toUpperCase();
  }
  function renderSamplingField(host,draft,fields,read,write,{scientificRate=false}={}){
   const showRate=draft.sampleAsRate===true;
   const [label,path]=fields[showRate?1:0];
   const value=read(showRate),format=showRate&&scientificRate;
   // R-20261212-008 item 3: exponents are written with a capital E (1E+7, 1E-7).
   const field=scalarField(host,label,format?formatSampleRate(value):app.controls4200.scientificText(value),next=>write(showRate,next),false,
    {'data-dkts-parameter-path':path},false,true);
   if(format)field.control?.addEventListener?.('blur',()=>field.setValue(formatSampleRate(field.control.value)));
   const title=fields[showRate?0:1][0];
   const trigger=timeIcon(field.label,'⇄',tr('切换到','Switch to ')+title,'dkts-time-switch');
   if(!trigger)return;
   const toggle=()=>{
    draft.sampleAsRate=!showRate;
    const scroll=ws.parameters.scrollTop;
    render();
    ws.parameters.scrollTop=scroll;
    ws.editorRegion.querySelector('.dkts-time-switch')?.focus({preventScroll:true});
   };
   trigger.addEventListener('click',event=>{event.preventDefault();toggle();});
   trigger.addEventListener('keydown',event=>{
    if(event.key==='Enter'||event.key===' '){event.preventDefault();toggle();}
   });
  }
  Object.assign(app,{emptyPlanPlot});
 }
 window.DKDSPluginModules.define('com.dkts.keithley-4200','previewPanel',Object.freeze({attach}),{replace:true});
})();

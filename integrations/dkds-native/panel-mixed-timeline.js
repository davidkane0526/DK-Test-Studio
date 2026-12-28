(()=>{
 'use strict';
 // The pulse timing test while a PMU is in use: one ordinary timing table. The user fills in steps; the ports and
 // model.compileSteps decide which channels run, whether D is read during the pulse and how many parts there are.
 // With SMUs only, the same test is drawn by renderListPulse in panel-time.js.
 const ID='com.dkts.keithley-4200';
 const copy=value=>JSON.parse(JSON.stringify(value));
 function attach({ctx,app,late,ws}){
  const {tr,state,active,scalarField,dcSelect,dcPanel,render,commitTransaction,pulsePort,timingTablePager,rangeChoices,
   createPlanPlot,emptyPlanPlot,terminalColor,stepTable,timingWorkspace,timeUnits,keepTablePlace,saveProject,refreshParameterIssue}=late;
  const {model,units,measurementRuntime,timingDrafts,controls4200}=app;
  const views=new Map();
  const notes=(host,text,variant='meta')=>units.note.create(host,{variant,text});
  const layout=(host,geometry={})=>units.layout.create(host,{variant:'identity',geometry});
  const bar=host=>layout(host,{display:'flex',flexWrap:'wrap',gap:'8px',alignItems:'end'});
  const options=items=>items.map(([value,label])=>({value:String(value),label}));
  Object.assign(app,{renderMixedTiming});
  function renderMixedTiming(host,page){
   if(!model.isMixedTimelineTemplate(model.templateOf(page)))return false;
   let steps=model.stepsOf(page);
   const edited=changes=>{
    if(active()?.id!==page.id)throw Error(tr('测试已变更，请重新编辑。','This test changed. Edit it again.'));
    const next=model.editSteps(state(),changes);
    timingDrafts?.delete?.(page.id);
    return next;
   };
   const edit=changes=>keepTablePlace(()=>commitTransaction(()=>edited(changes)));
   // A value typed into the table is saved at once. Only what follows from it is redrawn, so the cursor stays.
   const type=changes=>{
    try{saveProject(edited(changes));}
    catch(error){ctx.status.set(tr('参数无效：','Invalid value: ')+String(error?.message||error));}
    const saved=active();
    if(saved?.id!==page.id)return;
    // The step that kept the table from running on SMUs only is fixed: the test now is in its SMU form.
    if(saved.kind!==page.kind){keepTablePlace(render);return;}
    page=saved;steps=model.stepsOf(page);solve();refreshParameterIssue?.(page);refresh?.();
   };
   if(!steps){
    const old=dcPanel(host,tr('时序表','Timing table'),'dkts-timing-panel dkts-time-panel');
    notes(old,tr('这个旧测试仍按原来保存的指令运行。要修改，请先转成时序表。转换后请核对每一步。',
     'This older test still runs exactly as saved. Convert it to the timing table to edit it, then check every step.'));
    units.action.create(layout(old,{display:'flex'}),{id:'dkts-steps-convert',label:tr('转成时序表','Convert to timing table'),direct:true,variant:'secondary',
     onInvoke:()=>edit({convert:true})});
    return true;
   }
   const wiring=page.timeline?model.timelineRoute(page):null,route=wiring?wiring.route:'pmu-smu',terminals=model.stepColumns(page);
   const single=!terminals.includes('B'),withSmu=route==='pmu-smu';
   const portOf=key=>page.terminals.find(row=>row.logical===key)?.resource||'—',onPmu=key=>/^PMU/.test(portOf(key));
   let resolved=null,issue=null,refresh=null;
   function solve(){
    const own={...page,timing:{...page.timing,steps}};
    const checked=model.inspectSteps(own);issue=checked.issue;resolved=checked.resolved;
   }
   solve();
   const field=(parent,label,value,change,path)=>scalarField(parent,label,String(value??''),change,false,{'aria-label':label,'data-dkts-parameter-path':path},false,true);
   const cell=(parent,label,value,change,path)=>scalarField(parent,false,String(value??''),change,false,{'aria-label':label,title:label,'data-dkts-parameter-path':path},false,true);
   if(ws.editorSection==='sweep')renderTable();
   else if(ws.editorSection==='target')renderReads();
   else renderPorts();
   return true;

   function schedule(){
    const durations=steps.rows.map(row=>Number(row.durationUs)||0);let at=0;
    const starts=durations.map(us=>{const start=at;at+=us;return start;});
    return {starts,total:at};
   }
   function renderTable(){
    // The time unit is chosen when the test opens and then stays, so numbers do not jump while typing.
    let time=schedule();
    if(!views.has(page.id))views.set(page.id,{unit:time.total>=1e6?'s':time.total>=1000?'ms':'µs'});
    const view=views.get(page.id),remember=patch=>{views.set(page.id,{...view,...patch});keepTablePlace(render);};
    const unit=timeUnits(1e6,view.unit),t=page.timing;
    // R-20261223-002: the table card holds the table only; what applies to the whole run has its own card above.
    const setup=bar(dcPanel(host,tr('输入设置','Input settings'),'dkts-timing-panel dkts-time-panel'));
    const work=timingWorkspace(host);
    const pane=dcPanel(work,tr('时序表','Timing table'),'dkts-timing-panel dkts-time-panel');
    field(setup,controls4200.label('cycles'),steps.loops,value=>type({loops:value}),'steps.loops');
    if(route!=='pmu')field(setup,withSmu?tr('D 采样间隔 (ms)','D sample interval (ms)'):tr('采样间隔 (ms)','Sample interval (ms)'),steps.sampleMs,value=>type({sampleMs:value}),'steps.sampleMs').control?.setAttribute?.('placeholder',tr('每步一次','Once a step'));
    dcSelect(setup,tr('时间单位','Time unit'),unit.name,unit.options,value=>remember({unit:value}),{key:'steps-unit',size:'content'});
    const columns=terminals.map(key=>({key,label:key+' · '+(page.timeline||key==='D'?portOf(key):pulsePort(page,key==='G'?t:{...t,...t.arbPartner}).resource||'—')+' (V)'}));
    const replaced=(index,patch)=>({rows:steps.rows.map((row,i)=>i===index?{...copy(row),...patch}:row)});
    const pageIndex=Math.max(0,Math.min(Math.ceil(steps.rows.length/32)-1,view.page||0)),startText=()=>time.starts.map(us=>unit.show(Number(us.toFixed(4))));
    const starts=startText();
    const table=stepTable(pane,{id:'steps',label:tr('时序表','Timing table'),unit,columns,signals:model.readChoices(columns.map(({key})=>key)),page:pageIndex,field:cell,
     rows:steps.rows.map((row,i)=>({start:starts[i],duration:unit.show(row.durationUs),levels:row,read:row.read,
      durationPath:'steps.rows.'+i+'.durationUs',levelPaths:Object.fromEntries(columns.map(({key})=>[key,'steps.rows.'+i+'.'+key])),readPath:'steps.rows.'+i+'.read'})),
     onDuration:(i,value)=>type(replaced(i,{durationUs:unit.store(value)})),onLevel:(i,key,value)=>type(replaced(i,{[key]:value})),
     onRead:(i,read)=>type(replaced(i,{read})),
     onAdd:i=>edit({rows:[...steps.rows.slice(0,i+1),copy(steps.rows[i]),...steps.rows.slice(i+1)]}),
     onRemove:i=>edit({rows:steps.rows.filter((_,j)=>j!==i)})});
    timingTablePager(pane,{count:steps.rows.length,page:pageIndex,onPage:value=>remember({page:value})});
    const follows=layout(pane,{display:'grid',gap:'4px'});
    const plot=renderPreview(work,()=>time);
    refresh=()=>{time=schedule();table.refresh(startText());renderPlan(follows);plot?.requestRender?.('steps');};
    renderPlan(follows);
   }
   function renderPlan(follows){
    follows?.replaceChildren?.();
    if(issue)notes(follows,issue.message,'warning');
    else for(const line of planLines(resolved))notes(follows,line);
    if(resolved?.stepPlan.during){
     let wiring='';
     dcSelect(follows,tr('D 直连 SMU，仪器只由 DKTS 控制','D is a direct SMU and only DKTS controls the instrument'),measurementRuntime.corunTopologyConfirmed(resolved)?'yes':'no',
      options([['no',tr('未确认，运行前请确认','Not confirmed; confirm before a run')],['yes',tr('已确认','Confirmed')]]),value=>{
       try{if(value==='yes')measurementRuntime.confirmCorunTopology(resolved);else measurementRuntime.clearCorunTopology();}
       catch(error){wiring=String(error?.message||error);}
       renderPlan(follows);if(wiring)notes(follows,wiring,'warning');
      },{key:'steps-wiring',size:'content'});
    }
    if(withSmu&&single)notes(follows,tr('B 没有分配 PMU，本测试只用 G 一路。要让 B 也加脉冲，请在上方给它分配同卡的另一路。','B has no PMU channel, so only G is pulsed. Map B above to the other channel of the same card to pulse it too.'));
   }

   // What the software will do, in one or two plain sentences. Read-only: it follows from the signals chosen.
   function planLines(next){
    const plan=next.stepPlan;
    if(plan.route==='pmu')return pairLines(plan);
    const list=reads=>[...new Set(reads.map(read=>read.index+1))].join('、');
    const on=plan.reads.filter(read=>read.wanted&&read.gateOn),off=plan.reads.filter(read=>read.wanted&&!read.gateOn),lines=[];
    if(on.length)lines.push(tr('第 '+list(on)+' 步：计划在脉冲中读 D。','Step '+list(on)+': D readings scheduled during the pulse.'));
    if(off.length)lines.push(plan.during?tr('第 '+list(off)+' 步：G、B 为 0 V 时读 D。','Step '+list(off)+': D is read with G and B at 0 V.'):
     tr('第 '+list(off)+' 步：'+(plan.single?'G':'G、B')+' 的输出已关再读 D，读到的是脉冲留下的状态。','Step '+list(off)+': D is read after the '+(plan.single?'G output is':'G and B outputs are')+' off, so it is the state the pulse left.'));
    if(plan.during)lines.push(tr('PMU 与 SMU 独立计时，SMU 依序读取 I/V，波形结束后返回数据。','PMU and SMU use separate clocks. SMU reads I/V in sequence; data return after the waveform ends.'));
    if(plan.extraReads)lines.push(tr('仪器按固定间隔读，会在没选 D 的步里多读 '+plan.extraReads+' 次 D，也会存下来。','The instrument reads at a fixed interval, so '+plan.extraReads+' extra D reads fall in steps without D and are saved too.'));
    const parts=plan.bursts?.length||0;
    if(parts>1||parts&&plan.reads.length)lines.push(tr('软件会分 '+(parts+plan.bursts.filter(burst=>burst.read).length)+' 段依次执行，段与段之间有切换时间，表中的起始时间是计划值。',
     'The software runs this as '+(parts+plan.bursts.filter(burst=>burst.read).length)+' parts in turn. Switching between parts takes time, so the start times are planned values.'));
    // I and V of a terminal are measured together, so steps cannot differ in what they keep of it.
    const kept=plan.signals||[],partial=steps.rows.some(row=>['G','B','D'].some(key=>{const own=model.readSignals(row.read,[key]).length;return own&&own<kept.filter(name=>name[1]===key.toLowerCase()).length;}));
    if(plan.during&&kept.some(name=>!kept.includes((name[0]==='I'?'V':'I')+name[1])))lines.push(tr('脉冲中读 D 时，每一端的电流和电压都会存下来。','When D is read during a pulse, both current and voltage of every terminal are saved.'));
    else if(partial)lines.push(tr('同一端在各步选的信号会合在一起存。','The signals chosen for one terminal in different steps are saved together.'));
    if(plan.averaged)lines.push(tr('步与步的长短差太多，G、B 每步只存一个平均值。','The steps differ too much in length, so G and B keep one mean value a step.'));
    return lines;
   }

   function pairLines(plan){
    const lines=[tr(terminals.join('、')+' 都由 PMU 输出和采集，整张表是一条波形，每一步都能读。',
     terminals.join(' and ')+(terminals.length>1?' are':' is')+' driven and read by the PMU. The whole table is one waveform, and any step can be read.')];
    if(plan.averaged)lines.push(tr('步与步的长短差太多，每步只存一个平均值。','The steps differ too much in length, so one mean value a step is kept.'));
    return lines;
   }

   function renderPreview(work,time){
    const data=()=>{
     const made=emptyPlanPlot(),edge=resolved?.stepPlan.edgeUs||0,{starts,total}=time(),rows=steps.rows;
     for(const key of terminals){
      const sharp=!onPmu(key);
      const points=[];let previous=0;
      rows.forEach((row,i)=>{
       const level=Number(row[key]),end=starts[i]+(Number(row.durationUs)||0);
       if(!Number.isFinite(level))return;
       points.push({x:starts[i],y:sharp?level:previous},{x:Math.min(end,starts[i]+(sharp||level===previous?0:edge)),y:level},{x:end,y:level});
       if(!sharp&&model.readsTerminal(row.read,key))made.curves.push({id:'read-'+key+'-'+i,label:tr('采集','Read'),color:terminalColor(key),opacity:.3,strokeWidth:7,legend:false,points:[{x:starts[i],y:level},{x:end,y:level}]});
       made.rows.push({source:'planned',terminal:key,step:i+1,start_us:starts[i],end_us:end,level_V:level,read:model.readSignals(row.read,[key]).join(' ')});
       previous=level;
      });
      made.curves.push({id:key,label:key,color:terminalColor(key),strokeWidth:key==='G'?3:2,points});
     }
     for(const [i,read] of (resolved?.stepPlan.reads||[]).slice(0,256).entries())if(read.atUs<=total+1e-6)
      made.markers.push({id:'d-read-'+i,curveId:'D',locked:true,x:read.atUs,y:Number(rows[read.index].D),color:terminalColor('D')});
     return made;
    };
    const side=units.layout.create(work,{variant:'stack-compact',geometry:{alignSelf:'start'}});
    const plot=createPlanPlot(side,page,tr('时序预览','Timing preview'),tr('时间 (µs)','Time (µs)'),tr('计划偏置 (V)','Planned bias (V)'),data,()=>[]);
    notes(side,withSmu?tr('圆点是 D 的读数，粗线是 G、B 的采集。画的是一轮。','Dots are D reads and thick lines are G and B reads. One cycle is drawn.'):
     tr('粗线是采集的部分。画的是一轮。','Thick lines are the parts that are read. One cycle is drawn.'));
    return plot;
   }

   function renderReads(){
    const pane=dcPanel(host,tr('采集方式','How to read'),'dkts-timing-panel dkts-time-panel'),fields=bar(pane);
    dcSelect(fields,withSmu?tr('G、B 保存','Keep for G and B'):tr('保存','Keep'),steps.acquire,options([['auto',tr('自动','Automatic')],['waveform',tr('整段波形','Whole waveform')],['spot',tr('每步一个平均值','One mean value a step')]]),
     value=>edit({acquire:value}),{key:'steps-acquire',path:'steps.acquire'});
    if(withSmu)dcSelect(fields,tr('D 采集','Read D'),steps.readLoops,options([['all',tr('每一轮','Every cycle')],['last',tr('只在最后一轮','Last cycle only')]]),
     value=>edit({readLoops:value}),{key:'steps-read-loops',path:'steps.readLoops'});
    field(fields,tr('PMU 采样率 (点/秒)','PMU sample rate (samples/s)'),steps.rateHz,value=>type({rateHz:value}),'steps.rateHz').control?.setAttribute?.('placeholder',resolved?tr('自动 ','Auto ')+resolved.timing.rateHz:tr('自动','Automatic'));
    if(withSmu)field(fields,tr('脉冲中读 D 的积分时间 (PLC)','D integration during a pulse (PLC)'),steps.plc,value=>type({plc:value}),'steps.plc');
    notes(pane,withSmu?tr('在时序表的「采集」里选每一步要采的信号。D 的读数时间和 PMU 分开记录。','Choose the signals of each step in the Read column. D readings keep their own time, separate from the PMU.'):
     tr('在时序表的「采集」里选每一步要采的信号。','Choose the signals of each step in the Read column of the timing table.'));
    warn(pane);
   }

   function warn(pane){
    const box=layout(pane,{display:'grid'});
    refresh=()=>{box?.replaceChildren?.();if(issue)notes(box,issue.message,'warning');};
    refresh();
   }
   function renderPorts(){
    const t=page.timing,rows=steps.rows;
    const ports=dcPanel(host,tr('端口与量程','Ports and ranges'),'dkts-timing-panel dkts-time-panel');
    const lanes=terminals.filter(key=>page.timeline?onPmu(key):key!=='D');
    // The first PMU terminal of the table has the main channel settings, the second one the partner settings.
    for(const [index,key] of lanes.entries()){
     const config=index?t.arbPartner:t,rangeKey=index?'bodyRangeV':'rangeV';
     if(!config)continue;
     const lane=layout(ports,{display:'flex',alignItems:'start',flexWrap:'wrap',gap:'8px'}),port=pulsePort(page,{...t,...config,terminal:key});
     const set=(name,value)=>edit({timing:!index?{[name]:value}:{arbPartner:{[name]:value}}});
     notes(lane,key+' · '+(port.resource||'—'));
     dcSelect(lane,controls4200.label('voltageRange'),String(steps[rangeKey]),[{value:'auto',label:tr('自动','Automatic')},...controls4200.pmuVoltageRangeOptions()],
      value=>edit({[rangeKey]:value}),{key:'steps-v-range-'+key,path:'steps.'+rangeKey});
     dcSelect(lane,controls4200.label('currentRange'),String(config.currentRangeA),controls4200.pmuCurrentRangeOptions({...t,...config},port),
      value=>set('currentRangeA',value),{key:'steps-i-range-'+key});
     controls4200.pmuLoad(lane,config.loadOhms,value=>set('loadOhms',value),render,(target,label)=>field(target,label,config.loadOhms,value=>type({timing:!index?{loadOhms:value}:{arbPartner:{loadOhms:value}}})),'steps-load-'+key);
    }
    const auto=resolved?.stepPlan.edgeUs;
    if(lanes.length)field(bar(ports),tr('边沿 (µs)','Edge (µs)'),steps.edgeUs,value=>type({edgeUs:value}),'steps.edgeUs').control?.setAttribute?.('placeholder',tr('自动','Auto')+(auto?' '+auto:''));
    if(!withSmu){warn(ports);return;}
    const drain=dcPanel(host,tr('D · SMU 读数与保护','D · SMU readout and protection'),'dkts-timing-panel dkts-time-panel'),limits=bar(drain);
    field(limits,tr('限流 (A)','Current limit (A)'),t.sequenceDrainBias.complianceA,value=>type({timing:{sequenceDrainBias:{complianceA:value}}}),'sequenceDrainBias.complianceA');
    const resource=page.terminals.find(row=>row.logical==='D')?.resource,peak=Math.max(0,...rows.map(row=>Math.abs(Number(row.D)||0)));
    const ranges=rangeChoices(measurementRuntime.drainFixedCurrentRanges(resource,String(peak),t.sequenceDrainBias.complianceA),steps.drainRangeA);
    dcSelect(limits,tr('SMU 电流量程','SMU current range'),steps.drainRangeA,ranges.choices,value=>edit({drainRangeA:value}),{key:'steps-drain-range',path:'steps.drainRangeA',help:ranges.help});
    warn(drain);
   }
  }
 }
 window.DKDSPluginModules.define(ID,'mixedTimelinePanel',Object.freeze({attach}),{replace:true});
})();

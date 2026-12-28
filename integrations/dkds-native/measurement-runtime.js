(() => {
 'use strict';
 const OWNER='com.dkts.keithley-4200';
 const SMU_INTEGRATION=Object.freeze({short:'IT1',medium:'IT2',long:'IT3'});
 const ROLE_BY_LOGICAL=Object.freeze({S:'source',D:'drain',G:'gate'});
 const text=value=>String(value??'').trim();
 // R-20261210-020: start+i*step leaves float residue (2.3−23·0.1 = −4.44e-16); toPrecision keeps it.
 const gridLevel=(value,step)=>Math.abs(value)<=Math.abs(step)*1e-9?0:Number(Number(value).toPrecision(12));
 const finite=(value,label)=>{
  if(value===undefined||value===null||text(value)==='')throw Error(label+' 不能为空');
  const number=Number(value);
  if(!Number.isFinite(number))throw Error(label+' 必须是有限数值');
  return number;
 };
 function axisSegments(rows,label){
  if(!Array.isArray(rows)||!rows.length)throw Error(label+' 至少需要一个扫描段');
  return rows.map((row,index)=>({
   startV:finite(row.start,label+' 第 '+(index+1)+' 段起点'),
   stopV:finite(row.stop,label+' 第 '+(index+1)+' 段终点'),
   stepV:finite(row.step,label+' 第 '+(index+1)+' 段步长'),
   rangeA:text(row.range||'auto')||'auto',
   delayMs:finite(row.delayMs,label+' 第 '+(index+1)+' 段点间延迟')
  }));
 }
function pageToRetentionProgram(page,model,globalIntegration,pulseResource){
 const settings=page.timing,summary=model.timedSummary('retention',settings);
 const ports=Object.fromEntries(page.terminals.map(term=>[term.logical,term.resource]));
 if(settings.terminal!=='D'||ports.S!=='GNDU')throw Error('保持特性使用 D 读出和 S 接 GNDU');
 if(['conditionV','conditionS','holdV'].some(key=>Number(settings[key])!==0))
  throw Error('请清除旧版初始或保持偏置。此测试读取已有阻态');
 if(summary.instrument==='pmu'){
  const resource=pulseResource||ports.D;
  if(!/^PMU[1-9]-[12]$/.test(resource))throw Error('请将 D 分配到已核验的 PMU 通道');
  return {executionMode:'pulse',pageKind:'retention',resource,wiringConfirmed:true,retentionPlan:summary,
   settings:{testMode:'sequence',terminal:'D',channel:resource.at(-1),rangeV:settings.rangeV,loadOhms:settings.loadOhms,
    currentRangeA:settings.currentRangeA,rateHz:String(summary.rateHz),mode:'waveform'}};
 }
 if(!/^SMU[1-8]$/.test(ports.D))throw Error('请将 D 分配到已核验的 SMU');
 const synthetic={
  ...page,kind:'time',
  terminals:page.terminals.map(term=>term.logical==='D'?{...term,rangeMode:'auto',complianceMode:'custom',compliance:String(summary.complianceA)}:
   term.logical==='S'?term:{...term,resource:'None'})
 };
 const time=model.validate(model.initial()).pages.find(row=>row.kind==='time').timing;
 synthetic.timing={...time,mode:'native-fixed',reference:'S',
  segments:[{...time.segments[0],bias:{...time.segments[0].bias,D:String(summary.readV)}}],
  events:[{...time.events[0],startS:String(summary.readSettleS),intervalS:'0',points:'1'}]};
 if(summary.instrument==='smu'&&summary.sourceMode==='current'){
  synthetic.timing.sourceModes={...time.sourceModes,D:'current'};
  synthetic.timing.voltageLimitsV={...time.voltageLimitsV,D:String(summary.complianceV)};
  synthetic.timing.segments[0].currentBias={...time.segments[0].currentBias,D:String(summary.readA)};
 }
 const input=pageToBasicProgram(synthetic,model,globalIntegration,null,SYNTHETIC_RETENTION_TIME);
 if(summary.instrument==='smu')return {...input,pageKind:'retention',requestedOutputs:['Vd','Id'],retentionPlan:summary,
  retentionRangeA:settings.smuRangeA||'auto'};
 // R-20261211-019: 不断电 keeps the read bias on the whole time (point by point: DV once, TI at each planned
 // time); 断电 (default) turns the output off between reads, one instrument test per read.
 if(summary.hold==='on'){
  const schedule=summary.schedule;
  return {...input,pageKind:'retention',executionMode:'user',requestedOutputs:['Vd','Id'],
   timeProgram:{...input.timeProgram,durationS:schedule.at(-1),cycles:1,startS:schedule[0],intervalS:0,count:schedule.length,
    windowS:Math.max(1,Math.min(10,schedule[0])),schedule:schedule.slice(),retention:true},
   sweepProgram:{...input.sweepProgram,xSweep:{...input.sweepProgram.xSweep,repeats:schedule.length}}};
 }
 return {...input,pageKind:'retention',requestedOutputs:['Vd','Id'],retentionSchedule:summary.schedule};
}
const SYNTHETIC_RETENTION_TIME=Symbol('synthetic-retention-time');
function pageToBasicProgram(page, model, globalIntegration='medium', preampFor, compatibility){
 const preserved=compatibility!==SYNTHETIC_RETENTION_TIME;
 const issue=preserved?model.legacyPlanIssue?.(page):null;
 if(issue)throw Object.assign(Error(issue.message),{field:issue.field});
 const check=(x,m)=>{if(!x)throw Error(m);};
 const n=(x,label)=>{check(x!==null&&x!==undefined&&String(x).trim()!==''&&Number.isFinite(Number(x)),label+' 数值无效');return Number(x);};
 const roles={D:'drain',G:'gate',S:'source',B:'body'},ports=Object.fromEntries(page.terminals.map(t=>[t.logical,t]));
 if(page.template==='smu-list-pulse')check(page.kind==='time','多 SMU 主从列表脉冲必须是时间测试');
 if(page.template==='smu-list-pulse'&&page.timing?.listTable===true)page={...page,timing:model.smuListTiming(page)};
 const listPulse=page.template==='smu-list-pulse'?model.smuListPulseSelection(page.timing,page):null;
 check(listPulse||page.timing?.listEngine===undefined,'列表引擎只能用于多 SMU 主从列表脉冲');
 if(listPulse)for(const key of Object.keys(roles))if(!listPulse.terminals.includes(key)&&ports[key]?.resource!=='GNDU')
  ports[key]={...ports[key],resource:'None'};
 if(page.kind==='dc')ports.B={...ports.B,resource:page.dc.bodyResource};
 else if(page.kind==='time'&&(page.timing.mode!==model.SMU_TIMED_MODE||!model.smuTimedTerminals(page.timing,page).includes('B')))ports.B={...ports.B,resource:'None'};
 const terminals=Object.fromEntries(Object.entries(roles).map(([k,r])=>[r,ports[k]?.resource||'None']));
 const active=Object.keys(roles).filter(k=>/^SMU[1-8]$/.test(ports[k]?.resource||''));
 check(Object.keys(roles).every(k=>['None','GNDU'].includes(ports[k]?.resource)||active.includes(k)),'基础执行仅支持 SMU1–8、GNDU 或 None');
 check(listPulse||active.includes('D'),'请将漏极映射到 SMU');
 check(new Set(active.map(k=>ports[k].resource)).size===active.length,'端口重复');
 const fixedVoltages={},fixedCurrents={},sourceModes={},portSettings={},disabled={enabled:false,terminal:'gate'};
 const segment=(startV,stopV,stepV,rangeA='auto',delayMs=0)=>({startV,stopV,stepV,rangeA,delayMs});
 const axis=(terminal,segments,repeats=1)=>({terminal,segments,repeats,delayMs:0});
 if(page.kind==='dc'){
  const dc=page.dc,info=model.dcSummary(page,dc);
  check(['optimized','point-by-point'].includes(dc.preset),'未知 DC 执行模式');
  // R-20261211-012: point by point drives and reads B like the other SMUs (the executor loops over every active role).
  // R-20261209-004: the default plot uses Outputs against the programmed Xsweep, so only a target the
  // user wrote (formula, X, Y or H) adds signals to read.
  const customTarget=['formula','x','y','h'].some(key=>String(dc.target?.[key]||'').trim());
  const plot=model.dcTargetColumns(page,dc),plotSignals=customTarget?plot.rawSignals.filter(s=>s!=='Time'):[];
  const hold=dc.strategy.hold.trim()?n(dc.strategy.hold,'Hold'):0;
  check(hold>=0&&hold<=655.3,'HT 允许 0–655.3 s');
  check(dc.preset==='optimized'||hold===0,'逐点模式 Hold 尚未接入');
  const speed=dc.strategy.integrationPreset??(text(dc.strategy.integration)?'legacy':'normal');
  const integration=dc.strategy.mode==='global'?SMU_INTEGRATION[globalIntegration]:{fast:'IT1',normal:'IT2',quiet:'IT3'}[speed];
  check(integration,'旧积分秒数未确认电源频率，请重新选择测量速度');
  const delay=dc.strategy.mode==='local'&&dc.strategy.delay.trim()?n(dc.strategy.delay,'Delay')*1000:0;
  check(dc.reference==='GND'||ports[dc.reference]?.resource==='GNDU','仅支持接地参考');
  const vars=Object.fromEntries(page.variables.map(v=>[v.name,Number(v.value)])),v=x=>model.dcExpression(x,vars,dc.polarity);
  const axes={},generators={},generatorFormulas={},segmentCounts={};
  for(const k of active){
   const row=dc.terminals[k],r=roles[k];
   segmentCounts[row.role]=row.segments.length;
   const current=row.mode==='current';
   check(!current||dc.preset==='optimized','电流源请使用 Optimized 扫描');
   sourceModes[r]=row.mode;
   check(row.ref==='GND'||ports[row.ref]?.resource==='GNDU','仅支持接地参考：'+k);
   // U1 (R-20261208-011): Optimized hides the segment range; a fixed range left over from Point By Point
   // must not silently block the run. Optimized uses Auto plus the visible minimum current range.
   // R-20261209-025: Point By Point gives each sweep segment its own measurement range; with mixed
   // ranges the port itself stays Auto and each point carries its segment's range.
   const segRange=s=>dc.preset==='optimized'?'auto':s.range;
   const mixed=new Set(row.segments.map(segRange)).size>1;
   const range=mixed?'auto':segRange(row.segments[0]);
   const floor=!current&&dc.preset==='optimized'&&row.minimumRangeA!=='auto'?row.minimumRangeA:null;
   portSettings[r]={rangeMode:range!=='auto'?'fixed':floor?'limited-auto':'auto',
    rangeA:range!=='auto'?range:floor||'1e-6',complianceMode:'custom',
    ...(current?{complianceV:n(row.limitV,k+' 限压')}:{complianceA:n(row.limitI,k+' 限流')})};
   if(row.role==='CONDITION'){const s=row.segments[0];if(s.method==='generator'){generatorFormulas[r]=s.formula;}else{check(s.method==='constant','未知 Condition 模式');(current?fixedCurrents:fixedVoltages)[r]=v(s.value);}continue;}
   const segs=[];
   let segmentRangeA=range;
   const make=(a,b,c)=>current?{startA:a,stopA:b,stepA:c,rangeA:segmentRangeA,delayMs:delay}:segment(a,b,c,segmentRangeA,delay);
   for(const s of row.segments){
    segmentRangeA=segRange(s);
    if(s.method==='step')segs.push(make(v(s.start),v(s.stop),v(s.step)));
    else if(s.method==='points')segs.push(make(v(s.start),v(s.stop),(v(s.stop)-v(s.start))/(v(s.points)-1)));
    else if(s.method==='log'){
     check(dc.preset==='optimized'&&row.role==='X','对数扫描请使用 Optimized 的 Xsweep');
     const a=v(s.start),b=v(s.stop),count=v(s.points);check(Number.isInteger(count)&&count>=2&&count<=4096&&a*b>0,'对数扫描参数无效');
     for(let i=0;i<count;i++){const level=i===0?a:i===count-1?b:Math.sign(a)*Math.exp(Math.log(Math.abs(a))+(Math.log(Math.abs(b))-Math.log(Math.abs(a)))*i/(count-1));segs.push(make(level,level,0));}
    }
    else if(s.method==='list')for(const x of s.list.split(/[,\n]/).map(v))segs.push(make(x,x,0));
    else throw Error('扫描方式尚未接入：'+s.method);
   }
   check(segs.length<=4096,'单轴最多 4096 个编译段');
   // DC strategy Delay is shared, not an independent VAR2 step delay.
   axes[row.role]=axis(r,dc.preset==='optimized'&&row.role==='P'?segs.map(s=>({...s,delayMs:0})):segs);
  }
  check(axes.X,'缺少 Xsweep');
  // R-20261209-004/006: dual sweep on Xsweep and on Psweep. KXCI has no dual flag: the levels run to the end
  // and back, the turning point once. Optimized with a Psweep then runs as one native list (as Generator does).
  // R-20261209-027: only a single-segment axis runs both ways; with more segments the box is ignored.
  // R-20261210-007: 'bipolar' adds e→−e and −e→s to a single segment s→e.
  const turns=value=>['forward-reverse','bipolar'].includes(value);
  const dualX=turns(dc.strategy.direction)&&segmentCounts.X===1,
   dualP=!!axes.P&&turns(dc.strategy.directionP)&&segmentCounts.P===1;
  const roundTrip=(a,direction)=>{
   const current=sourceModes[a.terminal]==='current',levels=[];
   for(const seg of a.segments){const lo=current?seg.startA:seg.startV,hi=current?seg.stopA:seg.stopV,d=current?seg.stepA:seg.stepV;const count=lo===hi?1:Math.round((hi-lo)/d)+1;check(Number.isSafeInteger(count)&&count>=1&&count<=4096&&(count===1||Math.abs(lo+(count-1)*d-hi)<=Math.max(1e-15,Math.abs(d)*1e-8)),'双向扫描起止值与步长不匹配');for(let i=0;i<count;i++)levels.push({...seg,value:i===count-1?hi:gridLevel(lo+i*d,d)});check(levels.length<=4096,'扫描点数超出单轴容量');}
   let ordered=[...levels,...levels.slice(0,-1).reverse()];
   if(direction==='bipolar'){
    const first=levels[0],last=levels.at(-1),step=levels.length>1?Math.abs(levels[1].value-first.value):0,legs=[];
    // Mirror about zero: last → −last, then −last → first; each leg on the same step grid.
    const leg=(from,to)=>{
     if(Math.abs(to-from)<=Math.max(1e-15,step*1e-9))return;
     const count=Math.round(Math.abs(to-from)/step);
     check(step>0&&count>=1&&Math.abs(count*step-Math.abs(to-from))<=Math.max(1e-15,step*1e-8),'正负循环的起止值与步长不匹配');
     for(let i=1;i<=count;i++)legs.push({...last,value:i===count?to:gridLevel(from+Math.sign(to-from)*i*step,step)});
    };
    leg(last.value,-last.value);leg(-last.value,first.value);
    ordered=[...levels,...legs];
   }
   check(ordered.length<=4096,'往返扫描最多 4096 点');
   return {...a,segments:ordered.map(({value,rangeA,delayMs})=>current?{startA:value,stopA:value,stepA:0,rangeA,delayMs}:segment(value,value,0,rangeA,delayMs))};
  };
  if(dualX)axes.X=roundTrip(axes.X,dc.strategy.direction);
  if(dualP)axes.P=roundTrip(axes.P,dc.strategy.directionP);
  const followers={};let dcList=null;
  const hasGenerator=Object.keys(generatorFormulas).length>0;
  if(hasGenerator||(dc.preset==='optimized'&&axes.P&&(dualX||dualP))){
   const x=axes.X,p=axes.P,mode=sourceModes[x.terminal],seg=x.segments[0],current=mode==='current';
   const linear=x.segments.length===1&&((current?seg.stopA:seg.stopV)!==(current?seg.startA:seg.startV))&&Math.abs((current?seg.stopA-seg.startA:seg.stopV-seg.startV)/(current?seg.stepA:seg.stepV))+1<=1024&&(!current&&[seg.startV,seg.stopV,seg.stepV].every(z=>z===0||Math.abs(z)>=.001));
   // R-20261211-012: point by point sets the follower itself at each point, so any X axis works there.
   const userMode=dc.preset!=='optimized';
   // VAR2 supports one linear outer segment only. If the user selected an
   // explicit or multi-segment Psweep, even an affine/constant Generator
   // must follow the same indexed master/follower lists as getp().
   let affine=(userMode||(linear&&(!p||p.segments.length===1)))&&hasGenerator&&!dualP;for(const [role,formula] of Object.entries(generatorFormulas)){try{if(sourceModes[role]!=='voltage')throw Error('current generator');generators[role]=model.dcAffine(formula,vars,dc.polarity);}catch{affine=false;}}
   // R-20261211-019: point by point sets each follower itself, so a function of getx() (sin(), pow()...)
   // works there too: the level for every X (and P) point is worked out here and looked up at that point.
   if(userMode&&hasGenerator&&!affine){
    check(!dualP,'逐点模式的 Generator 不能与双向 Psweep 同用');
    check(Object.keys(generatorFormulas).every(role=>sourceModes[role]==='voltage')&&sourceModes[x.terminal]==='voltage','逐点模式的 Generator 需要电压源');
    const levelsOf=a=>a.segments.flatMap(s=>{const count=s.startV===s.stopV?1:Math.round((s.stopV-s.startV)/s.stepV)+1;
     check(Number.isSafeInteger(count)&&count>=1&&count<=4096,'Generator 轴参数无效');
     return Array.from({length:count},(_,i)=>i===count-1?s.stopV:gridLevel(s.startV+i*s.stepV,s.stepV));});
    const xs=levelsOf(x),ps=p?levelsOf(p):[null];
    check(xs.length*ps.length<=16384,'Generator 函数最多 16384 个点');
    for(const [role,formula] of Object.entries(generatorFormulas)){
     const evaluate=model.generatorEvaluator(formula,vars,dc.polarity,!!p);
     // 7 significant digits: a 1 µV step at 1 V, and every level fits the 12-character KXCI number.
     generators[role]={table:ps.flatMap(pv=>xs.map(xv=>[xv,pv,Number(evaluate(xv,pv).toPrecision(7))]))};
    }
    affine=true;
   }
   if(!affine){for(const role of Object.keys(generators))delete generators[role];
    const expand=a=>{const cur=sourceModes[a.terminal]==='current',values=[];for(const s of a.segments){const [lo,hi,step]=cur?[s.startA,s.stopA,s.stepA]:[s.startV,s.stopV,s.stepV];const count=lo===hi?1:Math.round((hi-lo)/step)+1;check(Number.isSafeInteger(count)&&count>=1&&count<=4096&&(count===1||Math.abs(lo+(count-1)*step-hi)<=Math.max(1e-15,Math.abs(step)*1e-8)),'Generator 列表轴参数无效');check(values.length+count<=4096,'Generator 列表超过 4096 点');for(let i=0;i<count;i++)values.push(i===count-1?hi:gridLevel(lo+i*step,step));}return values;};
    const xs=expand(x),ps=p?expand(p):[null];check(xs.length*ps.length<=4096,'Generator 单次列表最多 4096 点');
    const master=[],pLevels=[],evals=Object.fromEntries(Object.entries(generatorFormulas).map(([role,expr])=>[role,model.generatorEvaluator(expr,vars,dc.polarity,!!p)]));for(const role of Object.keys(evals))followers[role]=[];if(p)followers[p.terminal]=[];
    for(const pv of ps)for(const xv of xs){master.push(xv);if(p){followers[p.terminal].push(pv);pLevels.push(pv);}for(const [role,evalFn] of Object.entries(evals))followers[role].push(Number(evalFn(xv,pv).toPrecision(7)));}
    dcList={xCount:xs.length,pRole:p?.terminal||null,pMode:p?sourceModes[p.terminal]:null,pValues:pLevels};
    const range=x.segments[0].rangeA;axes.X={...x,segments:master.map(z=>current?{startA:z,stopA:z,stepA:0,rangeA:range,delayMs:delay}:segment(z,z,0,range,delay))};delete axes.P;
   }
  }
  return {kind:'iv',pageKind:'dc',executionMode:dc.preset==='optimized'?'system':'user',stopOnCompliance:dc.strategy.onLimit==='stop',markCompliance:dc.strategy.markCompliance===true,systemHoldS:hold,systemIntegration:integration,requestedOutputs:info.outputs,plotSignals,dcList,sweepProgram:{terminals,fixedVoltages,fixedCurrents,sourceModes,portSettings,generators,listFollowers:followers,loops:n(page.sweep.loops,'循环'),xSweep:axes.X,pSweep:axes.P?{...axes.P,enabled:true}:disabled}};
 }
 if(page.kind==='time'&&page.timing.mode===model.SMU_TIMED_MODE){
  const keys=listPulse?.terminals||active;
  check(!model.smuTimedUsesBody(page.timing)||keys.includes('B'),'时间偏置的 B 端必须映射到 SMU1–8。');
  const t=model.resolveTimeBias(page.timing,keys);
  check(model.timeGroundNodes(page).includes(model.timeReference(page,t)),'参考节点必须是 GND 或已接到 GNDU 的端子');
  check(t.events.every(e=>keys.includes(e.terminal)),'测量事件必须对应所选实装 SMU');
  // Plan on the fixed current range of each SMU (R-20261207-009); slower reads on low ranges.
  const nativeList=listPulse?.engine==='native-list';
  const summary=model.timedSummary('time',t,{terminals:keys,...(nativeList?{}:{ranges:model.smuTimedContext(page,preampFor).ranges})});
  for(const k of Object.keys(roles))if(!keys.includes(k))
   check(t.segments.every(s=>n(s.bias[k]??0,k+' 偏置')===0&&n(s.currentBias?.[k]??0,k+' 电流偏置')===0),'接地或未映射端不得施加偏置');
  const channels=keys.map(k=>{
   const current=t.sourceModes[k]==='current';
   return {role:roles[k],resource:ports[k].resource,mode:current?'current':'voltage',
    limit:current?n(t.voltageLimitsV?.[k],k+' 限压'):n(ports[k].compliance,k+' 限流'),
    levels:t.segments.map(s=>n((current?s.currentBias:s.bias)[k],k+' 偏置'))};
  });
  if(nativeList){
   const master=roles[listPulse.master],channelMaster=channels[0],followers={};
   const integration=SMU_INTEGRATION[t.integrationPreset==='instrument'?globalIntegration:t.integrationPreset];
   check(integration!==undefined,'积分预设无效');
   const rowCount=t.segments.length*summary.cycles;
   const repeated=levels=>Array.from({length:rowCount},(_,i)=>levels[i%levels.length]);
   for(const channel of channels){
    const {role,mode,limit}=channel,key=keys.find(k=>roles[k]===role),port=ports[key];
    sourceModes[role]=mode;
    portSettings[role]=mode==='current'?{rangeMode:'auto',complianceMode:'custom',complianceV:limit}:
     {rangeMode:port.rangeMode==='minimum'?'limited-auto':port.rangeMode,rangeA:port.rangeValue,
      complianceMode:port.complianceMode||'follow-range',complianceA:limit};
    if(role!==master)followers[role]=repeated(channel.levels);
   }
   const segments=repeated(channelMaster.levels).map(v=>channelMaster.mode==='current'?
    {startA:v,stopA:v,stepA:0,rangeA:'auto',delayMs:listPulse.delayMs}:segment(v,v,0,'auto',listPulse.delayMs));
   const requestedOutputs=t.events.map(e=>(e.quantity==='Current'?'I':'V')+e.terminal.toLowerCase());
   return {kind:'iv',pageKind:'time',executionMode:'system',stopOnCompliance:true,requestedOutputs,
    smuListPulse:{...listPulse,physicalSync:false,timingMode:'instrument-native-indexed'},
    systemIntegration:integration,timeList:{segmentIndices:segments.map((_,i)=>i+1),timestampRole:master},
    sweepProgram:{terminals,fixedVoltages,fixedCurrents,sourceModes,portSettings,listFollowers:followers,loops:1,
     xSweep:axis(master,segments),pSweep:disabled}};
  }
  return {kind:'iv',pageKind:'time',executionMode:'smu-timed',requestedOutputs:t.events.map(e=>(e.quantity==='Current'?'I':'V')+e.terminal.toLowerCase()),
   ...(listPulse?{smuListPulse:{...listPulse,physicalSync:false,timingMode:'instrument-timer-sequential'}}:{}),
   smuTimed:{plan:summary.smuTimed,cycles:summary.cycles,channels,signals:t.events.map(({terminal,quantity})=>({terminal,quantity}))},
   sweepProgram:{terminals}};
 }
 // R-20261209-001: time and retention tests have no On-limit choice; they continue at compliance,
 // keep every reading and flag C points. Stopping is only ever a user choice (R-20261208-020).
 if(page.kind==='time'){
  const t=model.resolveTimeBias(page.timing,active),summary=model.timedSummary('time',t);
  check(['native-fixed','native-list'].includes(t.mode),'请选择仪器固定偏置或偏置列表；旧线性时间计划不自动改变时钟语义');
  check(model.timeGroundNodes(page).includes(model.timeReference(page,t)),'参考节点必须是 GND 或已接到 GNDU 的端子');
  check(ports.B?.resource==='None','B 端尚未接入');
  const list=t.mode==='native-list';check(list||t.segments.length===1,'固定偏置要求单段');
  // Old System Mode acquired all active SMU columns and stopped on
  // compliance. Keep the selected events/Outputs separate from raw reads.
  const policy=preserved&&model.isLegacyNativeTime?.(page.timing)?{stopOnCompliance:true,plotSignals:active.flatMap(k=>['V','I'].map(q=>q+k.toLowerCase()))}:
   {stopOnCompliance:false};
  check(t.events.every(e=>active.includes(e.terminal)),'测量事件必须对应实装 SMU');
  const requestedOutputs=t.events.map(e=>(e.quantity==='Current'?'I':'V')+e.terminal.toLowerCase());
  check(!t.integrationS,'旧积分秒数尚未映射 PLC');
  const integration=SMU_INTEGRATION[t.integrationPreset==='instrument'?globalIntegration:t.integrationPreset];
  check(integration!==undefined,'积分预设无效');
  for(const k of Object.keys(roles)){
   const v=n(t.segments[0].bias[k],k+' 偏置');
   if(!active.includes(k)){check(t.segments.every(s=>n(s.bias[k],k+' 偏置')===0&&n(s.currentBias[k],k+' 电流偏置')===0),'接地或未映射端不得施加偏置');continue;}
   const r=roles[k],p=ports[k],current=t.sourceModes[k]==='current';sourceModes[r]=t.sourceModes[k];
   if(current){
    fixedCurrents[r]=n(t.segments[0].currentBias[k],k+' 电流偏置');
    portSettings[r]={rangeMode:'auto',complianceMode:'custom',complianceV:n(t.voltageLimitsV?.[k],k+' 限压')};
   }else{
    fixedVoltages[r]=v;
    portSettings[r]={rangeMode:p.rangeMode==='minimum'?'limited-auto':p.rangeMode,rangeA:p.rangeValue,complianceMode:p.complianceMode||'follow-range',complianceA:n(p.compliance,k+' 限流')};
   }
  }
  if(list){
   const levels=Object.fromEntries(active.map(key=>[roles[key],t.segments.flatMap(s=>Array.from({length:n(s.listPoints,'段点数')},()=>n((t.sourceModes[key]==='current'?s.currentBias:s.bias)[key],key+' 偏置')))]));
   const variable=Object.keys(levels).filter(r=>levels[r].some(v=>v!==levels[r][0])),master=variable[0]||'drain',followers={};
   for(const r of [master,...variable.filter(r=>r!==master)]){delete fixedVoltages[r];delete fixedCurrents[r];if(r!==master)followers[r]=levels[r];}
   const cur=sourceModes[master]==='current',delay=summary.settlingDelayS*1000;
   const segments=levels[master].map(v=>cur?{startA:v,stopA:v,stepA:0,rangeA:'auto',delayMs:delay}:segment(v,v,0,'auto',delay));
   const segmentIndices=t.segments.flatMap((s,i)=>Array.from({length:n(s.listPoints,'段点数')},()=>i+1));
   return {kind:'iv',pageKind:'time',executionMode:'system',...policy,requestedOutputs,systemIntegration:integration,timeList:{segmentIndices},sweepProgram:{terminals,fixedVoltages,fixedCurrents,sourceModes,portSettings,listFollowers:followers,loops:summary.cycles,xSweep:axis(master,segments),pSweep:disabled}};
  }
  const e=t.events[0],schedule=model.timeEventSchedule?model.timeEventSchedule(t.events):{startS:n(e.startS,'起点'),intervalS:n(e.intervalS,'间隔'),count:n(e.points,'点数'),independent:false},count=schedule.count,current=sourceModes.drain==='current',v=current?fixedCurrents.drain:fixedVoltages.drain;
  const xSegment=current?{startA:v,stopA:v,stepA:0,rangeA:'auto',delayMs:0}:segment(v,v,0);
  return {kind:'iv',pageKind:'time',executionMode:'system',...policy,requestedOutputs,timeProgram:{durationS:summary.durationS,cycles:summary.cycles,startS:schedule.startS,intervalS:schedule.intervalS,windowS:n(e.averageS,'窗口'),count,integration,...(schedule.independent?{events:t.events.map((ev,i)=>({terminal:ev.terminal,quantity:ev.quantity,signal:requestedOutputs[i],...schedule.events[i]}))}:{})},sweepProgram:{terminals,fixedVoltages,fixedCurrents,sourceModes,portSettings,loops:summary.cycles,xSweep:axis('drain',[xSegment],count),pSweep:disabled}};
 }
 throw Error('测试类型尚未接入');
}
 function pageToSweepProgram(page,model,globalIntegration='medium',preampFor){
  if(page?.kind==='retention')return pageToRetentionProgram(page,model,globalIntegration);
  if(page?.kind==='dc'||page?.kind==='time')return pageToBasicProgram(page,model,globalIntegration,preampFor);
  if(!page||!['iv','transfer','output'].includes(page.kind))
   throw Error('当前原生 KXCI 执行器仅支持 I–V、转移特性和输出特性');
  if(Array.isArray(page.targets)&&page.targets.length!==1)
   throw Error('当前 KXCI TI 用户模式只支持一个测量目标；请先保留单一 Target。');
  if(page.sweep?.mode&&page.sweep.mode!=='linear')
   throw Error('当前 KXCI 执行器尚未实现 Forward / Reverse 或 Hysteresis，请选择 Linear。');
  const allSegments=[...(page.sweep?.xSegments||[]),...(page.sweep?.pSegments||[])];
  if(allSegments.some(segment=>segment.speed&&segment.speed!=='Normal')||
     (page.sweep?.speed&&page.sweep.speed!=='Normal'))
   throw Error('Fast / Quiet 速度尚未映射到经核验的 KXCI 指令，请先选择 Normal。');
  if(page.target?.logical!=='D'||page.target?.quantity!=='Current')
   throw Error('当前 KXCI TI 用户模式只读取漏极 SMU 电流，请将测量目标设为漏极电流');
  if(page.target.range&&page.target.range!=='auto')
   throw Error('当前 KXCI 执行器使用端子和扫描段量程，请将测量目标量程恢复为 Auto。');
  if(!Array.isArray(page.terminals)||page.terminals.length!==4)
   throw Error('当前页面缺少完整的 S/D/G/B 端口配置');
  const terminals=Object.fromEntries(page.terminals.map(row=>[row.logical,row]));
  const body=terminals.B;
  if(body?.resource&&body.resource!=='None')
   throw Error('当前 DC KXCI 用户模式尚未实现衬底 B 端输出，请先将 B 端口设为 None');
  if(body&&Math.abs(Number(body.bias)||0)>0)
   throw Error('当前 DC KXCI 用户模式未实现衬底 B 端偏置，请将 B 端偏置设为 0');
  for(const logical of ['S','D','G']){
   const terminal=terminals[logical];
   if(!terminal)throw Error('缺少 '+logical+' 端口配置');
   if(/^PMU/.test(terminal.resource))throw Error(logical+' 已映射到 PMU；当前 DC 扫描需要 SMU');
   if(terminal.resource!=='None'&&terminal.sourceMode!=='voltage')
    throw Error(logical+' 端口当前为电流源模式；此 KXCI 用户模式只支持电压源输出');
  }
  const sweep=page.sweep||{};
  const xTerminal=page.terminals.find(row=>row.role==='X'&&row.resource!=='None');
  const pTerminal=page.terminals.find(row=>row.role==='P'&&row.resource!=='None');
  if(!xTerminal)throw Error('必须为 Xsweep 分配一个 SMU');
  if(sweep.pEnabled&&!pTerminal)throw Error('Psweep 已启用，但没有分配独立的 Psweep SMU');
  const xRole=ROLE_BY_LOGICAL[xTerminal.logical];
  const pRole=pTerminal?ROLE_BY_LOGICAL[pTerminal.logical]:null;
  if(!xRole)throw Error('Xsweep 仅支持源极、漏极或栅极');
  if(sweep.pEnabled&&!pRole)throw Error('Psweep 仅支持源极、漏极或栅极');
  if(sweep.pEnabled&&pRole===xRole)throw Error('Xsweep 与 Psweep 不能使用同一电极');
  const terminalNames={};
  const fixedVoltages={};
  const portSettings={};
  for(const [logical,role] of Object.entries(ROLE_BY_LOGICAL)){
   const terminal=terminals[logical];
   terminalNames[role]=terminal.resource;
   if(!['None','GNDU'].includes(terminal.resource)&&
      (terminal.role==='CONDITION'||(!sweep.pEnabled&&terminal.role==='P')))
    fixedVoltages[role]=finite(terminal.bias,logical+' 固定偏置');
   const rangeMode=terminal.rangeMode==='minimum'?'limited-auto':terminal.rangeMode;
   portSettings[role]={rangeMode,rangeA:text(terminal.rangeValue),
    complianceMode:terminal.complianceMode||'follow-range',complianceA:finite(terminal.compliance,logical+' 限流')};
  }
  const xSegments=axisSegments(sweep.xSegments,'Xsweep');
  const pSegments=axisSegments(sweep.pSegments,'Psweep');
  const loops=finite(sweep.loops,'整体循环次数');
  const xRepeats=finite(sweep.xRepeats,'Xsweep 重复次数');
  const pRepeats=finite(sweep.pRepeats,'Psweep 重复次数');
  return {kind:page.kind,systemIntegration:SMU_INTEGRATION[globalIntegration],sweepProgram:{
   terminals:terminalNames,fixedVoltages,portSettings,loops,
   xSweep:{terminal:xRole,repeats:xRepeats,delayMs:finite(sweep.pointDelay??20,'点间延迟'),segments:xSegments},
   pSweep:{enabled:sweep.pEnabled===true,
    terminal:pRole||(xRole==='gate'?'drain':'gate'),repeats:pRepeats,
    delayMs:finite(sweep.pointDelay??20,'点间延迟'),segments:pSegments}
  }};
 }
 function createHostWait(dom){
  if(typeof dom?.timeout!=='function')return null;
  return delayMs=>{
   let cancel=()=>{},timerFired=false,settled=false;
   let resolve;
   const pending=new Promise(done=>{resolve=done;});
   const onTimer=()=>{timerFired=true;if(!settled){settled=true;resolve();}};
   const finish=()=>{if(settled)return;settled=true;if(!timerFired)cancel?.();resolve();};
   const scheduled=dom.timeout(onTimer,Math.max(0,Number(delayMs)||0));
   if(typeof scheduled==='function')cancel=scheduled;
   Object.defineProperty(pending,'cancel',{value:finish,enumerable:false});
   return pending;
  };
 }
 function smuPulsePorts(page,settings,resolve=resource=>resource){
  const port=logical=>page.terminals.find(row=>row.logical===logical)?.resource||'None';
  const drain=port('D'),gate=settings.gate?port('G'):'None';
  const invalid=[],rpm=[];
  function checkSmu(logical,resource,duplicate=false){
   if(!/^SMU[1-8]$/.test(resource)||duplicate)invalid.push(logical);
   else if(resolve(resource)!==resource)rpm.push(logical);
  }
  checkSmu('D',drain);
  if(settings.gate)checkSmu('G',gate,gate===drain);
  if(port('S')!=='GNDU')invalid.push('S');
  return {drain,gate,invalid,rpm};
 }
 function pulseRouteMessage(issues,language){
  const english=language==='en',standalone=[],messages=[];
  for(const {logical,mapped,resource,code} of issues){
   const port=mapped==='None'?(english?'unassigned':'未分配'):mapped.replace(/^SMU(\d)$/,'SMU $1');
   const terminal=logical+' · '+port;
   if(code==='missing')messages.push(english?terminal+': '+resource+' was not detected on the connected 4200A.':
    terminal+'：已连接的 4200A 未检测到 '+resource+'。');
   else if(code==='duplicate')messages.push(english?terminal+': '+resource+' is already used by another active terminal.':
    terminal+'：'+resource+' 已分配给另一个活动端子。');
   else if(/^SMU[1-9]$/.test(mapped))standalone.push(terminal);
   else messages.push(english?terminal+': assign a 4225-PMU port in the project toolbar.':
    terminal+'：请在工程顶栏分配 4225‑PMU 端口。');
  }
  if(standalone.length){
   const ports=standalone.join(english?', ':'、');
   messages.unshift(english?'Standalone SMU connections: '+ports+'. Select a 4225-PMU port or verify an RPM route.':
    ports+' 为独立 SMU。请选择 4225‑PMU 端口或核验 RPM 路由。');
  }
  return messages.join(' ');
 }
// R-20261212-010: a stress–measure test runs as one native sequence of its own stages: the measurement (the DC
// test as set), then for each step the stress (SMU time bias on S, D and G) and the measurement again. Every
// stage closes its outputs, so a short relaxation gap separates stress and measurement.
const stressTime=seconds=>seconds>=1?(Number(seconds.toPrecision(4))+' s'):(Math.round(seconds*1000)+' ms');
function stressStages(page,model,{prepare,scope,token}){
 const schedule=model.stressSchedule(page.stress),stress=page.stress;
 const measurePage={...page};delete measurePage.stress;
 const label=page.name,stages=[];
 const fail=(name,p)=>{throw Error(name+'：'+(p.reason||'执行前检查失败'));};
 const measure=(index,cumulativeS)=>{
  const p=prepare(measurePage);if(!p.canExecute)fail(index?'测量 '+index:'初始测量',p);
  stages.push({input:p.input,scope:{...scope(measurePage,p),stageKey:'m'+index,
   pageName:label+' · '+(index?'测量 '+index+'（累计应力 '+stressTime(cumulativeS)+'）':'初始测量'),
   stress:{phase:'measure',index,cumulativeS}}});
 };
 if(schedule.initial)measure(0,0);
 const terminals=page.terminals.map(term=>({...term,compliance:String(stress.limitA)}));
 for(const step of schedule.steps){
  const stressPage={...page,kind:'time',testType:'IVT',terminals,timing:model.stressStageTiming(stress,step)};
  for(const key of ['stress','dc','dcAlternate','ivAlternate','pulseAlternate'])delete stressPage[key];
  const p=prepare(stressPage);if(!p.canExecute)fail('应力 '+step.index,p);
  stages.push({input:{...p.input,token:token()},scope:{...scope(stressPage,p),stageKey:'s'+step.index,
   pageName:label+' · 应力 '+step.index+'（'+stressTime(step.durationMs/1000)+'，累计 '+stressTime(step.cumulativeS)+'）',
   stress:{phase:'stress',index:step.index,cumulativeS:step.cumulativeS,durationS:step.durationMs/1000,bias:{...stress.bias}}}});
  measure(step.index,step.cumulativeS);
 }
 return stages;
}
 // Keep the native PMU task and drain TI/TV in separate execution stages.
 // Each explicit ARB block is one burst; its loop count remains instrument-owned.
 const isHybridPage=page=>['pmu-smu-hybrid','pmu-smu-interleave'].includes(page?.template);
 function planHybridStages(page,input,scope,interleave=null){
  const v=input.settings,other=v.arbPartner,drain=input.smuBias?.[0],settings=v.sequenceDrainBias;
  // One PMU channel (B unassigned): the same stages without a second waveform.
  const single=input.singlePmu===true;
  if(v.testMode!=='sequence'||!single&&!input.arbPartner||!other||!drain||!settings||input.smuBias.length!==1||
     v.terminal!=='G'||other.terminal!=='B'||drain.logical!=='D')
   throw Error('混合测试需要 G/B 双 PMU 以及直连 D SMU。');
  const asBlocks=arb=>arb?.blocks||[arb];
  const a=asBlocks(v.arb),b=asBlocks(other.arb),delayMs=Number(settings.postBurstDelayMs??0);
  const resource=page.terminals.find(t=>t.logical==='D')?.resource;
  if(!/^SMU[1-8]$/.test(resource)||!Number.isInteger(delayMs)||delayMs<0||delayMs>60000||!a.length||a.length!==b.length)
   throw Error('混合测试端口、段表或读数等待无效。');
  const header={pageId:page.id,routineId:page.routineId};
  const range=settings.currentRangeA||'auto';
  // The table says which signals to keep; the instrument still measures I and V of a terminal together.
  const wanted=page.stepPlan?.signals,drainColumns=[['Id','drainCurrentA'],['Vd','drainVoltageV']].filter(([name])=>!wanted||wanted.includes(name)).map(row=>row[1]);
  const steps=interleave||a.map((gateBlock,i)=>({gateBlock,bodyBlock:b[i],drainV:drain.voltageV,settleMs:delayMs}));
  const interleaved=Array.isArray(interleave)&&interleave.filter(row=>row.read!==false).length>1;
  return steps.flatMap((row,i)=>{
   // A table may hold D at one level during the pulse and read it at another.
   const burst=i+1,held=row.drainV,voltage=row.readV??row.drainV,delay=row.settleMs,arb={blocks:[row.gateBlock]},bodyArb={blocks:[row.bodyBlock]};
   // Reapply the D bias in the SMU slot; it is not assumed to survive PMU shutdown.
   const readInput={executionMode:'user',requestedOutputs:['Id','Vd'],stopOnCompliance:true,
    instrumentSettings:input.instrumentSettings,
    sweepProgram:{terminals:{drain:resource,gate:'None',source:'GNDU',body:'None'},
     fixedVoltages:{},portSettings:{drain:{rangeMode:range==='auto'?'auto':'fixed',
       rangeA:range==='auto'?'1e-6':range,complianceMode:'custom',complianceA:drain.complianceA}},
     loops:1,xSweep:{terminal:'drain',segments:[{startV:voltage,stopV:voltage,stepV:0,rangeA:range,delayMs:delay}],repeats:1,delayMs:0},pSweep:{enabled:false,terminal:'gate'}}};
   const point=interleaved?{interleaved:true,gateV:row.gateV,bodyV:row.bodyV,drainV:voltage}:{};
   const burstSettings={...v,arb,sequenceDrainBias:{...settings,voltageV:String(held)},arbPartner:{...other,arb:bodyArb}};
   const pulse={...input,settings:burstSettings,smuBias:[{...drain,voltageV:held}],...(single?{}:{arbPartner:{...input.arbPartner,
    settings:{...input.arbPartner.settings,arb:bodyArb}}})};
   const stages=[
    {input:pulse,scope:{...scope,...header,stageKey:page.id+'-pmu-'+burst,
      pageName:page.name+' · PMU '+burst,...(wanted?{readSignals:wanted.slice()}:{}),hybrid:{phase:'burst',burst,...point}}},
    {input:readInput,scope:{...header,stageKey:page.id+'-smu-'+burst,pageKind:'smu-post-burst',
      pageName:page.name+' · SMU 段后 '+burst,savedColumns:['timeS',...drainColumns],
      xColumn:'timeS',outputColumns:drainColumns,
      hybrid:{phase:'post-burst',burst,delayMs:delay,voltageV:voltage,...point}}}
   ];
   return row.read===false?stages.slice(0,1):stages;
  });
 }
 // Admission is synchronous with the first instruction of every hardware operation.
 // A reservation never stops an already running measurement; the caller retries when idle.
 function createHotUpdateAdmission(idle,{staged=false,authorityPublished=()=>false}={}){
  let held=null,inFlight=0,locallyCommitted=false,localPublishReady=false,rolledBack=false;
  // Local commit only prepares the renderer. Native authority must be
  // explicitly published before any device or project-mutating entry opens.
  function candidateBlocked(){
   if(staged!==true)return false;
   if(rolledBack||!locallyCommitted||!localPublishReady)return true;
   try{return authorityPublished()!==true;}catch{return true;}
  }
  function assertOpen(){if(held||candidateBlocked())throw Error('DKTS_PLUGIN_UPDATE_PENDING');}
  function invoke(fn,...args){
   assertOpen();inFlight++;
   try{
    const out=fn(...args);
    if(out&&typeof out.then==='function')return Promise.resolve(out).finally(()=>{inFlight--;});
    inFlight--;return out;
   }catch(error){inFlight--;throw error;}
  }
  function prepare(owner){
   if(held||candidateBlocked()||inFlight||!owner||!idle(owner))return {ready:false};
   const ticket={};held=ticket;
   return Object.freeze({ready:true,owner,release(){if(held!==ticket)return false;held=null;return true;}});
  }
  return Object.freeze({assertOpen,invoke,prepare,held:()=>Boolean(held)||candidateBlocked(),
   staged:candidateBlocked,commitStage(){
    if(staged!==true||rolledBack||held||inFlight)return false;
    if(locallyCommitted)return true;
    if(!idle())return false;locallyCommitted=true;return true;
   },publishStage(){
    if(staged!==true||rolledBack||!locallyCommitted||held||inFlight)return false;
    if(localPublishReady)return true;
    if(!idle())return false;localPublishReady=true;return true;
   },rollbackStage(){
    if(staged!==true||!candidateBlocked())return false;
    rolledBack=true;return true;
   }});
 }
 // Candidate handshake remains private to the plugin instance. The Core
 // compares strict checkpoints and native ownership; this checks that the
 // exact candidate receipt and restored state did not change before commit.
 function createHotUpdateCandidate({read,commit,publishStage,rollbackStage,canBindRollback}){
  const keys=['pluginId','ownerId','projectId','tabId','activityId','sessionId','documentGeneration','version'];
  let binding=null,phase='pending';
  const valid=request=>request&&typeof request.checkpointReceipt==='string'&&request.checkpointReceipt&&
   keys.every(k=>typeof request.owner?.[k]==='string'&&request.owner[k].length>0);
  const same=request=>binding&&valid(request)&&binding.receipt===request.checkpointReceipt&&keys.every(k=>binding.owner[k]===request.owner[k]);
  const bind=(request,fingerprint)=>({owner:Object.freeze(Object.fromEntries(keys.map(k=>[k,request.owner[k]]))),receipt:request.checkpointReceipt,fingerprint});
  function inspect(request){
   if(phase!=='pending'||!valid(request))return null;
   const value=read(request.owner,request.checkpointReceipt);
   if(!value||typeof value.fingerprint!=='string'||value.ready!==true)return null;
   return value.fingerprint;
  }
  function ready(request){
   if(phase==='committed'||phase==='published')return same(request);
   const fingerprint=inspect(request);
   if(fingerprint===null||binding&&(!same(request)||binding.fingerprint!==fingerprint))return false;
   if(!binding)binding=bind(request,fingerprint);
   return true;
  }
  function commitReady(request){
   if(!same(request)||phase==='rolledBack')return false;
   if(phase==='committed'||phase==='published')return true; // exact lost acknowledgement replay; never repeat local side effects
   if(inspect(request)!==binding.fingerprint||commit()!==true)return false;
   phase='committed';return true;
  }
  function publish(request){
   if(!same(request)||phase==='rolledBack'||phase==='pending')return false;
   if(phase==='published')return true; // exact publish acknowledgement replay
   if(publishStage?.()!==true)return false;
   phase='published';return true;
  }
  function rollback(request){
   // Strict restore can fail before ready ever binds a checkpoint. This
   // private Core callback may bind only the authenticated staged owner;
   // never call read()/restore() to decide whether an aborted stage may die.
   if(!binding){
    if(phase!=='pending'||!valid(request)||canBindRollback?.(request.owner)!==true||rollbackStage?.()!==true)return false;
    binding=bind(request,null);phase='rolledBack';return true;
   }
   if(!same(request))return false;
   if(phase==='rolledBack')return true;
   if(rollbackStage?.()!==true)return false;
   phase='rolledBack';return true; // permanently close admission, never touch hardware
  }
  return Object.freeze({ready,commit:commitReady,publish,rollback});
 }
 function createRuntime(ctx,options={}){
  const protocol=ctx.modules.require('dkts-kxci');
  const identity=ctx.modules.require('dkts-identity-core');
  const hardwareCapabilities=ctx.modules.require('dkts-capabilities');
  const plan=ctx.modules.require('dkts-plan');
  const measurement=ctx.modules.require('dkts-kxci-measurement');
  const measurementData=ctx.modules.require('measurementData');
  const model=ctx.modules.require('model');
  if(typeof ctx.capabilities?.invoke!=='function')
   throw Error('DKDS Generic TCP capability facade is unavailable');
  const sharedCapability='network.tcp.interactive',sharedSessions=new Set();
  const hasShared=()=>Boolean(ctx.capabilities.get?.(sharedCapability));
  const shared=(method,payload)=>ctx.capabilities.invoke(sharedCapability,method,{...payload,owner:OWNER});
  const tcp=Object.freeze({
   async open(settings,sessionId){
    if(!hasShared()){
     if(sessionId)throw Error('此宿主不支持共享 TCP 会话');
     return ctx.capabilities.invoke('network.tcp','open',settings);
    }
    const opened=await (sessionId?shared('claim',{sessionId}):shared('open',{settings}));
    sharedSessions.add(opened.sessionId);
    return opened;
   },
   exchange:payload=>sharedSessions.has(payload.sessionId)?shared('exchange',payload):
    ctx.capabilities.invoke('network.tcp','exchange',payload),
   close:async payload=>sharedSessions.delete(payload.sessionId)?shared('close',payload):
    ctx.capabilities.invoke('network.tcp','close',payload),
   release:async payload=>{sharedSessions.delete(payload.sessionId);return shared('release',payload);}
  });
  const bench=options.benchEvidence;
  let benchCapture=null;
  const controller=identity.createIdentityController(tcp,protocol,{delay:createHostWait(ctx.ui?.dom),
   captureRejectedFrame:()=>Boolean(benchCapture),onExchange:row=>benchCapture?.recorder.observe(row),connectionAdoptionHost:options.connectionAdoptionHost,
   activeExecution:()=>{try{return runner.status(0).running||monitorActive;}catch{return false;}}});
  const execution=plan.createExecutionCoordinator();
  let topologyProfile=null,corunReceipt=null,sourceConnectionLease=null,adoptionReceipt=null,sourceTransportRetired=false,sourcePreflight=null,preflightSequence=0;
  function corunTopology(page){
    const c=controller.status(),serial=c.identity?.serial,inventory=c.inventory;
    if(!serial||!inventory||c.phase!=='connected'||c.inventoryPending||c.verificationPending)throw Error('请先连接并识别仪器');
    const route=pulseRouting(page,page.timing),drain=page.terminals.find(t=>t.logical==='D')?.resource;
    if(route.issues.length||route.resources.length!==2||!/^SMU[1-8]$/.test(drain||'')||page.terminals.find(t=>t.logical==='S')?.resource!=='GNDU')throw Error('请连接独立 G/B PMU、D SMU 和 S GNDU');
    const matches=route.resources.map(r=>/^PMU([1-4])-([12])$/.exec(r));if(!matches.every(Boolean)||matches[0][1]!==matches[1][1]||matches[0][2]===matches[1][2])throw Error('双 PMU 必须同一块卡的 CH1/CH2');
    const ports=protocol.portCatalog(inventory),rpms=ports.filter(p=>p.hasRpm);
    const profile=rpms.length?topologyProfile:protocol.confirmTopology(inventory,serial,[]);
    if(!profile||profile.serial!==serial||profile.signature!==protocol.topologySignature(inventory,serial))throw Error('请先在连接设置确认所有 RPM 接线');
    const verified=protocol.confirmTopology(inventory,serial,profile.links);
    if(verified.links.some(l=>l.smu===drain))throw Error('D SMU 接至 RPM，不能独立并行采集');
    const card=Number(matches[0][1]),channels=[1,2].map(channel=>{const port=ports.find(p=>p.id==='PMU'+card+'-'+channel);if(!port?.verified)throw Error('PMU 模块未核验');return {card,channel,rpm:port.hasRpm===true}});
    const smu=Number(drain.slice(3));
    if(!ports.some(p=>p.id===drain&&p.family==='SMU'&&p.verified))throw Error('D SMU 未核验');
    return {serial,signature:verified.signature,sessionId:c.sessionId,verified:true,pmuCard:card,channels,smu,smuDirect:true,rpmMappedSmu:verified.links.filter(l=>l.smu!=='None').map(l=>Number(l.smu.slice(3))),rpmMappingComplete:true};
  }
  function assertAdoptionTopologyWritable(){if(sourcePreflight||sourceConnectionLease||sourceTransportRetired||adoptionReceipt&&controller.hotUpdateTransportProtected())throw Error('DKTS_PLUGIN_UPDATE_PENDING');}
  function confirmCorunTopology(page){assertAdoptionTopologyWritable();if(runner.status(0).running)throw Error('测试进行中');corunReceipt=corunTopology(page);return true;}
  function corunTopologyConfirmed(page){try{return !!corunReceipt&&JSON.stringify(corunReceipt)===JSON.stringify(corunTopology(page))}catch{return false}}
  function clearCorunTopology(){assertAdoptionTopologyWritable();corunReceipt=null;}

  function setTopologyProfile(profile){assertAdoptionTopologyWritable();if(runner.status(0).running)throw Error('测量期间不能更改接线');topologyProfile=profile||null;corunReceipt=null;}
  function resolvePulsePort(resource,legacyChannel){const c=controller.status();return protocol.resolvePulseResource(c.inventory,c.identity?.serial,topologyProfile,resource,legacyChannel);}
  function pulseSweepPlan(page,settings=page.timing){
   if(!['sweep','smu-sweep'].includes(settings.testMode))return {settings,resource:null};
   const explicitSmu=settings.testMode==='smu-sweep'&&settings.autoRoutePulse!==true;
   const logical=settings.testMode==='smu-sweep'?'D':settings.terminal;
   const mapped=page.terminals.find(row=>row.logical===logical)?.resource||'None';
   // An explicit SMU test owns its executor and its SMU timing. RPM lookup here
   // would silently select the PMU executor and activate an inactive parameter bank.
   if(explicitSmu)return {settings,resource:mapped,requiresPmu:'',needsPort:false,switched:false};
   const resource=resolvePulsePort(mapped,settings.channel);
   // Ordinary body pulse is a PMU route only. Never auto-select the legacy
   // drain SMU executor for a B mapping that cannot resolve as a pulse port.
   if(logical==='B'&&!/^PMU[1-9]-[12]$/.test(resource))
    return {settings,resource,requiresPmu:'B',needsPort:false,switched:false};
   const pmu=/^PMU[1-9](?:-[12])?$/.test(resource);
   const smu=/^SMU[1-8]$/.test(resource);
   const requiresPmu=smu&&settings.testMode==='sweep'?model.pmuSweepRequirement(settings):'';
   const mode=pmu||requiresPmu?'sweep':smu?'smu-sweep':settings.testMode;
   const needsPort=!pmu&&!smu&&(mode==='smu-sweep'||!model.pmuSweepRequirement(settings));
   const switched=mode!==settings.testMode;
   const effective=switched?{...model.pulseSweepSettings(settings,mode),autoRoutePulse:true}:settings;
   return {settings:effective,resource,requiresPmu,needsPort,switched};
  }
  function smuPulseRouting(page,settings){return smuPulsePorts(page,settings,resolvePulsePort);}
  function pulseRouting(page,settings=page.timing){
   const connection=controller.status(),inventory=connection.inventory;
   const companion=settings.testMode==='sequence'?settings.arbPartner:settings.testMode==='sweep'?settings.secondary:settings.testMode==='bias-steps'?settings.biasPartner:null;
   const active=companion&&!(settings.testMode==='sequence'&&model.mixedSinglePmu(page))?[settings,companion]:[settings];
   const resources=[],issues=[];
   for(const source of active){
    const logical=source.terminal;
    const mapped=page.terminals.find(row=>row.logical===logical)?.resource||'None';
    const resource=resolvePulsePort(mapped,source.channel);
    const explicit=/^PMU[1-9]-[12]$/.test(resource||'');
    const legacy=!inventory&&/^PMU[1-9]$/.test(mapped)&&/^[12]$/.test(String(source.channel));
    const port=legacy?mapped+'-'+source.channel:resource;
    const detected=inventory&&(inventory.ports||protocol.portCatalog(inventory)).some(item=>item.family==='PMU'&&item.id===port);
    const code=!explicit&&!legacy?'mapping':inventory&&!connection.inventoryPending&&!connection.inventoryError&&!detected?
     'missing':resources.includes(port)?'duplicate':'';
    if(code)issues.push({code,logical,mapped,resource:port});
    resources.push(port);
   }
   return {resources,issues};
  }
  function smuPreamp(connection,resource){
   const slot=/^SMU[1-8]$/.test(resource||'')?connection?.inventory?.slots?.find(item=>item.family==='SMU'&&item.channel===Number(resource.slice(3))):null;
   return slot?.physicalIdentityVerified===true&&typeof slot.preamplifier==='boolean'?slot.preamplifier:null;
  }
  function confirmWiring(links){const c=controller.status();if(runner.status(0).running||c.phase!=='connected')throw Error('请在仪器空闲时确认接线');const profile=protocol.confirmTopology(c.inventory,c.identity.serial,links);setTopologyProfile(profile);return profile;}
  // DKDS owns DOM timers and cancels them with the plugin lifecycle. Never
  // create raw setTimeout/setInterval resources inside a plugin.
  const wait=typeof options.wait==='function'?options.wait:createHostWait(ctx.ui?.dom);
  const executionAdapterAvailable=typeof wait==='function';
  // The host supplies the durable journal and stable project identity. The
  // measurement loop never awaits disk I/O or depends on the visible page.
  let activePump=null;
  const runner=measurement.createRunner({controller,execution,wait,
   onRejectedReply:(command,phase,error)=>benchCapture?.recorder.rejectedReply(command,phase,error),
   onShutdownEvidence:state=>benchCapture?.recorder.transition(state),
   onProgressSignal:()=>{activePump?.kick();notify('measurement-progress');}});
  const onChange=typeof options.onChange==='function'?options.onChange:()=>{};
  let monitorTask=null,monitorActive=false,disposed=false,closing=false,runSequence=0,runProject=null,runPlotProject=null,runInfo=null,activeRunId=null,saving=false;
  let safetyMarker=options.readSafetyMarker?.()||null;
  const unknownShutdown=run=>run.shutdown==='unconfirmed'||Boolean(safetyMarker&&!run.running);
  function setSafetyMarker(value){
   options.writeSafetyMarker?.(value);
   safetyMarker=value;
  }
  const pendingResults=new Map();
  const currentProject=()=>{
   const project=ctx.project?.current?.();
   return project?.history??project?.id??null;
  };
  const livePlotProject=()=>{
   const project=ctx.project?.current?.();
   return project?JSON.stringify([project.history??null,project.tabId??null,project.id??null,project.projectId??null]):null;
  };
  // U4 (R-20261208-011): keep the settings each measurement used, plus a one-line summary for the history list.
  function settingsSummary(page){
   if(page.kind!=='dc'||!page.dc)return '';
   const dc=page.dc,entry=Object.entries(dc.terminals||{}).find(([,row])=>row.role==='X');
   if(!entry)return '';
   const [key,row]=entry,segs=row.segments||[],first=segs[0],last=segs.at(-1);
   const unit=row.mode==='current'?'A':'V',limit=row.mode==='current'?row.limitV+' V':row.limitI+' A';
   const range=first?.method==='list'?'列表':first?.method==='constant'?first.value+' '+unit:[first?.start??'',...segs.map(s=>s.stop??'')].join('→')+' '+unit;
   return [key+' '+range,'限 '+limit,dc.preset==='optimized'?'优化':'逐点'].join(' · ');
  }
  function savedColumns(page,prepared){
   if(prepared?.compiled?.corun)return null;
   const input=prepared?.input||{},roles={d:'drain',g:'gate',s:'source',b:'body'};
   const key=signal=>{const m=/^([IV])([dgsb])$/i.exec(String(signal||'').trim());return m?roles[m[2].toLowerCase()]+(m[1].toUpperCase()==='I'?'CurrentA':'VoltageV'):null;};
   const signals=list=>(Array.isArray(list)?list:[]).map(key).filter(Boolean);
   const pulse=page.kind==='pulse'?page.timing:page.kind==='time'&&page.timing?.mode===model.TIME_PMU_MODE?page.timing.pmu:null;
   if(pulse){
    const keep=model.pulseOutputQuantities(pulse),smu=page.kind==='pulse'&&pulse.testMode==='smu-sweep';
    return [...(keep.V?[smu?'drainVoltageV':'pulseVoltageV']:[]),...(keep.I?[smu?'drainCurrentA':'pulseCurrentA']:[]),...(keep.N?['point']:[]),
     ...(!smu&&pulse.testMode==='sweep'&&pulse.mode==='spot'&&pulse.spotWindows==='both'?
      [...(keep.V?['pulseLowVoltageV']:[]),...(keep.I?['pulseLowCurrentA']:[]),'timeS','pulseLowTimeS','pulseStatusRaw','pulseLowStatusRaw']:[]),
     ...(pulse.sequenceDrainBias?[...(keep.V?['gateVoltageV','bodyVoltageV']:[]),...(keep.I?['gateCurrentA','bodyCurrentA']:[])]:[]),
     // R-20261210-020: the set level is always kept, so a record without V still has its X.
     ...(smu?['plannedDrainVoltageV']:['plannedXVoltageV','plannedPVoltageV','plannedPBaseV','plannedPPeakV']),
     ...(page.kind==='time'||pulse.mode==='waveform'?['timeS']:[]),
     // R-20261211-010: the running charge of a PUND waveform.
     ...(page.kind==='pulse'&&model.pundMatches?.(pulse)&&pulse.mode==='waveform'?['pundChargeC']:[]),
     // R-20261211-015: the cycle count of each endurance read.
     ...(page.kind==='pulse'&&model.enduranceMatches?.(pulse)&&pulse.mode==='waveform'?['enduranceCycle']:[]),
     // R-20261211-016: field and polarization of a P-E loop.
     ...(page.kind==='pulse'&&model.peMatches?.(pulse)&&pulse.mode==='waveform'&&pulse.peLoop?.method!=='pulse-read'?['peFieldKVcm','pePolarizationUCcm2']:[]),
     // R-20261211-020: write voltage and read conductance of a pulsed write–read loop.
     ...(page.kind==='pulse'&&model.peMatches?.(pulse)&&pulse.mode==='spot'&&pulse.peLoop?.method==='pulse-read'?['peWriteV','peReadConductanceS']:[])];
   }
   if(page.kind==='retention')return ['timeS','drainVoltageV','drainCurrentA','retentionResistanceOhm',
    ...(input.retentionPlan?['plannedTimeS','retentionTriggerS','retentionInstrumentTimeS','retentionRead','retentionOffsetS',
     'retentionExpectedSamples','retentionMeanA','retentionMeanV','retentionMeanCount','retentionMeanResistanceOhm','pulseVoltageV','pulseCurrentA']:[])];
   if(page.kind==='time')return ['timeS',...signals(input.requestedOutputs)];
   if(page.dc){
    const xy=model.parseXyKind(model.dcOutputsKind(page)||'');
    return [...new Set([...signals(input.requestedOutputs),...signals(input.plotSignals),xy?.x,'plannedPVoltageV','plannedPCurrentA'].filter(Boolean))];
   }
   return null;
  }
  const measurementScope=(page,prepared)=>({
   pageId:page.id,routineId:page.routineId,pageName:page.name,pageKind:page.kind,
   settings:JSON.parse(JSON.stringify(page)),settingsSummary:settingsSummary(page),
   ...(prepared.compiled?.corun?{corun:{independentTimebases:true},xColumn:'corunHostBeginS',outputColumns:['drainCurrentA','drainVoltageV']}:{}),
   // R-20261209-006: compliance points are flagged only when the test asks for it.
   markCompliance:page.dc?.strategy?.markCompliance===true,
   // Preserve the compiler's physical-channel to logical-terminal mapping, including the partner.
   ...(()=>{
    const pulse=prepared.compiled?.pulse;
    if(!pulse)return {};
    const letter={drain:'D',gate:'G',source:'S',body:'B'};
    const entries=(pulse.channels||[pulse]).filter(c=>c.resource&&letter[c.role]).map(c=>[c.resource,letter[c.role]]);
    return entries.length?{pulseTerminals:Object.fromEntries(entries)}:{};
   })(),
   // R-20261211-010: freeze the exact compiled SARB windows at acquisition, not after an edit.
   ...(page.kind==='pulse'&&model.pundMatches?.(page.timing)?{pund:{...page.timing.pund,
    riseUs:model.pundParams(page.timing.pund).riseUs,rateHz:Number(page.timing.rateHz),
    windows:model.pundWindows(page.timing.pund,prepared.compiled?.pulse?.segments)}}:{}),
   // R-20261211-015: the endurance reads (cycle counts and charge windows) for the analysis.
   ...(page.kind==='pulse'&&model.enduranceMatches?.(page.timing)?{endurance:{...page.timing.endurance,rateHz:String(page.timing.rateHz),
    reads:JSON.parse(JSON.stringify(model.enduranceProgram(page.timing.endurance).reads))}}:{}),
   // R-20261211-016: the P-E windows; the record opens on P against E.
   ...(page.kind==='pulse'&&model.peMatches?.(page.timing)?{peLoop:{...page.timing.peLoop,rateHz:Number(page.timing.rateHz),windows:JSON.parse(JSON.stringify(model.peProgram(page.timing.peLoop).windows))},
    ...(page.timing.peLoop.method==='pulse-read'?{xColumn:'peWriteV',outputColumns:['peReadConductanceS']}:{xColumn:'peFieldKVcm',outputColumns:['pePolarizationUCcm2']})}:{}),
   // R-20261209-014: the columns a record shows and saves follow the test's Outputs.
   ...(()=>{const keys=savedColumns(page,prepared);return keys?{savedColumns:keys}:{};})(),
   // R-20261209-004: which columns are the test's Outputs (plot Y, compact export) and its Xsweep.
   ...(()=>{const xy=model.parseXyKind(model.dcOutputsKind(page)||'');return xy?{outputColumns:xy.y.slice(),xColumn:xy.x}:{};})(),
   // R-20261209-038: data columns of the sweeps are named after their terminals (漏极扫描…), not Xsweep/Psweep.
   ...(()=>{
    if(page.kind!=='dc'||!page.dc)return {};
    const mapped=new Set(model.dcTerminals(page,page.dc).map(term=>term.logical)),found={};
    for(const [key,row] of Object.entries(page.dc.terminals||{}))if(['X','P'].includes(row.role)&&mapped.has(key))found[row.role]=key;
    return Object.keys(found).length?{sweepTerminals:found}:{};
   })(),
   ...(['time','retention'].includes(page.kind)&&prepared.input.executionMode==='system'&&!prepared.input.retentionPlan?{timeSignals:prepared.input.requestedOutputs.slice()}:{}),
   ...(prepared.input.timeProgram?.events?{timeEvents:prepared.input.timeProgram.events.map(e=>({...e})),timeEventGrid:prepared.input.timeProgram.count}:{}),
  });
  const notify=(event,details)=>{try{onChange(Object.freeze({event,...status(event==='measurement-progress'?{summary:true}:undefined),...details}));}catch{}};
  function topologyReceipt(){
   const {inventory,identity}=controller.status();
   if(!inventory||!identity?.serial||!topologyProfile)return null;
   if(topologyProfile.serial!==identity.serial||topologyProfile.signature!==protocol.topologySignature(inventory,identity.serial))return null;
   try{
    const {links}=protocol.confirmTopology(inventory,identity.serial,topologyProfile.links);
    // A KCon linkage confirmed by the operator is not an electrical
    // verification of the probes, DUT or remaining interconnects.
    return {source:'user-confirmed-kcon-wiring',links,confirmedAt:topologyProfile.confirmedAt??null};
   }catch{return null;}
  }
  function status(view){
   const connection=controller.status(),run=runner.status(0,view?.summary===true?{summary:true}:undefined);
   return Object.freeze({connection,run,runId:activeRunId,runInfo:runInfo||safetyMarker,closing,saving,shutdownUnknown:unknownShutdown(run),activeProjectRun:currentProject()===runProject,execution:execution.status(),
    protocolVerified:hardwareCapabilities.DATABASE?.safetyPolicies?.kxci?.latestOfficialContentVerified===true&&hardwareCapabilities.DATABASE?.safetyPolicies?.kxci?.allowInstrumentOutput===true,
    systemModeProtocolVerified:hardwareCapabilities.DATABASE?.safetyPolicies?.kxci?.smuSystemModeManualVerified===true&&hardwareCapabilities.DATABASE?.safetyPolicies?.kxci?.allowSystemModeOutput===true,
    protocolRevision:String(hardwareCapabilities.DATABASE?.safetyPolicies?.kxci?.latestOfficialRevision||''),
    executionAdapterAvailable,
    transportAvailable:ctx.capabilities.get?.('network.tcp')!==null&&
      ctx.capabilities.get?.('network.tcp')!==undefined});
  }
  function prepareSingle(page){
   // One table, one source of truth: compile it now, so stale instrument fields can never run.
   try{page=model.resolveSteps(page);}catch(error){return {ready:false,canExecute:false,reason:String(error?.message||error)};}
   const legacy=model.legacyPlanIssue?.(page);
   if(legacy)return {ready:false,canExecute:false,reason:legacy.message};
   const connection=controller.status(),lastRun=runner.status(0);
   if(unknownShutdown(lastRun))return {ready:false,canExecute:false,
    reason:'上一次测量的输出关闭未获确认；必须先在仪器现场确认输出状态，禁止继续启动测量'};
   if(lastRun.running||monitorActive||closing||saving)return {ready:false,canExecute:false,reason:'已有测量正在执行或归档'};
   if(connection.phase!=='connected')return {ready:false,canExecute:false,reason:'尚未连接并验证 Keithley 4200A'};
   if(connection.verificationPending)return {ready:false,canExecute:false,reason:'正在重新核验 4200A 连接，请稍候'};
   if(connection.inventoryPending)return {ready:false,canExecute:false,reason:'正在重新读取模块，请等待端口扫描完成'};
   if(!connection.inventory||connection.inventoryError)
    return {ready:false,canExecute:false,reason:connection.inventoryError||'尚未完成实际模块识别'};
   try{
    let input;
    if(page.kind==='dc'&&page.dc.bodyResource!=='None'&&page.dc.bodyResource!==page.terminals.find(row=>row.logical==='B')?.resource)
     throw Error('工程体端映射与旧 DC 方案不同，请在工程端口栏确认体端');
    const body=model.dcBodyIssue(page);
    if(body)throw Error('体端接在 '+body.port+'，直流扫描不能使用 PMU。请在上方把体端改接 SMU 或 GNDU，或设为未分配。');
    const pmuTime=page.kind==='time'&&page.timing.mode===model.TIME_PMU_MODE;
    const pulse=page.kind==='pulse'?pulseSweepPlan(page):null;
    if(pulse?.needsPort)throw Error('请为漏极分配可执行脉冲的 SMU 或 PMU 端口。');
    if(pulse?.requiresPmu)throw Error('当前脉冲参数需要 4225-PMU。请核对端口或修改扫描参数。');
    if(pulse?.settings.testMode==='smu-sweep'){
     const settings=model.timedSummary('pulse',pulse.settings);
     const {drain,gate,invalid,rpm}=smuPulseRouting(page,settings);
     if(rpm.length)throw Error('本 SMU 脉冲模块需要 SMU 直连 DUT，暂不支持通过 RPM 输出（'+rpm.join('、')+'）');
     if(invalid.length)throw Error('核对 SMU 脉冲端口：'+invalid.join('、')+'。活动漏极和栅极使用独立 SMU，源极使用 GNDU。');
     const routes=protocol.planSmURoutes(connection.inventory,connection.identity.serial,topologyProfile,[drain,gate]);
     if(routes.length)throw Error('本 SMU 脉冲模块需要 SMU 直连 DUT，暂不支持通过 RPM 输出');
     input={executionMode:'smu-pulse',settings,drain,gate};
    }else if(page.kind==='pulse'||pmuTime){
     // R-20261209-006: a dual sweep reaches the instrument as its expanded forward and return segments.
     const v=pmuTime?model.resolveTimingVoltages({...page.timing.pmu,rangeV:'auto'}):
      pulse.settings.testMode==='sweep'?model.pulseDualSettings(pulse.settings):model.resolveTimingVoltages(pulse.settings);
     const routing=pulseRouting(page,v);
     if(routing.issues.length)throw Error(pulseRouteMessage(routing.issues));
     const [resource,companion]=routing.resources;
     protocol.planSmURoutes(connection.inventory,connection.identity.serial,topologyProfile,[]);
     input={executionMode:'pulse',settings:v,summary:pmuTime?null:model.timedSummary('pulse',v),resource,wiringConfirmed:true};
     // P1-03: other terminals mapped to a directly wired SMU hold their fixed
     // bias (non-zero only; a 0 V SMU is equivalent to idle) during the pulse.
     if(v.sequenceDrainBias){
      const drain=page.terminals.find(term=>term.logical==='D')?.resource;
      if(!/^SMU[1-8]$/.test(drain||'')||page.terminals.find(term=>term.logical==='S')?.resource!=='GNDU')
       throw Error('双栅同步需要 D 直连 SMU，S 接 GNDU。');
      if(protocol.planSmURoutes(connection.inventory,connection.identity.serial,topologyProfile,[drain]).length)
       throw Error('D 经 RPM 接线，双栅同步需要直连的 SMU。');
      input.drainSnapshotRouteConfirmed=model.templateOf(page)==='dualgate-sync';
      input.smuBias=[{channel:Number(drain.slice(3)),logical:'D',voltageV:Number(v.sequenceDrainBias.voltageV),
       complianceA:Number(v.sequenceDrainBias.complianceA)}];
     }else if(v.testMode==='sweep'){
      const pulsed=new Set([v.terminal,v.secondary?.terminal,v.arbPartner?.terminal].filter(Boolean));
      const bias=page.terminals.filter(t=>/^SMU[1-8]$/.test(t.resource)&&!pulsed.has(t.logical)&&Number(t.bias)!==0);
      if(bias.some(t=>!Number.isFinite(Number(t.bias))))throw Error('SMU 固定偏置不是有效数字');
      if(bias.some(t=>t.sourceMode==='current'))throw Error('脉冲期间的 SMU 固定偏置仅支持电压源');
      if(bias.length){
       const routed=protocol.planSmURoutes(connection.inventory,connection.identity.serial,topologyProfile,bias.map(t=>t.resource));
       if(routed.length)throw Error(routed.map(r=>r.smu).join('、')+' 经 RPM 连接，PMU 脉冲期间不能同时输出 SMU 偏置；请改用直连的 SMU（如 SMU3/SMU4）');
       input.smuBias=bias.map(t=>({channel:Number(t.resource.slice(3)),logical:t.logical,voltageV:Number(t.bias),
        complianceA:Math.min(Math.max(Number(t.compliance)||1e-3,1e-9),0.1)}));
      }
     }
     // R-20261210-025: the second PMU channel of a time bias table.
     if(v.testMode==='bias-steps'&&v.biasPartner)input.arbPartner={settings:hardwareCapabilities.biasStepChannel(v,1),resource:companion,wiringConfirmed:true};
     if(v.testMode==='sequence'&&v.arbPartner&&model.mixedSinglePmu(page))input.singlePmu=true;
     else if(v.testMode==='sequence'&&v.arbPartner){const settings={...v,...v.arbPartner,rateHz:v.rateHz,arbPartner:null,secondary:null};input.arbPartner={settings,resource:companion,wiringConfirmed:true};}
     if(v.secondary&&v.testMode==='sweep'){
      const settings=model.pulseSecondarySettings({...v,xSegments:[]});
      input.secondary={settings,summary:model.timedSummary('pulse',settings),resource:companion,wiringConfirmed:true};
     }
    }else if(page.kind==='retention'&&page.timing.readType!=='legacy'&&page.timing.instrument==='pmu'){
     const routing=pulseRouting(page,{terminal:'D',channel:page.timing.channel||'1'});
     if(routing.issues.length)throw Error(pulseRouteMessage(routing.issues));
     protocol.planSmURoutes(connection.inventory,connection.identity.serial,topologyProfile,[]);
     input=pageToRetentionProgram(page,model,options.getSmuIntegration?.(),routing.resources[0]);
    }else{
     input=pageToSweepProgram(page,model,options.getSmuIntegration?.(),resource=>smuPreamp(connection,resource));
     const routes=protocol.planSmURoutes(connection.inventory,connection.identity.serial,topologyProfile,Object.values(input.sweepProgram?.terminals||{}));
     // User mode switches these RPMs to SMU itself (R-20261201-008).
     input.rpmRoutes=routes;
    }
    if(page.template==='pmu-smu-corun'){
     if(!corunTopologyConfirmed(page))throw Error('请确认 D SMU 直连且仪器由 DKTS 独占控制。');
     input={...input,executionMode:'pmu-smu-corun',corunTopology:{...corunReceipt}};
    }
    // R-20261211-018: instrument-wide SMU OV limits and PMU connection compensation.
    const instrumentSettings=options.getInstrumentSettings?.();
    if(instrumentSettings)input={...input,instrumentSettings};
    const compiled=measurement.compileSweep(input,{
     inventory:connection.inventory,capabilities:hardwareCapabilities
    });
    const protocolPolicy=hardwareCapabilities.DATABASE?.safetyPolicies?.kxci||{};
    const userMode=protocolPolicy.smuUserModeManualVerified===true&&protocolPolicy.allowUserModeOutput===true;
    const modeVerified=compiled.corun?protocolPolicy.pmuModeManualVerified===true&&protocolPolicy.allowPulseModeOutput===true&&protocolPolicy.segmentArbManualVerified===true&&protocolPolicy.allowSegmentArbOutput===true&&protocolPolicy.smuPulseKultManualVerified===true&&protocolPolicy.allowSmuPulseOutput===true:compiled.system?.retentionSmu?userMode:compiled.smuPulse?protocolPolicy.smuPulseKultManualVerified===true&&protocolPolicy.allowSmuPulseOutput===true:compiled.pulse?protocolPolicy.pmuModeManualVerified===true&&protocolPolicy.allowPulseModeOutput===true&&(!compiled.pulse.arb||protocolPolicy.segmentArbManualVerified===true&&protocolPolicy.allowSegmentArbOutput===true):compiled.system?protocolPolicy.smuSystemModeManualVerified===true&&protocolPolicy.allowSystemModeOutput===true:userMode;
    const protocolVerified=modeVerified&&(!compiled.pulse?.drainPreTriggerRead||userMode);
    let reason='';
    if(compiled.blockedReason)reason=compiled.blockedReason;
    else if(!protocolVerified)reason=compiled.smuPulse?'当前策略未开放 KULT SMU 脉冲输出':compiled.pulse?
     '当前策略未开放此 PMU 模式的实机输出':compiled.system?'当前策略未开放此仪器原生模式的实机输出':'逐点模式（KXCI 用户模式）尚未开放实机输出，请在 DC 策略中选择 Optimized（仪器原生）';
    else if(!executionAdapterAvailable)reason='当前 DKDS 宿主缺少生命周期管理的查询/停止调度器';
    else if(!compiled.physicalVerified)reason='实际模块型号、序列号或附件身份尚未完整核验';
    else if(!compiled.capabilityVerified)reason='一个或多个活动 SMU 的额定值尚未核验';
    else if(compiled.requiresInterlock)reason='当前方案需要硬件高压互锁；软件尚不能可靠读取互锁状态';
    return Object.freeze({ready:true,canExecute:compiled.canExecute&&protocolVerified&&executionAdapterAvailable,
     protocolVerified,executionAdapterAvailable,reason,compiled,input,pointCount:compiled.totalPoints,
     channels:compiled.channels,active:compiled.active,stopCapability:compiled.stopCapability,
     inventory:connection.inventory});
   }catch(error){return Object.freeze({ready:false,canExecute:false,
    reason:String(error?.message||error)});}
  }
  function prepare(page){
   try{page=model.resolveSteps(page);}catch(error){return {ready:false,canExecute:false,reason:String(error?.message||error)};}
   const base=prepareSingle(page);
   if(!isHybridPage(page)||!base.canExecute)return base;
   try{
    const policy=hardwareCapabilities.DATABASE?.safetyPolicies?.kxci||{};
    if(policy.smuUserModeManualVerified!==true||policy.allowUserModeOutput!==true)throw Error('当前 KXCI 策略不允许 SMU 段后读数');
    const scan=page.template==='pmu-smu-interleave'?model.interleavePlan(page.timing):page.stepPlan?.bursts||null;
    const input={executionMode:'routine',repeat:1,stages:planHybridStages(page,base.input,measurementScope(page,base),scan)};
    const compiled=measurement.compileSweep(input,{inventory:base.inventory,capabilities:hardwareCapabilities});
    return {...base,input,compiled,pointCount:compiled.totalPoints,canExecute:compiled.canExecute,reason:compiled.blockedReason||''};
   }catch(error){return {...base,canExecute:false,reason:String(error.message||error)};}
  }
  function prepareStress(page){
   const base=prepare({...page,stress:undefined});
   if(!base.ready)return base;
   try{
    const stages=stressStages(page,model,{prepare,scope:measurementScope,token:()=>(Date.now()+(++runSequence))%2147483646+1}),input={executionMode:'routine',repeat:1,stages},c=controller.status();
    const compiled=measurement.compileSweep(input,{inventory:c.inventory,capabilities:hardwareCapabilities});
    return {ready:true,canExecute:compiled.canExecute,pointCount:compiled.totalPoints,input,compiled,channels:compiled.channels,active:compiled.active,stopCapability:compiled.stopCapability};
   }catch(e){return {ready:false,canExecute:false,reason:String(e.message||e)};}
  }
  function prepareRoutine(pages,repeat){
   if(pages.some(p=>p.template==='pmu-smu-corun'))return {canExecute:false,reason:'并行采集当前独立运行，不能混入其他流程阶段。'};
   const legacy=Array.isArray(pages)&&pages.some(page=>page?.kind==='time'&&model.isLegacyNativeTime?.(page.timing));
   if(legacy){
    for(const page of pages){
     const issue=model.legacyPlanIssue(page);
     if(issue)return {ready:false,canExecute:false,reason:page.name+'：'+issue.message};
    }
   }
   if(Array.isArray(pages)&&pages.some(page=>page?.stress))return {ready:false,canExecute:false,reason:'应力–测量请单项运行'};
   if(!Array.isArray(pages)||!pages.length||runner.status(0).running)return {ready:false,canExecute:false,reason:'流程为空或仪器正在执行'};
   try{const stages=pages.flatMap(page=>{const p=prepare(page);if(!p.canExecute)throw Error(page.name+'：'+(p.reason||'执行前检查失败'));if(isHybridPage(page))return p.input.stages;const timed=Boolean(p.compiled.smuPulse?.timed);if(p.compiled.smuPulse&&!timed)throw Error(page.name+'：SMU 脉冲请单项运行');
    // R-20261209-035: Point By Point (KXCI user mode) also runs in routines and repeated cycles.
    if(!p.compiled.system&&!p.compiled.pulse&&!timed&&p.input.executionMode!=='user')throw Error(page.name+'：流程当前仅支持仪器原生执行');return {input:timed?{...p.input,token:(Date.now()+(++runSequence))%2147483646+1}:p.input,scope:measurementScope(page,p)};});
    const input={executionMode:'routine',repeat,stages},c=controller.status(),compiled=measurement.compileSweep(input,{inventory:c.inventory,capabilities:hardwareCapabilities});
    if(legacy&&compiled.totalPoints>model.SMU_TIMED_MAX_ROWS)throw Error('含旧时序的流程最多 '+model.SMU_TIMED_MAX_ROWS+' 点；原工程已保留');
    return {ready:true,canExecute:compiled.canExecute,pointCount:compiled.totalPoints,input,compiled,stopCapability:compiled.stopCapability};
   }catch(e){return {ready:false,canExecute:false,reason:String(e.message||e)};}
  }
  function collectRows(){
   const rows=[];let cursor=0;
   for(let page=0;page<100000;page++){
    const batch=runner.status(cursor,{rowsOnly:true});
    if(!Array.isArray(batch.rows)||!batch.rows.length)break;
    rows.push(...batch.rows);
    if(batch.nextCursor<=cursor||batch.nextCursor>=batch.totalRows)break;
    cursor=batch.nextCursor;
   }
   return rows;
  }
  function publishResult(result,projectId){
   const {scope}=result;
   const sequence=Boolean(scope?.routineSequence);
   let published=null,publishError='',benchError='';
   const paired=measurementData.pairedRunId?.(result.runId)===true;
   // Paired authority persists in the stable native run identity even
   // during deferred publication after switching back to the old project.
   const target=paired?measurementData.appendOnlyContext(ctx,()=>currentProject()===projectId):ctx;
   // A broken receipt must not suppress already-acquired rows or attempt more I/O.
   if(result.rows.length)try{
    published=(sequence?measurementData.publishSequence:measurementData.publishRun)(target,result);
    publishError=published?.errors?.join('；')||'';
   }catch(error){publishError=String(error?.message||error);}
   if(result.benchEvidence&&bench&&(!paired||!publishError))try{
    const ids=(published?.artifacts||[published]).map(t=>t?.artifactId).filter(Boolean);
    bench.publish(target,result.benchEvidence,ids,{archiveError:publishError||null});
   }catch(error){benchError=String(error?.message||error);}
   if(published)try{options.onPublished?.({result,published,kind:sequence?'sequence':'run'});}catch(error){console.warn('DKTS recovery',error);}
   return {published,publishError,benchError};
  }
  // Publication is retried only in the originating project. Keep failures
  // in the queue; deterministic artifact IDs allow an idempotent retry.
  let flushingPending=false;
  function deferResult(projectId,result){
   const pending=pendingResults.get(projectId)||[];
   if(!pending.some(item=>item.runId===result.runId))pendingResults.set(projectId,[...pending,result]);
  }
  function flushPendingResults(){
   if(flushingPending)return;
   const id=currentProject();
   const results=pendingResults.get(id);
   if(!results?.length)return;
   flushingPending=true;
   try{
    pendingResults.delete(id);
    for(const result of results){
     if(currentProject()!==id){deferResult(id,result);continue;}
     const outcome=publishResult(result,id);
     if(outcome.publishError||outcome.benchError||result.rows.length&&!outcome.published)deferResult(id,result);
     notify('measurement-data-restored',{runId:result.runId,rows:result.rows.length,benchRunId:result.benchEvidence?.runId??null,...outcome});
    }
   }finally{flushingPending=false;}
  }
  async function monitor(runId,serial,route,firmware,scope,projectId,pump,pumpError=''){
   try{
    const current=await runner.waitForCompletion();
    let benchReport=null,benchError='';
    const capture=benchCapture;benchCapture=null;
    if(capture)try{
     capture.recorder.transition(current.shutdown||'unknown');
     benchReport=bench.finish({...capture,runId,run:current,pluginVersion:options.benchPluginVersion});
    }catch(error){benchError=String(error?.message||error);}

    if(['commands-sent','not-started'].includes(current.shutdown))setSafetyMarker(null);
    saving=current.totalRows>0||Boolean(pump);
    if(saving)notify('measurement-saving');
    // Never turn a storage failure into a fictitious instrument failure or
    // suppress Data Center publication of rows already held in memory.
    let journalError=pumpError;
    if(pump){try{await pump.finish({state:current.state,shutdown:current.shutdown,totalRows:current.totalRows,finishedAt:current.finishedAt,stageResults:current.stageResults,...(current.drainPreTriggerSnapshot?{drainPreTriggerSnapshot:current.drainPreTriggerSnapshot}:{}),...(benchReport?{benchEvidence:benchReport}:{})});}catch(e){journalError=String(e?.message||e);}}
    activePump=null;
    const rows=collectRows();
    let published=null,publishError='',publicationDeferred=false;
    if(rows.length||benchReport){
     const result={runId,rows,serial,...(benchReport?{benchRunId:runId,benchEvidence:benchReport}:{}),stageResults:current.stageResults,startedAt:current.startedAt,
      finishedAt:current.finishedAt,runState:current.state,scope,
      source:{name:'KI4200A '+serial,model:'KI4200A',serial,
       firmware,transport:'KXCI TCP',route}};
     if(projectId!==currentProject()){
      deferResult(projectId,result);
      publicationDeferred=true;
     }else{
      const outcome=publishResult(result,projectId);published=outcome.published;publishError=outcome.publishError;benchError||=outcome.benchError;
      if(publishError||benchError||rows.length&&!published)deferResult(projectId,result);
     }
    }
    const smuRows=rows.filter(row=>row.source!=='4200A-KXCI-PMU');
    // R-20261211-010: PUND charges of the first PMU channel, for the status line.
    let pund=null;
    if(scope?.pund&&typeof measurementData.pundSummary==='function'){
     const main=rows.filter(row=>row.source==='4200A-KXCI-PMU'&&row.pulseResource===rows[0]?.pulseResource&&row.pulseMode==='waveform');
     try{pund=main.length?measurementData.pundMetadata(measurementData.pundSummary(main,scope.pund)):null;}catch{pund=null;}
    }
    let endurance=null;
    if(scope?.endurance&&typeof measurementData.enduranceSummary==='function'){
     const main=rows.filter(row=>row.source==='4200A-KXCI-PMU'&&row.pulseResource===rows[0]?.pulseResource&&row.pulseMode==='waveform');
     try{const e=main.length?measurementData.enduranceSummary(main,scope.endurance):null;endurance=e?measurementData.enduranceMetadata(e):null;}catch{endurance=null;}
    }
    let peLoop=null;
    if(scope?.peLoop&&typeof measurementData.peLoopSummary==='function'){
     const mode=scope.peLoop.method==='pulse-read'?'spot':'waveform';
     const main=rows.filter(row=>row.source==='4200A-KXCI-PMU'&&row.pulseResource===rows[0]?.pulseResource&&row.pulseMode===mode);
     try{const e=main.length?measurementData.peLoopSummary(main,scope.peLoop):null;peLoop=e?measurementData.peLoopMetadata(e):null;}catch{peLoop=null;}
    }
    const pointStatus=smuRows.length&&typeof measurementData.statusSummary==='function'?measurementData.statusSummary(smuRows):null;
    saving=false;monitorActive=false;
    notify('measurement-finished',{rows:rows.length,published,publishError,publicationDeferred,pointStatus,pund,endurance,peLoop,markCompliance:scope?.markCompliance===true,journalError,benchError,benchRunId:benchReport?.runId??null,commandTrace:controller.measurementTrace()});
    return Object.freeze({run:current,rows:rows.length,published,publishError,publicationDeferred,pointStatus,journalError,benchError});
   }catch(error){
    activePump=null;benchCapture=null;saving=false;monitorActive=false;
    const failure=String(error?.message||error);
    notify('measurement-finished',{rows:0,published:null,publishError:failure,commandTrace:controller.measurementTrace()});
    return Object.freeze({run:runner.status(0),rows:0,published:null,publishError:failure});
   }
  }
  async function connect(settings,sessionId){
   if(disposed)throw Error('测量运行时已释放');
   const run=runner.status(0);
   if(run.running)throw Error('测量执行期间不能重新连接仪器');
   if(unknownShutdown(run))throw Error('上次测量的输出关闭未获确认，请先到仪器现场核查。');
   const result=await controller.connect(settings||{},sessionId);
   notify('connected');
   return result;
  }
  async function inspectModules(options){
   if(disposed)throw Error('测量运行时已释放');
   const run=runner.status(0);
   if(run.running||unknownShutdown(run))throw Error('请先确认测量输出已经关闭，再枚举模块');
   const result=await controller.inspectModules(options);
   notify('modules-inspected');
   if(result.phase!=='connected')throw Error(result.diagnostic||'端口扫描过程中连接已断开');
   return result;
  }
  async function connectAndInspect(settings,sessionId){
   await connect(settings,sessionId);
   return inspectModules();
  }
  async function checkConnection(){
   const {connection,run}=status();
   if(disposed||run.running||unknownShutdown(run)||connection.phase!=='connected'||
      connection.inventoryPending||connection.verificationPending)
    return;
   const next=await controller.verifyLiveConnection();
   if(next.phase==='error')notify('connection-lost');
  }
  function startOwned(input,connection,runId,scope,description){
   hotAdmission.assertOpen();
   // Do not overwrite the active run's marker, scope or trace on a rejected start.
   const previous=runner.status(0);
   if(previous.running||monitorActive||saving||closing||unknownShutdown(previous)||maintenance)
    throw Error('已有测量正在执行、归档或关断未获确认');
   const projectId=currentProject(),serial=connection.identity.serial;
   controller.clearMeasurementTrace();
   const metadata=Object.freeze({...description,projectName:ctx.project?.current?.()?.title||'',serial});
   setSafetyMarker(metadata);
   runInfo=metadata;
   activeRunId=runId;
   runProject=projectId;runPlotProject=livePlotProject();
   const journalScope=scope.routineSequence&&Array.isArray(input.stages)?
    {...scope,stageScopes:JSON.parse(JSON.stringify(input.stages.map(stage=>stage.scope)))}:scope;
   if(bench)try{benchCapture={description:metadata,scope:journalScope,equipment:bench.equipment(connection),
    wiring:topologyProfile,protection:input.instrumentSettings??input.stages?.map(stage=>stage.input.instrumentSettings??null),recorder:bench.createRecorder()};}catch{}
   let initial;
   try{
    initial=runner.start(input,{inventory:connection.inventory,capabilities:hardwareCapabilities},'CONFIRM_WIRING_AND_OUTPUT');
   }catch(error){
    setSafetyMarker(null);
    runInfo=null;runProject=null;runPlotProject=null;activeRunId=null;benchCapture=null;
    throw error;
   }
   monitorActive=true;
   let pumpError='';
   // This opt-in seam does not change any existing host's measurement policy.
   // The factory must synchronously return a pump; storage work is asynchronous.
   if(typeof options.createAcquisitionPump==='function'){
    try{
     const durableProjectId=options.durableProjectId?.();
     if(typeof durableProjectId!=='string'||!durableProjectId.trim())throw Error('Stable project identity unavailable');
     // Stage rows carry identifiers, not their full settings. Store one immutable snapshot per
     // stage in the journal so a recovered run uses the original Outputs, axes and event grids.
     activePump=options.createAcquisitionPump({projectId:durableProjectId,runId,serial,scope:journalScope,startedAt:initial.startedAt,source:{name:'KI4200A '+serial,model:'KI4200A',serial,firmware:connection.identity?.version||'',transport:'KXCI TCP',route:connection.route}},cursor=>runner.status(cursor,{rowsOnly:true}));
     if(!activePump||typeof activePump.kick!=='function'||typeof activePump.finish!=='function')throw Error('Invalid acquisition pump');
     activePump.kick();
    }catch(e){activePump=null;pumpError=String(e?.message||e);}
   }
   monitorTask=monitor(runId,serial,connection.route,connection.identity?.version||'',scope,projectId,activePump,pumpError);
   notify('measurement-started');
   return initial;
  }
  // R-20261211-018: measure and store PMU connection compensation (KXCI Rev F 7-12).
  // Short (type 1): both channel centre conductors on a common pad. Offset current (type 3): probes lifted.
  let maintenance=false;
  async function measurePmuCompensation(card,type){
   if(disposed)throw Error('测量运行时已释放');
   const run=runner.status(0);
   if(run.running||monitorActive||saving||closing||maintenance||unknownShutdown(run))throw Error('仪器正忙或上次输出关断未确认');
   const c=controller.status();
   if(c.phase!=='connected')throw Error('请先连接 4200A');
   card=Number(card);type=Number(type);
   if(![1,2,3,4].includes(card)||![1,3].includes(type))throw Error('补偿参数无效');
   if(!(c.inventory?.slots||[]).some(slot=>slot.family==='PMU'&&slot.channel===card&&slot.physicalIdentityVerified))throw Error('PMU'+card+' 未由模块识别确认');
   const cmd=':PMU:MEASURE:CONNECTION:COMP '+(2*card-1)+', '+type;
   maintenance=true;
   controller.beginSystemProgram({setup:[cmd],reads:[],cleanup:[],rdNames:[],count:0});
   try{
    await controller.measurementExchange(':ERROR:LAST:CLEAR');
    await controller.measurementExchange(cmd);
    for(let i=0;;i++){
     const flags=measurement.parseStatusByte(await controller.measurementExchange('SP',true));
     if(flags.syntaxError)throw Error('仪器拒绝补偿指令：'+(measurement.kxciLastError(await controller.measurementExchange(':ERROR:LAST:GET',true))||'请查看 KXCI Console'));
     if(!flags.busy)break;
     if(i>=600)throw Error('补偿测量超时，请在仪器上核查');
     await wait(100);
    }
    return Object.freeze({card,type,command:cmd});
   }finally{controller.endSystemProgram();maintenance=false;notify('pmu-compensation');}
  }
  function start(page,confirmed){
   if(disposed)throw Error('测量运行时已释放');
   if(confirmed!==true)throw Error('必须经过用户确认接线、电流保护和实际仪器输出');
   if(page?.stress){
    const prepared=prepareStress(page);
    if(!prepared.ready||!prepared.canExecute)throw Error(prepared.reason||'测量方案未通过硬件安全校验');
    const runId='dkts-stress-'+Date.now()+'-'+(++runSequence);
    const initial=startOwned(prepared.input,controller.status(),runId,{routineSequence:true,routineId:page.routineId,pageId:page.id},{kind:'test',name:page.name,pageId:page.id,routineId:page.routineId});
    return Object.freeze({...initial,runId,prepared:{pointCount:prepared.pointCount,channels:prepared.channels,active:prepared.active}});
   }
   const prepared=prepare(page);
   if(!prepared.ready||!prepared.canExecute)throw Error(prepared.reason||'测量方案未通过硬件安全校验');
   const connection=controller.status();
   const runId='dkts-kxci-'+Date.now()+'-'+(++runSequence);
   const input=(prepared.compiled.smuPulse||prepared.compiled.corun)?{...prepared.input,token:(Date.now()+runSequence)%2147483646+1}:prepared.input;
   const scope=isHybridPage(page)?{routineSequence:true,routineId:page.routineId,pageId:page.id}:measurementScope(page,prepared);
   const initial=startOwned(input,connection,runId,scope,{kind:'test',name:page.name,pageId:page.id,routineId:page.routineId});
   return Object.freeze({...initial,runId,prepared:{pointCount:prepared.pointCount,channels:prepared.channels,active:prepared.active}});
  }
  function startRoutine(pages,repeat,confirmed,routineName='',privateIdentity=null){
   if(disposed||confirmed!==true)throw Error('必须确认流程接线及实际输出');
   if(privateIdentity!==null&&(!privateIdentity||Object.keys(privateIdentity).length!==1||!Object.hasOwn(privateIdentity,'pairedRunToken')||
     typeof privateIdentity.pairedRunToken!=='string'||!/^[a-f0-9]{32}$/.test(privateIdentity.pairedRunToken)||/^0+$/.test(privateIdentity.pairedRunToken)))
    throw Error('Invalid paired run identity');
   const p=prepareRoutine(pages,repeat);
   if(!p.canExecute)throw Error(p.reason||'流程校验失败');
   const connection=controller.status();runSequence++;
   const runId=privateIdentity?'dkts-routine-paired-'+privateIdentity.pairedRunToken:'dkts-routine-'+Date.now()+'-'+runSequence;
   const initial=startOwned(p.input,connection,runId,{routineSequence:true,routineId:pages[0].routineId},
    {kind:'routine',name:routineName,routineId:pages[0].routineId});
   return {...initial,runId};
  }
  function stop(){
   const before=runner.status(0);
   if(before.state!=='running')return before;
   const result=runner.stop();
   try{benchCapture?.recorder.stopRequested();}catch{}
   notify('measurement-stopping');
   return result;
  }
  async function prepareToClose(){
   if(hotUpdateTransportProtected()&&!runner.status(0).running&&!monitorTask)return !unknownShutdown(runner.status(0));
   closing=true;
   stop();
   if(monitorTask)await monitorTask;
   const safe=!unknownShutdown(runner.status(0));
   if(!safe)closing=false;
   return safe;
  }
  async function disconnect(){
   stop();
   if(monitorTask)await monitorTask;
   if(unknownShutdown(runner.status(0)))
    throw Error('仪器输出关闭未获确认。请在仪器现场检查并手动关闭输出。');
   const result=await controller.disconnect();
   notify('disconnected');
   return result;
  }
  function acknowledgeShutdown(confirmed){
   const run=runner.status(0);
   if(confirmed!==true||run.running||saving||closing||!unknownShutdown(run))return false;
   runner.acknowledgeShutdown();
   setSafetyMarker(null);
   notify('shutdown-acknowledged');
   return true;
  }
  // A run is readable for this tab up to (but not after) publication,
  // including the journal's asynchronous flush. Recheck on every page read.
  const ownsLivePlot=runId=>!disposed&&!!runId&&activeRunId===runId&&
   (monitorActive||saving)&&currentProject()===runProject&&livePlotProject()===runPlotProject;
  function livePlotState(runId){
   if(!ownsLivePlot(runId))return null;
   const link=runner.plotReadState();
   return link&&{...link,runId,pageId:runInfo?.pageId||null,routineId:runInfo?.routineId||null};
  }
  function readLivePlotRows(runId,range){
   return ownsLivePlot(runId)?runner.readPlotRows(range):null;
  }
  function telemetry({runId,after=0,limit=40}={}){
   if(!activeRunId||runId!==activeRunId||currentProject()!==runProject)throw Error('当前工程没有匹配的测量执行记录');
   if(!Number.isSafeInteger(after)||after<0||!Number.isSafeInteger(limit)||limit<1||limit>64)
    throw Error('无效的指令反馈游标或条数');
   return {runId,...controller.exchangeRecords(after,limit)};
  }
  function waitForCompletion(){return monitorTask||Promise.resolve(null);}
  async function dispose(){
   // Old retained and unopened staged runtime teardown must never stop or
   // disconnect a native socket reserved for successor/rollback.
   if(hotUpdateTransportProtected())return prepareToClose();
   if(disposed)return true;
   if(!await prepareToClose())return false;
   await runner.dispose();
   await controller.dispose();
   disposed=true;
   return true;
  }
  const privateCopy=value=>JSON.parse(JSON.stringify(value));
  const canonicalPrivate=value=>{
   if(value===null||typeof value==='string'||typeof value==='boolean'||typeof value==='number'&&Number.isFinite(value))return JSON.stringify(value);
   if(Array.isArray(value))return '['+value.map(canonicalPrivate).join(',')+']';
   if(value&&typeof value==='object')return '{'+Object.keys(value).filter(key=>value[key]!==undefined).sort().map(key=>JSON.stringify(key)+':'+canonicalPrivate(value[key])).join(',')+'}';
   throw Error('Invalid private runtime adoption state');
  };
  const samePrivate=(a,b)=>{try{return canonicalPrivate(a)===canonicalPrivate(b);}catch{return false;}};
  function runtimeWitness(){return privateCopy({sharedSessionIds:[...sharedSessions].sort(),topologyProfile,corunReceipt});}
  function validRuntimeWitness(row,state){
   if(!row||!Array.isArray(row.sharedSessionIds)||row.sharedSessionIds.length!==1||row.sharedSessionIds[0]!==state?.connection?.sessionId||
      state.phase!=='connected'||!state.identity?.serial||!hasShared())return false;
   try{
    if(canonicalPrivate(row).length>32768)return false;
    const serial=state.identity.serial,inventory=state.inventory,profile=row.topologyProfile,receipt=row.corunReceipt;
    if(profile!==null){
     if(!inventory||profile.serial!==serial||profile.signature!==protocol.topologySignature(inventory,serial)||
       !samePrivate(profile.links,protocol.confirmTopology(inventory,serial,profile.links).links))return false;
    }
    if(receipt!==null){
     if(!inventory||receipt.serial!==serial||receipt.sessionId!==state.connection.sessionId||receipt.verified!==true||
       receipt.signature!==protocol.topologySignature(inventory,serial)||receipt.smuDirect!==true||receipt.rpmMappingComplete!==true||
       !Array.isArray(receipt.channels)||receipt.channels.length!==2||new Set(receipt.channels.map(c=>c.channel)).size!==2||
       !receipt.channels.every(c=>[1,2].includes(c.channel)&&c.card===receipt.pmuCard))return false;
     const ports=protocol.portCatalog(inventory),rpms=ports.filter(p=>p.hasRpm);
     if(rpms.length&&profile===null)return false;
     const verified=protocol.confirmTopology(inventory,serial,profile?.links||[]);
     const smu='SMU'+receipt.smu;
     if(!ports.some(p=>p.id===smu&&p.family==='SMU'&&p.verified)||verified.links.some(l=>l.smu===smu)||
       !receipt.channels.every(c=>ports.some(p=>p.id==='PMU'+c.card+'-'+c.channel&&p.verified&&Boolean(p.hasRpm)===c.rpm))||
       !samePrivate(receipt.rpmMappedSmu,verified.links.filter(l=>l.smu!=='None').map(l=>Number(l.smu.slice(3)))))return false;
    }
    return true;
   }catch{return false;}
  }
  // All measured-data publication, execution, teardown and native ownership
  // gates must be idle before even a local transfer lease is possible.
  const preflightOwnerKeys=['pluginId','ownerId','projectId','tabId','activityId','sessionId','documentGeneration','version'];
  const exactPreflightOwner=(a,b)=>!!a&&!!b&&preflightOwnerKeys.every(k=>typeof a[k]==='string'&&a[k]&&a[k]===b[k]);
  function logicalHotIdle(owner,held=false){
   const s=status({summary:true});
   const ordinaryIdle=!disposed&&!closing&&!saving&&!maintenance&&!monitorActive&&!activePump&&!flushingPending&&
    pendingResults.size===0&&!s.connection.inventoryPending&&!s.connection.verificationPending&&s.run.running===false&&!s.shutdownUnknown;
   if(!ordinaryIdle)return false;
   if(s.connection.phase==='disconnected')return sharedSessions.size===0&&!s.connection.sessionId&&(!options.hotUpdateStaged||!controller.pendingConnectionAdoption());
   if(s.connection.phase!=='connected'||sharedSessions.size!==1||!sharedSessions.has(s.connection.sessionId)||!hasShared())return false;
   if(owner)return controller.canPreflightConnectionAdoption(owner,{held})&&validRuntimeWitness(runtimeWitness(),{phase:'connected',connection:{sessionId:s.connection.sessionId},identity:s.connection.identity,inventory:s.connection.inventory});
   return Boolean(adoptionReceipt)&&controller.hotUpdateCandidatePrepared()&&samePrivate(runtimeWitness(),adoptionReceipt.runtimeState);
  }
  const hotAdmission=createHotUpdateAdmission(owner=>logicalHotIdle(owner),{staged:options.hotUpdateStaged===true,authorityPublished:()=>options.hotUpdateAuthorityPublished?.()===true&&(!adoptionReceipt||!controller.hotUpdateTransportProtected())});
  function hotUpdateTransportProtected(){return sourceTransportRetired||controller.hotUpdateTransportProtected()||hotAdmission.held();}
  const preflightProof=()=>privateCopy({connection:controller.status(),runtime:runtimeWitness()});
  function verifyPreflight(row){
   try{return sourcePreflight===row&&row.phase==='held'&&logicalHotIdle(row.owner,true)&&samePrivate(preflightProof(),row.proof);}catch{return false;}
  }
  function releasePreflight(row,upgraded){
   if(sourcePreflight!==row||row.phase!==(upgraded?'upgraded':'held'))return false;
   // A refused upgrade can still have acquired a private native lease.
   // After native abort authorizes release, the original preflight closure
   // must reconcile that lease BEFORE lifting local acquisition inhibition.
   if(row.nativeLease){
    if(sourceConnectionLease!==row.nativeLease||!row.nativeLease.release())return false;
    if(controller.hotUpdateRetired()){sourceTransportRetired=true;row.phase='retired';return true;}
    sourceConnectionLease=null;row.nativeLease=null;
   }
   if(!row.gate.release())return false;
   sourcePreflight=null;row.phase='released';return true;
  }
  function prepareMainHotUpdatePreflight(owner){
   if(sourcePreflight||!exactPreflightOwner(owner,owner)||!logicalHotIdle(owner))return {ready:false};
   const gate=hotAdmission.prepare(owner);if(!gate.ready)return gate;
   // Process/document-local opaque ID, authenticated by Core's exact owner
   // binding. No native nonce/reserve/connection command is invoked here.
   let proof;try{proof=preflightProof();}catch{gate.release();return {ready:false};}
   const row={owner:Object.fromEntries(preflightOwnerKeys.map(k=>[k,owner[k]])),preflightId:'dkts-preflight-'+Date.now()+'-'+(++preflightSequence),gate,phase:'held',nativeLease:null,proof};
   sourcePreflight=row;
   return Object.freeze({ready:true,owner:privateCopy(row.owner),preflightId:row.preflightId,
    verify:()=>verifyPreflight(row),release:()=>releasePreflight(row,false)});
  }
  function prepareHotUpdate(owner,preflightId){
   const row=sourcePreflight;
   if(!row){
    // Existing no-socket route is compatible. A connected renderer must
    // NEVER use the old native-pause-first path (active between exchanges).
    if(preflightId!==undefined||controller.status().phase!=='disconnected')return {ready:false};
    return hotAdmission.prepare(owner);
   }
   if(preflightId!==row.preflightId||!exactPreflightOwner(owner,row.owner)||!verifyPreflight(row)||row.nativeLease)return {ready:false};
   if(controller.status().phase==='disconnected'){
    row.phase='upgraded';
    return Object.freeze({ready:true,owner:privateCopy(row.owner),preflightId:row.preflightId,
     verify:()=>sourcePreflight===row&&row.phase==='upgraded'&&logicalHotIdle(row.owner,true)&&samePrivate(preflightProof(),row.proof),
     release:()=>releasePreflight(row,true)});
   }
   // Only now may the authenticated native source grant be consulted.
   const lease=controller.prepareConnectionAdoption(owner);
   if(!lease.ready)return {ready:false}; // original preflight remains valid for abort
   row.nativeLease=lease;sourceConnectionLease=lease;
   const witness={...lease.witness,runtimeState:runtimeWitness()};
   if(!validRuntimeWitness(witness.runtimeState,witness.state)||!samePrivate(preflightProof(),row.proof)){
    // Original preflight release remains responsible for this exact acquired
    // native lease on abort; do not return a falsely consumed preflight ID.
    return {ready:false,reason:'reconcile-required'};
   }
   row.phase='upgraded';
   return Object.freeze({ready:true,owner:privateCopy(row.owner),preflightId:row.preflightId,connectionAdoption:privateCopy(witness),
    verify:()=>sourcePreflight===row&&row.phase==='upgraded'&&controller.verifyConnectionAdoption(lease.witness)&&samePrivate(runtimeWitness(),witness.runtimeState),
    release:()=>releasePreflight(row,true)});
  }
  function restoreConnectionAdoption(receipt){
   if(adoptionReceipt!==null)return samePrivate(adoptionReceipt,receipt)&&controller.hotUpdateCandidatePrepared()&&samePrivate(runtimeWitness(),receipt.runtimeState);
   if(!options.hotUpdateStaged||sharedSessions.size!==0||!validRuntimeWitness(receipt?.runtimeState,receipt?.state)||!controller.restoreConnectionAdoption(receipt))return false;
   adoptionReceipt=privateCopy(receipt);sharedSessions.add(receipt.state.connection.sessionId);
   topologyProfile=privateCopy(receipt.runtimeState.topologyProfile);corunReceipt=privateCopy(receipt.runtimeState.corunReceipt);
   return true;
  }
  function acknowledgeConnectionAdoption(receipt){
   return adoptionReceipt!==null&&samePrivate(adoptionReceipt,receipt)&&samePrivate(runtimeWitness(),receipt.runtimeState)&&controller.acknowledgeConnectionAdoption(receipt);
  }
  function rollbackConnectionAdoption(receipt){
   if(adoptionReceipt!==null&&!samePrivate(adoptionReceipt,receipt))return false;
   if(!controller.rollbackConnectionAdoption(receipt))return false;
   adoptionReceipt=privateCopy(receipt);sharedSessions.clear();topologyProfile=null;corunReceipt=null;return true;
  }
  const admitted=fn=>(...args)=>hotAdmission.invoke(fn,...args);
  return Object.freeze({prepareMainHotUpdatePreflight,prepareHotUpdate,hotUpdateHeld:hotUpdateTransportProtected,hotUpdateTransportProtected,hotUpdateRetired:()=>sourceTransportRetired||controller.hotUpdateRetired(),restoreConnectionAdoption,acknowledgeConnectionAdoption,rollbackConnectionAdoption,
   hotUpdateStaged:hotAdmission.staged,commitHotUpdateStage:hotAdmission.commitStage,publishHotUpdateStage:hotAdmission.publishStage,rollbackHotUpdateStage:hotAdmission.rollbackStage,
   smuPreamp:resource=>smuPreamp(controller.status(),resource),flushPendingResults:admitted(flushPendingResults),prepareToClose,acknowledgeShutdown:admitted(acknowledgeShutdown),connect:admitted(connect),inspectModules:admitted(inspectModules),connectAndInspect:admitted(connectAndInspect),checkConnection:admitted(checkConnection),disconnect:admitted(disconnect),
   currentTcp:admitted(()=>hasShared()?shared('current'):null),
   prepare:page=>page?.stress?prepareStress(page):prepare(page),prepareRoutine,measurePmuCompensation:admitted(measurePmuCompensation),start:admitted(start),startRoutine:admitted(startRoutine),stop,status,livePlotState,readLivePlotRows,telemetry,waitForCompletion,dispose,setTopologyProfile,topologyReceipt,confirmWiring,confirmCorunTopology,corunTopologyConfirmed,clearCorunTopology,resolvePulsePort,pulseRouting,pulseSweepPlan,smuPulseRouting,
   drainFixedCurrentRanges:(resource,voltage,compliance)=>{
    const connection=controller.status(),channel=/^SMU([1-8])$/.exec(resource||'');
    if(connection.phase!=='connected'||connection.verificationPending||connection.inventoryPending||
       connection.inventoryError||!channel||!String(voltage??'').trim())return null;
    const slots=connection.inventory?.slots?.filter(row=>row.family==='SMU'&&row.channel===Number(channel[1]));
    if(slots?.length!==1||!slots[0].physicalType||!slots[0].physicalIdentityVerified||!slots[0].ratingsVerified)return null;
    try{return hardwareCapabilities.drainFixedCurrentRanges(hardwareCapabilities.getSmuLimits(slots[0],voltage,compliance),compliance);}
    catch{return [];}
   },
   currentRanges:(resource,voltagePeaks)=>hardwareCapabilities.verifiedCurrentRanges(
    controller.status(),resource,voltagePeaks)});
 }
 const api=Object.freeze({createHotUpdateAdmission,createHotUpdateCandidate,stressStages,createRuntime,planHybridStages,pageToSweepProgram,pageToBasicProgram,pulseRouteMessage,smuPulsePorts});
 window.DKDSPluginModules.define(OWNER,'measurementRuntime',api,{replace:true});
})();

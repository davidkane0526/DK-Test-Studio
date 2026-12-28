(() => {
  'use strict';
  // KXCI Rev. F (4200A-KXCI-907-01F), section 5: US / DV / TI / TV / RG / RI. Commands are sent as
  // NUL-terminated ASCII. User mode executes each point on the instrument;
  // values returned by TI, not planned voltages, constitute measured data.
  const ROLES=Object.freeze(['source','drain','gate','body']);
  function integer(v,label,min,max){
    const n=Number(v);
    if(!Number.isSafeInteger(n)||n<min||n>max)throw Error(label+' 无效');
    return n;
  }
  function number(v,label){
    const n=Number(v);
    if(!Number.isFinite(n))throw Error(label+' 不是有限数值');
    return n;
  }
  function numeric(v){
    const n=number(v,'KXCI 数值');
    return systemNumber(n);
  }
  function channelNumber(name){
    const m=/^SMU([1-9])$/.exec(String(name||''));
    return m?Number(m[1]):null;
  }
  function eachAxisPoint(axis,callback){
    let position=0;
    for(let s=0;s<axis.segments.length;s++){
      const seg=axis.segments[s];
      for(let i=0;i<seg.points;i++){
        const voltage=i===seg.points-1?seg.stopV:gridLevel(seg.startV+i*seg.stepV,seg.stepV);
        callback(Object.freeze({voltageV:voltage,rangeA:seg.rangeA,
          delayMs:seg.delayMs??axis.delayMs,segmentIndex:s+1,position:position++}));
      }
    }
  }
  // R-20261211-019: a function Generator's level at one X/P point, from the table the plan carries.
  const generatorTables=new WeakMap();
  function generatorLevel(g,xv,pv){
    let table=generatorTables.get(g);
    if(!table){
      table=new Map(g.table.map(([x,p,v])=>[Number(x).toPrecision(10)+'|'+(p===null?'':Number(p).toPrecision(10)),v]));
      generatorTables.set(g,table);
    }
    const level=table.get(Number(xv).toPrecision(10)+'|'+(pv===null?'':Number(pv).toPrecision(10)));
    if(level===undefined)throw Error('函数 Generator 在 X='+xv+(pv===null?'':' P='+pv)+' 没有电平');
    return level;
  }
  function pointOnAxis(axis,index){
    let offset=index;
    for(let segmentIndex=0;segmentIndex<axis.segments.length;segmentIndex++){
      const segment=axis.segments[segmentIndex];
      if(offset<segment.points)return Object.freeze({
        voltageV:offset===segment.points-1?segment.stopV:
          gridLevel(segment.startV+offset*segment.stepV,segment.stepV),
        rangeA:segment.rangeA,delayMs:segment.delayMs??axis.delayMs,
        segmentIndex:segmentIndex+1,position:index
      });
      offset-=segment.points;
    }
    throw new RangeError('KXCI sweep point index outside axis');
  }
  function* points(plan){
    // Keep the nested scan lazy. A valid program may contain many segments,
    // repeats and outer loops; prebuilding complete X/P point arrays needlessly
    // allocates the whole run before the first instrument command.
    const x=plan.xSweep,p=plan.pSweep;
    const pCount=p?p.points:1;
    for(let cycle=1;cycle<=plan.loops;cycle++){
      for(let pRepeat=1;pRepeat<=(p?.repeats||1);pRepeat++){
        for(let pi=0;pi<pCount;pi++){
          const pp=p?pointOnAxis(p,pi):null;
          for(let xRepeat=1;xRepeat<=x.repeats;xRepeat++){
            for(let xi=0;xi<x.points;xi++){
              const xp=pointOnAxis(x,xi),voltages={...plan.fixedVoltages,
                [x.terminal]:xp.voltageV};
              if(pp)voltages[p.terminal]=pp.voltageV;
              // R-20261211-012: point-by-point Generator: the follower is k·X + b at each point.
              for(const [role,g] of Object.entries(plan.generators||{}))
                voltages[role]=g.table?generatorLevel(g,xp.voltageV,pp?pp.voltageV:null):
                  Number((g.ratio*xp.voltageV+g.offset).toPrecision(12));
              yield {cycle,pRepeat,pPoint:pi+1,xRepeat,xPoint:xi+1,
                xSegment:xp.segmentIndex,pSegment:pp?.segmentIndex||null,
                xVoltageV:xp.voltageV,pVoltageV:pp?.voltageV??null,
                voltages,rangeX:xp.rangeA,rangeP:pp?.rangeA||'auto',
                delayMs:xp.delayMs,pDelayMs:pp?.delayMs??0,
                changedP:xi===0&&xRepeat===1};
            }
          }
        }
      }
    }
  }
// R-20261210-020: start+i*step leaves float residue (2.3−23·0.1 = −4.44e-16); toPrecision keeps it.
// A level within a billionth of a step of zero is zero; others keep 12 significant digits.
const gridLevel=(value,step)=>Math.abs(value)<=Math.abs(step)*1e-9?0:Number(Number(value).toPrecision(12));
function systemNumber(value){
 const n=Number(value);if(!Number.isFinite(n))throw Error('KXCI number is not finite');
 if(n===0)return '0';
 const candidates=[String(n),...Array.from({length:12},(_,i)=>n.toExponential(11-i))].map(v=>v.replace(/e/i,'E').replace(/E\+/,'E+').replace(/(\.\d*?[1-9])0+(?=E)/,'$1').replace(/\.0+(?=E)/,''));
 const result=candidates.find(v=>v.length<=12&&Math.abs(Number(v)-n)<=Math.abs(n)*1e-7);
 if(!result)throw Error('KXCI 12-character numeric format cannot represent '+n);
 return result;
}
// User mode (point-by-point) on RPM-attached SMUs: the same route checks as
// System Mode. The executor switches these RPMs to SMU before US and back to
// PMU after the outputs are off (R-20261201-008).
function checkUserRpmRoutes(routes,active,channels,inventory){
 const installed=inventory?.slots||[];
 for(const route of routes){
  if(!(/^PMU[1-9]-[12]$/.test(route?.pmu)&&/^SMU[1-8]$/.test(route?.smu)&&Number.isInteger(route?.pulseChannel)&&route.pulseChannel>=1&&route.pulseChannel<=8))throw Error('RPM 路由无效');
  if(!active.some(role=>'SMU'+channels[role]===route.smu))throw Error('RPM 目标 SMU 不在任务中');
  const m=/^PMU([1-9])-([12])$/.exec(route.pmu);
  if(!installed.some(s=>s.family==='PMU'&&s.channel===Number(m[1])&&s.rpmChannels?.includes(Number(m[2]))&&s.physicalIdentityVerified===true))throw Error('RPM 未由模块识别确认');
  if(route.pulseChannel!==2*(Number(m[1])-1)+Number(m[2]))throw Error('脉冲通道编号不一致');
 }
 return Object.freeze(routes.map(route=>Object.freeze({pmu:route.pmu,smu:route.smu,pulseChannel:route.pulseChannel})));
}
function compileSystemPlan(compiled,input,inventory){
 const {plan,channels,active}=compiled,timing=input.timeProgram||null;
 const assert=(v,m)=>{if(!v)throw Error(m);};
 const fmt=systemNumber,setup=['EM 1,0','BC','DE'];
 // Startup defaults can activate unselected channels (Rev F 5-7).
 // Use KCon logical assignments, not chassis slot indices.
 const installed=inventory?.slots||[];
 assert(installed.length>0,'System Mode 需要实际 KCon 模块清单');
 const disable=[...new Set(installed.filter(s=>['SMU','VS','VM'].includes(s.family)&&Number.isInteger(s.channel)&&s.channel>=1&&s.channel<=9)
 .map(s=>(s.family==='SMU'?'CH':s.family)+s.channel))];
 assert(active.every(r=>disable.includes('CH'+channels[r])),'活动通道未在实际模块中确认');
 setup.push(...disable);
 const x=plan.xSweep,p=plan.pSweep,generators=plan.generators||{},followers=plan.listFollowers||{},timeList=input.timeList||null,dcList=input.dcList||null;
 assert(x.repeats===1||timing,'System Mode 暂不支持 Xsweep 重复嵌套，请用整体 Cycles');
 assert(!p||p.repeats===1,'System Mode 暂不支持 Psweep 重复嵌套');
 const current=r=>plan.sourceModes?.[r]==='current';
 const levels=(axis,s)=>current(axis.terminal)?[s.startA,s.stopA,s.stepA]:[s.startV,s.stopV,s.stepV];
 // Round step products to 12 significant digits: 0.1*3 must record 0.3, not 0.30000000000000004.
 const axisValues=axis=>axis.segments.flatMap(s=>{const [a,b,c]=levels(axis,s);return Array.from({length:s.points},(_,i)=>i===s.points-1?b:gridLevel(a+i*c,c));});
 const compliance=r=>current(r)?plan.portSettings[r].complianceV:plan.portSettings[r].complianceA;
 const axisCount=axis=>axis.segments.reduce((sum,s)=>sum+s.points,0);
 const count=timing?timing.count:axisCount(x)*(p?axisCount(p):1);
 assert(Number.isInteger(count)&&count>=1&&count<=4096,'Rev F ME/NR：单次仪器任务最多 4096 个采样点');
 assert(plan.loops>=1&&Number.isSafeInteger(plan.loops),'循环数无效');
 assert(axisCount(x)<=4096&&(!p||axisCount(p)<=32),'原生单次任务轴长度超过手册限制');
 const xValues=axisValues(x),pValues=p?axisValues(p):[];
 if(timeList){assert(!timing&&!p&&!Object.keys(generators).length&&Array.isArray(timeList.segmentIndices)&&timeList.segmentIndices.length===count&&timeList.segmentIndices.every((v,i,a)=>Number.isSafeInteger(v)&&v>=1&&(i?v===a[i-1]||v===a[i-1]+1:v===1)),'时间列表索引无效');}
 if(dcList){assert(!timeList&&!timing&&!p&&Number.isSafeInteger(dcList.xCount)&&dcList.xCount>=1&&count%dcList.xCount===0&&(!dcList.pRole||followers[dcList.pRole]&&dcList.pMode===plan.sourceModes[dcList.pRole]&&dcList.pValues.length===count&&dcList.pValues.every((v,i)=>v===followers[dcList.pRole].values[i])),'Generator 列表索引无效');}
 const definitionOrder=timeList||dcList?[x.terminal,...active.filter(r=>r!==x.terminal)]:active;
 for(const r of definitionOrder){
  const setting=plan.portSettings[r],axis=x.terminal===r?x:p?.terminal===r?p:null;
  assert(setting.rangeMode!=='fixed'&&(!axis||axis.segments.every(s=>s.rangeA==='auto')),'System Mode 的 RI 不能保证整个 sweep 固定档位；请使用 Auto / 最低自动量程');
  setup.push("CH"+channels[r]+",'V"+channels[r]+"','I"+channels[r]+"',"+(current(r)?2:1)+","+(timing?3:r===x.terminal||followers[r]?1:r===p?.terminal?2:generators[r]?4:3));
 }
 const rpmRoutes=input.rpmRoutes||[];
 for(const route of rpmRoutes){
  assert(/^PMU[1-9]-[12]$/.test(route.pmu)&&/^SMU[1-8]$/.test(route.smu)&&Number.isInteger(route.pulseChannel)&&route.pulseChannel>=1&&route.pulseChannel<=8,'RPM 路由无效');
  assert(active.some(r=>'SMU'+channels[r]===route.smu),'RPM 目标 SMU 不在任务中');
  const m=/^PMU([1-9])-([12])$/.exec(route.pmu);
  assert(installed.some(s=>s.family==='PMU'&&s.channel===Number(m[1])&&s.rpmChannels?.includes(Number(m[2]))&&s.physicalIdentityVerified===true),'RPM 未由模块识别确认');
  assert(route.pulseChannel===2*(Number(m[1])-1)+Number(m[2]),'脉冲通道编号不一致');
 }
 setup.push('SS');
 if(rpmRoutes.length){
  setup.push('ZE');
  for(const route of rpmRoutes)setup.push(':PMU:OUTPUT:STATE '+route.pulseChannel+',0','RP '+route.pmu+', 2');
 }
 for(const r of active){
  const ch=channels[r],setting=plan.portSettings[r],limit=compliance(r);
  if(generators[r]){
   const g=generators[r];assert(!timing,'Generator 不用于固定偏置');setup.push('RT '+fmt(g.ratio)+','+ch,'FS '+fmt(g.offset)+','+ch,'CM '+fmt(limit)+','+ch);
  }else if(timing||r!==x.terminal&&r!==p?.terminal&&!followers[r]){
   setup.push((current(r)?'IC':'VC')+ch+','+fmt(current(r)?plan.fixedCurrents[r]:plan.fixedVoltages[r])+','+fmt(limit));
  }
  setup.push('ST '+ch+',1');
 }
 if(timing){
  assert(!p&&xValues.length===1,'固定偏置时间测试不能包含电压扫描');
  assert(timing.startS>=0&&timing.startS<=100,'WT 允许 0–100 s');
  assert(timing.intervalS>=0&&timing.intervalS<=10,'IN 允许 0–10 s 的读数后等待');
  assert(plan.loops===timing.cycles&&count===x.repeats,'采样计数与循环不一致');
 }else{
  const delays=new Set(x.segments.map(s=>s.delayMs??x.delayMs));
  assert(delays.size===1,'单次原生扫描要求各段使用同一个 DT');
  const delay=[...delays][0]/1000;
  assert(delay>=0&&delay<=6.553,'DT 范围 0–6.553 s');
  const hold=input.systemHoldS??0;
  assert(Number.isFinite(hold)&&hold>=0&&hold<=655.3,'HT 范围 0–655.3 s（Rev F 5-16）');
  setup.push('DT '+fmt(delay),'HT '+fmt(hold));
  const seg=x.segments[0],linear=!timeList&&!dcList&&x.segments.length===1&&seg.points>=2&&seg.points<=1024&&Math.abs(levels(x,seg)[2])<=(current(x.terminal)?1.05:210)&&
    (current(x.terminal)||levels(x,seg).every(v=>v===0||Math.abs(v)>=0.001));
  assert(!Object.keys(generators).length||linear,'原生 Generator 当前核验线性 VAR1；列表或非线性需要另行验收');
  if(linear)setup.push((current(x.terminal)?'IR1,':'VR1,')+[...levels(x,seg),compliance(x.terminal)].map(fmt).join(','));
  else{
   assert(!p,'当前仅核验了单轴 VL 与线性 VAR1/VAR2；非线性嵌套需要独立核验');
   setup.push((current(x.terminal)?'IL':'VL')+channels[x.terminal]+',1,'+fmt(compliance(x.terminal))+','+xValues.map(fmt).join(','));
   for(const [role,follower] of Object.entries(followers))setup.push((current(role)?'IL':'VL')+channels[role]+',0,'+fmt(compliance(role))+','+follower.values.map(fmt).join(','));
  }
  if(p){
   assert(p.segments.length===1&&pValues.length<=32,'VAR2 单次最多 32 个线性步进');
   const s=p.segments[0];
   const [start,stop,step]=levels(p,s);
   assert(current(p.terminal)||[start,step].every(v=>v===0||Math.abs(v)>=0.001),'VP 小于 1 mV 的非零值可能被仪器归零');
   assert(Math.abs(step)<=(current(p.terminal)?1.05:210),'外层扫描步长超出原厂指令范围');
   assert((s.delayMs??p.delayMs)===0,'VAR2 独立延迟未映射到原生扫描');
   setup.push((current(p.terminal)?'IP ':'VP ')+[start,step,s.points,compliance(p.terminal)].map(fmt).join(','));
  }
 }
 // Keep automatic range flooring explicit instead of inheriting earlier tasks.
 for(const r of active){
  const setting=plan.portSettings[r],slot=installed.find(s=>s.family==='SMU'&&s.channel===channels[r]);
  if(current(r))continue; // RG sets current measurement floor, not voltage range.
  const floor=setting.rangeMode==='limited-auto'?Number(setting.rangeA):slot?.preamplifier?1e-9:1e-7;
  setup.push('RG '+channels[r]+','+fmt(floor));
 }
 const integration=timing?.integration||input.systemIntegration||'IT2';
 assert(['IT1','IT2','IT3'].includes(integration),'测量速度无效');
 // EC: exit the test on compliance only when the user chose Stop; the instrument default is to continue.
 setup.push('EC '+(input.stopOnCompliance===false?0:1),integration,'RS 7','SM','DM2');
 if(timing)setup.push('WT '+fmt(timing.startS),'IN '+fmt(timing.intervalS),'NR '+count);
 const available=active.flatMap(r=>[{name:'V'+channels[r],role:r,quantity:'V'},{name:'I'+channels[r],role:r,quantity:'I'}]);
 const short={source:'s',drain:'d',gate:'g',body:'b'};
 // R-20261209-012: read only what Outputs (and a custom target) name; nothing is added on the user's behalf.
 const outputs=(input.requestedOutputs||[]).filter(Boolean);
 const required=new Set([...(outputs.length?outputs:['Id']),...(input.plotSignals||[])]);
 const key=s=>s.quantity+short[s.role];
 assert([...required].every(name=>available.some(s=>key(s)===name)),'测量目标未分配实际 SMU');
 const signals=available.filter(s=>required.has(key(s)));
 assert(signals.length<=6,'LI 最多 6 项测量函数；请减少 Outputs 中的信号');
 setup.push('LI '+signals.map(s=>"'"+s.name+"'").join(','),'MD');
 // Checked on 4200A 1498377: DO 'V1T' only answers ACK (no data), while
 // RD 'CH1T' returns the timestamps. Use the Rev F CH<n>T name for DO as well.
 const timestampRole=timeList?.timestampRole??'drain';
 if(timeList?.timestampRole!==undefined)
  assert(input.smuListPulse?.engine==='native-list'&&input.executionMode==='system'&&input.pageKind==='time'&&timestampRole===x.terminal&&active.includes(timestampRole)&&Number.isInteger(channels[timestampRole]),'主从列表时间戳必须使用实际主 SMU');
 const timestamp='CH'+channels[timestampRole]+'T';
 const reads=[...signals.map(s=>"DO '"+s.name+"'"),"DO '"+timestamp+"'"];
 // Rev F 5-20 ST standby only applies when a test completes; 5-26 ZE turns all
 // SMU outputs off. Always send SS+ZE after ME4, then return RPMs to pulse.
 const cleanup=['MD','ME4','SS','ZE',...rpmRoutes.map(r=>'RP '+r.pmu+', 0'),'DE',...active.map(r=>'CH'+channels[r])];
 // Only these exact validated setup/read/stop strings may pass the internal
 // transport lease. RD indices are separately bounded by count.
 return Object.freeze({setup:Object.freeze(setup),reads:Object.freeze(reads),signals:Object.freeze(signals),timestamp,cleanup:Object.freeze(cleanup),count,cycles:plan.loops,xValues,pValues,active,channels,rpmRoutes:Object.freeze(rpmRoutes.slice()),xRole:x.terminal,pRole:p?.terminal||null,xMode:current(x.terminal)?'current':'voltage',pMode:p?(current(p.terminal)?'current':'voltage'):null,requestedOutputs:input.requestedOutputs||['Id'],timing,dcList:dcList?Object.freeze({...dcList,pValues:Object.freeze(dcList.pValues.slice()),multiChannel:Object.keys(followers).length>0}):null,timeList:timeList?Object.freeze({segmentIndices:Object.freeze(timeList.segmentIndices.slice()),multiChannel:Object.keys(followers).length>0}):null,rdNames:Object.freeze([...signals.map(s=>s.name),timestamp])});
}
function parseSystemValues(raw){
 // A real 4200A (serial 1498377) separates DO/RD readings with SO (0x0E) instead of
 // commas, e.g. "N 92.68073E-06\x0eN 100.0899E-03\x0e". Treat it as a comma.
 const text=String(raw??'').replace(/\u000e/g,',').trim().replace(/,\s*$/,'');
 if(!text||/^UNAVAILABLE$/i.test(text)||/^ACK$/i.test(text))throw Error('KXCI data unavailable: '+text);
 return text.split(',').map(token=>{
  const literal=token.trim(),match=/^([NC])?\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:E[+-]?\d+)?)$/i.exec(literal);
  if(!match)throw Error('Invalid KXCI reading: '+literal);
  const value=Number(match[2]);if(!Number.isFinite(value)||Math.abs(value)>=9e37)throw Error('Invalid/missing KXCI reading: '+literal);
  return {value,status:match[1]?.toUpperCase()||'unknown',literal};
 });
}
function acquiredColumnPrefix(program,columns){
 const lists=Object.values(columns),length=lists[0]?.length||0;
 if(!length||lists.some(v=>v.length!==length)||length>program.count||!columns[program.timestamp])throw Error('KXCI 原始列长度不一致或超过计划点数');
 const time=columns[program.timestamp];let cutoff=length;
 for(let i=1;i<length;i++){
  if(time[i].value===0){cutoff=i;break;}
 }
 if(time.slice(cutoff).some(v=>v.value!==0))throw Error('KXCI 时间戳中间存在未采集点');
 if(length>1&&cutoff===1&&time[0].value===0){
  const confirmed=program.signals.some(s=>['N','C'].includes(columns[s.name]?.[0]?.status)||columns[s.name]?.[0]?.value!==0);
  if(!confirmed)throw Error('所有时间戳均为零，无法确认已采集记录');
 }
 return Object.fromEntries(Object.entries(columns).map(([name,values])=>[name,values.slice(0,cutoff)]));
}
function systemRows(program,columns,cycle,offset,startIndex=0){
 const lengths=Object.values(columns).map(v=>v.length);
 if(!lengths.length||!lengths[0]||lengths.some(v=>v!==lengths[0])||lengths[0]>program.count)throw Error('KXCI 原始列长度不一致或超过计划点数');
 const rows=[];
 for(let i=0;i<lengths[0];i++){
  const t=columns[program.timestamp][i],row={sequence:offset+i+1,cycle,timeS:t.value,measurementCompleteness:'complete',source:'4200A-KXCI-DO',rawKxciResponses:{timestamp:t.literal},measurementStatusByRole:{},measurementOrder:program.signals.map(s=>s.name),complianceRole:null,measurementStatus:'unknown',point:program.timing?startIndex+i+1:(startIndex+i)%(program.dcList?.xCount||program.xValues.length)+1,pPoint:program.dcList?.pRole?Math.floor((startIndex+i)/program.dcList.xCount)+1:program.pRole?Math.floor((startIndex+i)/program.xValues.length)+1:1};
  if(t.value<0||(i&&t.value<columns[program.timestamp][i-1].value))throw Error('仪器时间戳不单调');
  for(const s of program.signals){
   const v=columns[s.name][i];
   row[s.role+(s.quantity==='V'?'VoltageV':'CurrentA')]=v.value;
   row.rawKxciResponses[s.name]=v.literal;
   const before=row.measurementStatusByRole[s.role];
   row.measurementStatusByRole[s.role]=before==='C'||v.status==='C'?'C':before==='N'&&v.status==='N'?'N':before? 'unknown':v.status;
   if(v.status==='C')row.complianceRole=s.role;
  }
  row.measurementStatus=row.complianceRole?'C':Object.values(row.measurementStatusByRole).every(s=>s==='N')?'N':'unknown';
  row.rawKxciResponse=row.rawKxciResponses['I'+program.channels.drain]??row.rawKxciResponses[program.signals[0].name];
  row.voltageV=row.drainVoltageV;row.currentA=row.drainCurrentA;
  const pRole=program.dcList?.pRole||program.pRole,pMode=program.dcList?.pMode||program.pMode;
  row.xVoltageV=row[program.xRole+'VoltageV'];row.pVoltageV=pRole?row[pRole+'VoltageV']:null;
  const xv=program.xValues[program.timing?0:(startIndex+i)%program.xValues.length],pv=program.dcList?.pRole?program.dcList.pValues[startIndex+i]:program.pRole?program.pValues[row.pPoint-1]:null;
  if(program.timeList)row.timeSegment=program.timeList.segmentIndices[startIndex+i];
  row.plannedXVoltageV=program.xMode==='current'?null:xv;
  row.plannedPVoltageV=pMode==='current'?null:pv;
  row.plannedXCurrentA=program.xMode==='current'?xv:null;
  row.plannedPCurrentA=pMode==='current'?pv:null;
  row.xCurrentA=row[program.xRole+'CurrentA'];row.pCurrentA=pRole?row[pRole+'CurrentA']:null;
  rows.push(Object.freeze(row));
 }
 return rows;
}
function parseWithEvidence(raw,decode,onRejectedReply,command,phase){
 try{return decode(raw);}catch(error){try{onRejectedReply?.(command,phase,error);}catch{}throw error;}
}
async function executeSystemTask(program,io){
 const {command,wait,cancelled,onBatch,onPreview}=io;
 const waitForPoll=io.waitForPoll||wait;
 const poll=async()=>{
  const raw=String(await command('SP',true)).trim().replace(/,+$/,'');
  if(!/^\d{1,3}$/.test(raw)||Number(raw)>255)throw Error('Invalid KXCI SP: '+raw);
  const value=Number(raw);
  if(value&2){let detail='';try{detail=kxciLastError(await command(':ERROR:LAST:GET',true));}catch{}throw Error('KXCI 命令错误（SP='+value+'）'+(detail?'：'+detail:''));}
  return {busy:Boolean(value&16),ready:Boolean(value&1)};
 };
 let configured=false,triggered=false,offset=0,shutdown='not-started',state='completed',error='',preview=[];
 const switched=[];
 const settle=async()=>{for(let i=0;i<100;i++){const status=await poll();if(!status.busy)return;await wait(100);}throw Error('仪器中止后仍 Busy');};
 try{
  const initial=await poll();
  if(initial.busy)throw Error('仪器已有测量正在运行');
  if(program.rpmRoutes?.length){const pulse=String(await command(':PMU:TEST:STATUS?',true)).trim().replace(/,\s*$/,'');if(pulse!=='0')throw Error('PMU 正在测量或状态无法确认；未切换 RPM');}
  if(cancelled())return {state:'stopped',shutdown,error};
  await command(':ERROR:LAST:CLEAR');
  configured=true;
  for(const cmd of program.setup){if(cancelled())break;
   const route=program.rpmRoutes?.find(r=>cmd==='RP '+r.pmu+', 2');if(route)switched.push(route);
   await command(cmd);if(cancelled())break;const status=await poll();if(status.busy)throw Error('配置期间仪器意外进入 Busy');}
  for(let cycle=1;cycle<=program.cycles&&!cancelled();cycle++){
   // ME1 starts an entire instrument-owned test. No DV/TI loop here.
   triggered=true;await command('ME1');
   let cursor=1,idlePolls=0,done=false;
   preview=[];
   while(!cancelled()){
    const status=await poll(),before=cursor;
    if(status.ready&&!status.busy){done=true;triggered=false;break;}
    if(!status.busy&&++idlePolls>50)throw Error('ME1 未返回 Busy 或 Data Ready');
    if(status.busy){
     idlePolls=0;
     // RD is optional preview, not measurement scheduling. A zero timestamp
     // is ambiguous; never invent a data point. Final DO is authoritative.
     previewReads: for(let k=0;k<8&&cursor<=program.count&&!cancelled();k++){
      const query="RD '"+program.rdNames.at(-1)+"',"+cursor;
      const raw=String(await command(query,true)).trim();
      if(!raw||raw==='0'||/^UNAVAILABLE$/i.test(raw))break;
      const time=parseWithEvidence(raw,parseSystemValues,io.onRejectedReply,query,'smu-rd-time');
      if(time.length!==1||time[0].value<=0)break;
      const columns={[program.timestamp]:time};
      let missing=false;
      for(const s of program.signals){if(cancelled())break previewReads;const query="RD '"+s.name+"',"+cursor;
       const raw=String(await command(query,true)).trim();if(!raw||/^UNAVAILABLE$/i.test(raw)){missing=true;break;}
       columns[s.name]=parseWithEvidence(raw,parseSystemValues,io.onRejectedReply,query,'smu-rd-data');}
      if(missing)break;
      if(Object.values(columns).some(v=>v.length!==1))throw Error('RD returned multiple points');
      const row=systemRows(program,columns,cycle,offset+cursor-1,cursor-1)[0];
      preview.push({...row,source:'4200A-KXCI-RD',measurementCompleteness:'partial'});
      cursor++;
     }
     if(preview.length)onPreview(preview);
    }
    // A full group means more points are ready: fetch them without a pause.
    if(cursor-before<8)await waitForPoll(100);
   }
   if(!done)break;
   const columns={};
   for(const name of [...program.signals.map(s=>s.name),program.timestamp]){
    if(cancelled())break;
    const query="DO '"+name+"'";
    columns[name]=parseWithEvidence(await command(query,true),parseSystemValues,io.onRejectedReply,query,'smu-do-data');
   }
   if(cancelled()&&Object.keys(columns).length!==program.signals.length+1)break;
   // Trim only an unmeasured suffix before checking timestamp monotonicity.
   // Raw replies remain in the communication trace.
   const acquired=systemRows(program,acquiredColumnPrefix(program,columns),cycle,offset);
   preview=[];onPreview([]);
   for(let i=0;i<acquired.length;i+=128)onBatch(acquired.slice(i,i+128));
   offset+=acquired.length;
   if(cancelled())break;
   // U2: with On limit = flag and continue, compliance points stay in the data, marked C.
   if(program.stopOnCompliance!==false&&acquired.some(r=>r.measurementStatus==='C'))throw Error('仪器检测到 Compliance，保留已取得的原始记录');
   if(acquired.length!==program.count)throw Error('仪器返回有效点数 '+acquired.length+'，预期 '+program.count);
   // GET is non-destructive; clear only before a new task.
   const last=kxciLastError(await command(':ERROR:LAST:GET',true));
   if(last)throw Error('KXCI 错误：'+last);
  }
  if(cancelled())state='stopped';
 }catch(e){state='failed';error=String(e.message||e);}
 finally{
  // RD samples are real instrument readings, but not final DO columns.
  // Keep the fully received prefix on interruption, explicitly tagged RD.
  if(preview.length){onBatch(preview.slice());preview=[];onPreview([]);}
  if(configured){
   let safe=true;
   if(triggered){
    try{await command('ME4');await settle();}catch(e){safe=false;error+=(error?'；':'')+'停止未确认：'+String(e.message||e);}
   }
   // Outputs off first (Rev F 5-26), even when ME4 was not confirmed: ZE is
   // the only documented all-SMU off command. Then RPMs back to pulse (7-72)
   // and remove the channel definitions so later tests start from a clean DE page.
   try{await command('SS');}
   catch(e){safe=false;error+=(error?'；':'')+'SS 未确认：'+String(e.message||e);}
   try{await command('ZE');if((await poll()).busy)throw Error('关断后仍 Busy');}
   catch(e){safe=false;error+=(error?'；':'')+'ZE 关断未确认：'+String(e.message||e);}
   if(safe){
    try{
     for(const route of switched){await command('RP '+route.pmu+', 0');await poll();}
     await command('DE');await poll();
     for(const r of [...program.active].reverse()){await command('CH'+program.channels[r]);const status=await poll();if(status.busy)throw Error('关断后仍 Busy');}
    }catch(e){safe=false;error+=(error?'；':'')+'关闭未确认：'+String(e.message||e);}
   }
   shutdown=safe?'commands-sent':'unconfirmed';if(!safe)state='failed';
   io.onShutdown?.(shutdown);
  }
 }
 return {state,shutdown,error};
}
async function executeRetentionTask(program,io){
 const clock=()=>globalThis.performance?.now?.()??Date.now();
 const origin=clock(),elapsed=()=>Math.max(0,(clock()-origin)/1000);
 let shutdown='not-started';
 for(const [index,target] of program.retentionSchedule.entries()){
  while(!io.cancelled()){
   const delay=(target-elapsed())*1000;
   if(delay<=0)break;
   await io.waitForPoll(Math.min(delay,60000));
  }
  if(io.cancelled())break;
  io.onShutdown?.('pending');
  let triggerS=null;
  const result=await executeSystemTask(program,{
   ...io,onPreview:()=>{},command:(cmd,reply)=>{
    if(cmd==='ME1')triggerS=elapsed();
    return io.command(cmd,reply);
   },
   onBatch:rows=>{
    const timeS=elapsed();
    io.onBatch(rows.map(row=>{
     const ratio=row.measurementStatus==='N'&&row.drainCurrentA!==0?Math.abs(row.drainVoltageV/row.drainCurrentA):NaN;
     return {...row,sequence:index+1,point:index+1,timeS,plannedTimeS:target,
      timeOrigin:'host-receipt',retentionTriggerS:triggerS,retentionInstrumentTimeS:row.timeS,
      retentionResistanceOhm:Number.isFinite(ratio)?ratio:null};
    }));
   }
  });
  if(result.shutdown!=='not-started')shutdown=result.shutdown;
  if(result.state!=='completed')return {...result,shutdown};
 }
 return {state:io.cancelled()?'stopped':'completed',shutdown,error:''};
}
function retentionClock(io){
 const clock=()=>globalThis.performance?.now?.()??Date.now(),origin=clock();
 const elapsed=()=>Math.max(0,(clock()-origin)/1000);
 const waitUntil=async time=>{
  while(!io.cancelled()){
   const ms=(time-elapsed())*1000;
   if(ms<=1e-8)return;
   await (io.waitForPoll||io.wait)(Math.min(Math.ceil(ms-1e-8)||1,60000));
  }
 };
 return {elapsed,waitUntil};
}
async function executeSmuRetention(program,io){
 const p=program.retentionSmu,{command,cancelled}=io;
 const {elapsed,waitUntil}=retentionClock(io);
 let sequence=0,active=false,touched=false,shutdown='not-started',state='completed',error='';
 const captured=new Set();
 const verify=async()=>{
  const flags=parseStatusByte(await command('SP',true));
  if(flags.busy||flags.syntaxError)throw Error('保持特性仪器状态异常 SP='+flags.value);
 };
 const send=async cmd=>{await command(cmd);await verify();};
 const off=async()=>{await send(p.off);active=false;shutdown='commands-sent';io.onShutdown?.(shutdown);};
 const switched=[];
 try{
  await verify();
  for(const cmd of program.setup.filter(cmd=>cmd.startsWith('OV ')))await send(cmd);
  if(p.routes.length){
   if(String(await command(':PMU:TEST:STATUS?',true)).trim()!=='0')throw Error('PMU 未空闲，不能切换 RPM');
   await send('SS');await send('ZE');
   for(const route of p.routes){
    await send(':PMU:OUTPUT:STATE '+route.pulseChannel+',0');
    switched.push(route);await send('RP '+route.pmu+', 2');
   }
  }
  for(const cmd of p.setup)await send(cmd);
  await send(p.off);
  // Start the experiment clock after communication, integration and routing setup.
  const start=elapsed(),time=()=>elapsed()-start,waitAt=value=>waitUntil(start+value);
  for(const group of p.groups){
   await waitAt(group.startS);
   if(cancelled())break;
   touched=active=true;shutdown='pending';io.onShutdown?.(shutdown);
   await send(p.on);
   if(p.range)await send(p.range);
   const actualOn=time();
   for(const window of group.windows){
    const from=Math.max(window.startS,actualOn+p.settleS);
    for(let i=0;i<window.count&&!cancelled();i++){
     const target=from+i/p.rateHz;
     if(target>=window.endS)break;
     await waitAt(target);
     if(cancelled())break;
     const sampleTime=time();
     if(sampleTime>=window.endS)break;
     // Keep the intended cadence after a slow read; do not make up missed points.
     if(time()-target>=1/p.rateHz)continue;
     const current=parseTi(await command(p.current,true),p.channel);
     const voltage=parseTv(await command(p.voltage,true),p.channel);
     await verify();
     const status=current.status==='C'||voltage.status==='C'?'C':'N';
     const resistance=status==='N'&&current.currentA!==0?Math.abs(voltage.voltageV/current.currentA):NaN;
     sequence++;captured.add(window.index);
     io.onBatch([{source:'4200A-KXCI-TI',timeOrigin:'host-elapsed',timeS:sampleTime,plannedTimeS:window.startS+i/p.rateHz,
      sequence,point:sequence,cycle:1,retentionRead:window.index,retentionOffsetS:sampleTime-window.startS,retentionTriggerS:actualOn,
      retentionExpectedSamples:window.count,
      drainCurrentA:current.currentA,drainVoltageV:voltage.voltageV,
      retentionResistanceOhm:Number.isFinite(resistance)?resistance:null,measurementCompleteness:'complete',measurementStatus:status,
      rawKxciResponse:current.rawResponse,rawKxciResponses:{'drain:I':current.rawResponse,'drain:V':voltage.rawResponse}}]);
    }
   }
   await waitAt(group.endS);
   await off();
  }
  await waitAt(p.durationS);
  if(!cancelled()&&captured.size!==p.groups.reduce((sum,group)=>sum+group.windows.length,0))
   throw Error('部分 SMU 窗口未取得样本，已保留实测数据。请延长读出窗口或降低采样率。');
 }catch(e){state='failed';error=String(e.message||e);}
 finally{
  try{
   if(active){try{await command('SP',true);}catch{} await off();}
   if(switched.length){
    await send('SS');await send('ZE');
    for(const route of [...switched].reverse())await send('RP '+route.pmu+', 0');
    await send('DE');
   }
  }catch(e){state='failed';shutdown='unconfirmed';error=[error,'关断或恢复 RPM 未确认：'+String(e.message||e)].filter(Boolean).join('；');}
  if(!touched&&shutdown!=='unconfirmed')shutdown='not-started';
  io.onShutdown?.(shutdown);
 }
 return {state:state==='completed'&&cancelled()?'stopped':state,shutdown,error};
}
function executeSystemProgram(program,io){
 return program.retentionSmu?executeSmuRetention(program,io):program.retentionSchedule?executeRetentionTask(program,io):executeSystemTask(program,io);
}
// R-20261212-012 item 9: automatic load. Before the run, a short spot pulse of AUTO_LOAD_PROBE_V (base 0 V)
// on the same channel reads V and I at the DUT; R = V / I (clamped to 1 Ω–1 MΩ) replaces the 1 MΩ placeholder
// of :PMU:LOAD, and the planned peak is checked against the load line of the measured R before any output.
const AUTO_LOAD_PROBE_V=0.05;
function autoLoadFromRows(rows,probeV){
 const usable=rows.filter(r=>Number.isFinite(r.pulseVoltageV)&&Number.isFinite(r.pulseCurrentA));
 if(!usable.length)throw Error('自动负载探测没有读数');
 const mean=key=>usable.reduce((sum,r)=>sum+r[key],0)/usable.length,voltageV=mean('pulseVoltageV'),currentA=mean('pulseCurrentA');
 const raw=Math.abs(currentA)>1e-12?Math.abs(voltageV/currentA):1e6;
 const loadOhms=Number(Math.min(1e6,Math.max(1,raw)).toPrecision(3));
 return Object.freeze({loadOhms,probeV,voltageV,currentA,samples:usable.length});
}
function loadProbe(input,hardware,{ch,range,peak,command}){
 const settings={terminal:input.settings.terminal,channel:input.settings.channel,rangeV:String(range),loadOhms:'1000000',
  sweep:'amplitude',mode:'spot',fixedV:'0',basePeakV:'',start:String(AUTO_LOAD_PROBE_V),stop:String(AUTO_LOAD_PROBE_V),step:'0',
  pulseCount:'8',rateHz:'10000000',periodUs:'1000',widthUs:'100',riseUs:'1',fallUs:'1',delayUs:'0',holdUs:'0',baseDelayUs:'0',
  windowStartUs:'20',windowTimeUs:'60',currentRangeA:'',rangePolicy:'fixed',llec:'off',prePercent:'0',postPercent:'0'};
 const probe=compilePulse({resource:input.resource,wiringConfirmed:input.wiringConfirmed,settings,summary:{points:1}},hardware).pulse;
 return Object.freeze({channel:ch,resource:input.resource,rangeV:range,peak,command,probeV:AUTO_LOAD_PROBE_V,probe});
}
function compilePulse(input,hardware){
 const {inventory,capabilities:h}=hardware,v=input.settings,s=input.summary;
 const check=(b,m)=>{if(!b)throw Error(m)},n=k=>{const x=Number(v[k]);check(v[k]!=null&&String(v[k]).trim()!==''&&Number.isFinite(x),'无效参数 '+k);return x};
 const m=/^PMU([1-9])-([12])$/.exec(input.resource||'');check(m,'请选择独立 PMU 通道');
 const card=+m[1],sub=+m[2],ch=2*(card-1)+sub;
 const cards=inventory?.slots?.filter(z=>['PMU','PGU'].includes(z.family))||[],ids=cards.map(z=>z.channel).sort((a,b)=>a-b);
 check(ids.length<=4&&ids.every((z,i)=>z===i+1)&&ch<=8,'核对 KCon 通道编号');
 const slot=cards.find(z=>z.family==='PMU'&&z.channel===card);check(slot?.physicalIdentityVerified&&slot.ratingsVerified,'PMU 模块未核验');
 const rpm=slot.rpmChannels?.includes(sub)===true;check(!rpm||input.wiringConfirmed===true,'请确认 RPM 接线');
 const role={D:'drain',G:'gate',S:'source',B:'body'}[v.terminal];check(role,'测量端子无效');
 const autoLoad=v.loadOhms==='auto';
 const range=n('rangeV'),load=autoLoad?1e6:n('loadOhms'),fixed=n('fixedV'),a=n('start'),b=n('stop'),step=n('step'),bursts=n('pulseCount'),rate=n('rateHz'),points=s.points;
 check(['spot','waveform'].includes(v.mode)&&['amplitude','base'].includes(v.sweep)&&[10,40].includes(range),'脉冲模式无效');
 check(n('holdUs')===0&&n('baseDelayUs')===0,'保持或基线延迟尚未接入');
 check(Number.isInteger(points)&&points>=1&&points<=4096&&Number.isInteger(bursts)&&bursts>=1&&bursts<=10000&&Number.isInteger(rate)&&rate>=1000&&rate<=200e6,'点数、脉冲数或采样率越界');
 check(points===1?a===b&&step===0:Math.abs((b-a)/step-(points-1))<1e-6,'扫描点数不一致');
 const base=v.sweep==='amplitude'?fixed:a,baseEnd=v.sweep==='amplitude'?fixed:b;
 const topA=v.sweep==='amplitude'?fixed+a:(v.basePeakV==null||v.basePeakV===''?(points===1?a+fixed:NaN):n('basePeakV')),topB=v.sweep==='amplitude'?fixed+b:topA;
 check(Number.isFinite(topA),'多点基线扫描须明确填写固定绝对峰值');
 const levels=[base,baseEnd,topA,topB],peak=Math.max(...levels.map(Math.abs));
 const lim=h.getPulseOutputLimits('pmu',range,load);check(peak<=lim.maxVoltageV+1e-12&&Math.max(...levels)-Math.min(...levels)<=range,'负载或电压跨度越界');
 const sec=k=>n(k)*1e-6,period=sec('periodUs'),flat=sec('widthUs'),rise=sec('riseUs'),fall=sec('fallUs'),delay=sec('delayUs'),width=flat+(rise+fall)/2,duration=flat+rise+fall;
 const timing=h.getPulseTimingRecommendation(range,null,true,'pmu',rpm,peak),t=timing.kxciInterfaceTiming;
 check(period>=Math.max(t.periodMinS,timing.periodMinS)&&period<=t.periodMaxS&&width>=Math.max(t.pulseWidthMinS,timing.pulseWidthMinS)&&width<=period-1e-8&&width>(rise+fall)/2&&rise<=width&&flat>0,'脉冲宽度或周期无效');
 check(rise>=Math.max(t.transitionMinS,timing.transitionMinS||0)&&fall>=Math.max(t.transitionMinS,timing.transitionMinS||0)&&rise<=t.transitionMaxS&&fall<=t.transitionMaxS&&delay>=0&&(delay===0||delay>=t.delayStepS)&&period-delay-duration>t.minOffTimeS,'边沿、延迟或关断时间无效');
 // Waveform capture records the whole pulse (plus pre/post), so the spot
 // measurement window does not apply and must not block the run.
 const waveform=v.mode==='waveform';
 const begin=waveform||v.windowStartUs===''?0:sec('windowStartUs'),window=waveform||v.windowTimeUs===''?flat-begin:sec('windowTimeUs');
 check(begin>=0&&window>0&&begin+window<=flat+1e-15,'测量窗口无效');
 const multiplier=input.pointMultiplier??1;
 check(Number.isSafeInteger(multiplier)&&multiplier>=1&&multiplier<=4096,'外层点数无效');
 const totalSweep=points*multiplier;
 const pre=v.prePercent==null?0:n('prePercent'),post=v.postPercent==null?0:n('postPercent');
 check(pre>=0&&pre<=1&&post>=0&&post<=1,'波形前后采样比例为 0–1');
 check(!waveform||pre*duration<=delay+1e-15&&post*duration<=period-delay-duration+1e-15,'前后采样窗口超出基线时间');
 check(['high','both'].includes(v.spotWindows??'high'),'请选择采集电平');
 const dualWindow=!waveform&&v.spotWindows==='both';
 // High- and low-window means share an index, not a timestamp or ADC sample budget.
 const lowWindow=dualWindow?(period-duration)*window/flat:0;
 const dur=waveform?duration*(1+pre+post):window+lowWindow;
 const budget=h.getPmuCaptureBudget(dur*totalSweep*bursts,dualWindow?Math.min(window,lowWindow):dur,rate,{pulseCount:bursts,sweepPoints:points,stepPoints:multiplier});
 check(budget.kxciBoundaryStatus==='within-published-range','采样容量越界');
 const expected=waveform?null:totalSweep*bursts;check(expected===null||expected<=65536,'记录数越界');
 const ir=v.currentRangeA===''?null:n('currentRangeA');check(ir===null||h.getPmuCurrentRanges(range,rpm).some(z=>Math.abs(z-ir)<=z*1e-12),'电流量程不受支持');
 const policy=v.rangePolicy??'fixed';check(['fixed','limited-auto'].includes(policy),'量程模式无效');
 // R-20261212-011: load-line effect compensation, standard Pulse I–V only (Segment ARB has none).
 const llec=v.llec??'off';check(['off','on'].includes(llec),'负载线补偿设置无效');
 const llecOn=llec==='on'&&!(rpm&&ir!==null&&ir<=10e-6);
 const power=h.calculateChassisPower({inventory,activePulseChannels:[{family:'PMU',cardIndex:card,rangeV:range}]});check(power.known&&power.withinLimit,'机箱功耗未核验');
 const cmd=(name,...args)=>':PMU:'+name+' '+args.map(z=>typeof z==='number'?systemNumber(z):z).join(',');
 const setup=['SS','ZE',':PMU:INIT 0'];
 if(rpm)setup.push(cmd('RPM:CONFIGURE',input.resource,0));
 setup.push(cmd('LOAD',ch,load),cmd('LLEC:CONFIGURE',ch,llecOn?1:0),cmd('SOURCE:RANGE',ch,range),cmd('MEASURE:RANGE',ch,ir===null?0:policy==='limited-auto'?1:2,...(ir===null?[]:[ir])),cmd('MEASURE:MODE',waveform?2:1),cmd('SAMPLE:RATE',rate),cmd('PULSE:BURST:COUNT',bursts),points===1?cmd('PULSE:TRAIN',ch,base,topA):v.sweep==='base'?cmd('SWEEP:PULSE:BASE',ch,a,b,step,topA,0):cmd('SWEEP:PULSE:AMPLITUDE',ch,topA,topB,step,base,0),cmd('PULSE:TIMES',ch,period,width,rise,fall,delay));
 if(waveform)setup.push(cmd('TIMES:WAVEFORM',ch,pre,post));else setup.push(cmd('MEASURE:PIV',ch,1,dualWindow?1:0),cmd('TIMES:PIV',ch,begin/flat,(begin+window)/flat));
 setup.push(cmd('OUTPUT:STATE',ch,1));
 const countQuery=cmd('DATA:COUNT?',ch),statusQuery=':PMU:TEST:STATUS?',fields=waveform?'V,I,T,S':dualWindow?'VH,IH,TH,SH,VL,IL,TL,SL':'VH,IH,TH,SH',offCommand=cmd('OUTPUT:STATE',ch,0);
 // R-20261210-020: the set level of every sweep point (absolute pulse top for an amplitude sweep,
 // the base for a base sweep), so each spot record carries its X even when V is not read.
 const sweepLevels=Array.from({length:points},(_,k)=>{const level=k===points-1?b:gridLevel(a+k*step,step);
  return v.sweep==='amplitude'?gridLevel(fixed+level,step||1):level;});
 const plannedSweep=waveform?null:Object.freeze({x:Object.freeze({levels:sweepLevels,stride:bursts})});
 const pulse=Object.freeze({plannedSweep,setup,reads:[countQuery,statusQuery],cleanup:[offCommand,':PMU:ABORT'],rdNames:[],count:65536,pulseChannel:ch,fields,countQuery,statusQuery,offCommand,resource:input.resource,role,waveform,expected,points,bursts,rate,peak,base,baseEnd,topA,topB,withRpm:rpm,llec:llecOn,rangeV:range,card,estimatedRecords:waveform?budget.sampleCountAtSelectedRate:expected,autoLoads:autoLoad?Object.freeze([loadProbe(input,hardware,{ch,range,peak,command:cmd('LOAD',ch,load)})]):undefined});
 const physicalVerified=inventory?.physicalModelsVerified===true&&inventory?.hardwareLimitsVerified===true;
 return {plan:{kind:'pulse'},pulse,physicalVerified,capabilityVerified:true,requiresInterlock:peak>21,canExecute:physicalVerified&&peak<=21&&!autoLoad,channels:{[role]:ch},active:[role],totalPoints:pulse.estimatedRecords,commandMode:'KXCI-PMU'};
}
// R-20261210-020: record i of a spot run is pulse i; pulses run point by point (each point
// repeats pulseCount times, the Psweep steps after a full Xsweep).
const plannedAt=(axis,index)=>axis.levels[Math.floor(index/axis.stride)%axis.levels.length];
function plannedPulseLevels(p,index){
 const plan=p.plannedSweep;if(!plan)return {};
 return {plannedXVoltageV:plannedAt(plan.x,index),...(plan.p?{plannedPVoltageV:plannedAt(plan.p,index)}:{})};
}
function parsePulseBlock(raw,p,offset){
 const src=String(raw??'').trim().replace(/;\s*$/,'');if(!src)return [];
 return src.split(';').map((record,i)=>{
 const f=record.split(',').map(x=>x.trim()),dual=p.fields==='VH,IH,TH,SH,VL,IL,TL,SL';
 if(f.length!==(dual?8:4)||f.slice(0,4).some(x=>!x))throw Error('PMU 字段错误');
 const number=s=>{if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:E[+-]?\d+)?$/i.test(s))throw Error('PMU 数值格式错误');const n=Number(s);if(!Number.isFinite(n)||Math.abs(n)>=9e37)throw Error('PMU 读数无效');return n};
 const [voltage,current,time]=f.slice(0,3).map(number);if(time<0)throw Error('PMU 时间戳无效');
 let complete=true;
 const optionalLow=(literal,isTime=false)=>{
   try{const value=number(literal);if(!isTime||value>=0)return value;}catch{}
   complete=false;return null;
 };
 const low=dual?{pulseLowVoltageV:optionalLow(f[4]),pulseLowCurrentA:optionalLow(f[5]),pulseLowTimeS:optionalLow(f[6],true),pulseLowStatusRaw:f[7]}:{};
 if(dual&&!f[7])complete=false;
 return {...plannedPulseLevels(p,offset+i),...low,sequence:offset+i+1,cycle:1,point:offset+i+1,timeS:time,source:'4200A-KXCI-PMU',measurementCompleteness:complete?'complete':'partial',measurementStatus:'unknown',pulseStatusRaw:f[3],pulseResource:p.resource,pulseMode:p.waveform?'waveform':'spot',pulseProgram:p.arb?'segment-arb':'pulse-sweep',pulseVoltageV:voltage,pulseCurrentA:current,[p.role+'VoltageV']:voltage,[p.role+'CurrentA']:current,rawKxciResponse:record,rawKxciResponses:{[p.resource]:record}};
 });
}
// P1-03: SMU fixed bias held while a PMU pulse task runs. Only SMUs wired
// straight to the DUT (no RPM) qualify; the runtime checks the routing. Levels
// follow the bench rule: KXCI user-mode DV with an explicit compliance.
function withSmuBias(compiled,input){
 const list=Array.isArray(input.smuBias)?input.smuBias:[];
 if(!list.length)return compiled;
 if(compiled.pulse?.programs)throw Error('分段脉冲暂不支持同时输出 SMU 固定偏置');
 const seen=new Set();
 const smuBias=list.map(b=>{
  const channel=Number(b.channel),voltage=Number(b.voltageV),compliance=Number(b.complianceA);
  if(!Number.isInteger(channel)||channel<1||channel>8||seen.has(channel))throw Error('SMU 固定偏置通道无效');
  seen.add(channel);
  if(!Number.isFinite(voltage)||Math.abs(voltage)>210)throw Error('SMU'+channel+' 固定偏置电压无效');
  if(!Number.isFinite(compliance)||compliance<=0||compliance>0.1)throw Error('SMU'+channel+' 固定偏置限流须在 0–0.1 A');
  return Object.freeze({channel,logical:String(b.logical||''),voltageV:voltage,complianceA:compliance,
   on:'DV'+channel+',0,'+systemNumber(voltage)+','+systemNumber(compliance),
   off:'DV'+channel+',0,0,'+systemNumber(compliance),release:'DV'+channel});
 });
 const peak=Math.max(...smuBias.map(b=>Math.abs(b.voltageV)));
 return {...compiled,pulse:Object.freeze({...compiled.pulse,smuBias:Object.freeze(smuBias)}),
  requiresInterlock:compiled.requiresInterlock||peak>21,canExecute:compiled.canExecute&&peak<=21,
  smuBias:Object.freeze(smuBias)};
}
const USER_MODE='US';
async function executePulseSegments(programs,io){
 io.autoLoadCache??=new Map();
 let sequence=0,shutdown='not-started';
 const channelCounts=new Map();
 for(const [index,program] of programs.entries()){
  if(io.cancelled())return {state:'stopped',shutdown,error:''};
  io.onShutdown?.('pending');
  const result=await executePulseTask(program,{
   ...io,onBatch:rows=>io.onBatch(rows.map(row=>{
    const count=(channelCounts.get(row.pulseResource)||0)+1;
    channelCounts.set(row.pulseResource,count);
    return {...row,...program.segment,pulseChannelSequence:count,sequence:++sequence};
   }))
  });
  if(result.shutdown!=='not-started')shutdown=result.shutdown;
  if(result.state!=='completed'||result.shutdown!=='commands-sent')
   return {...result,shutdown,error:result.error?'第 '+(index+1)+' 次脉冲采集：'+result.error:''};
 }
 return {state:'completed',shutdown,error:''};
}
async function executePmuRetention(program,io){
 io.autoLoadCache??=new Map();
 const {elapsed,waitUntil}=retentionClock(io);
 let shutdown='not-started',sequence=0;
 for(const burst of program.retentionBursts){
  if(io.cancelled())break;
  let trigger=elapsed();
  const captured=new Set();
  const result=await executePulseTask(burst.pulse,{...io,beforeEnable:()=>waitUntil(burst.startS),
   onTrigger:()=>{trigger=elapsed();},onBatch:rows=>{
   io.onBatch(rows.map(row=>{
    const window=burst.windows.find(win=>row.timeS>=win.fromS-1e-8&&row.timeS<win.toS-1e-9);
    const resistance=row.pulseCurrentA!==0?Math.abs(row.pulseVoltageV/row.pulseCurrentA):NaN;
    if(window)captured.add(window.index);
    sequence++;
    return {...row,point:sequence,sequence,pulseChannelSequence:sequence,timeOrigin:'instrument-plus-host-trigger',
     timeS:trigger+row.timeS,retentionInstrumentTimeS:row.timeS,retentionTriggerS:trigger,
     retentionRead:window?.index,retentionOffsetS:window?Math.max(0,row.timeS-window.fromS):null,
     retentionExpectedSamples:window?.count,plannedTimeS:window?.startS,retentionResistanceOhm:Number.isFinite(resistance)?resistance:null};
   }));
  }});
  shutdown=result.shutdown;
  if(result.state!=='completed')return result;
  if(captured.size!==burst.windows.length)return {state:'failed',shutdown,error:'部分 PMU 窗口未取得样本，已保留实测数据'};
 }
 await waitUntil(program.retentionEndS);
 return {state:io.cancelled()?'stopped':'completed',shutdown,error:''};
}
async function executePulseTask(p,io){
 if(p.retentionBursts)return executePmuRetention(p,io);
 if(p.programs)return executePulseSegments(p.programs,io);
 const autos=[...new Map([...(p.autoLoads||[]),...(p.channels||[]).flatMap(c=>c.autoLoads||[])].map(a=>[a.command,a])).values()];
 if(autos.length){
  // R-20261212-012 item 9: measure each automatic load, then run with the measured value.
  const cache=io.autoLoadCache??=new Map();
  let setup=p.setup,probeShutdown='not-started';const measured=[];
  for(const auto of autos){
   let found=cache.get(auto.resource);
   if(!found){
    const rows=[];
    const result=await executePulseTask(auto.probe,{...io,beforeEnable:undefined,onTrigger:undefined,onBatch:batch=>rows.push(...batch)});
    probeShutdown=result.shutdown;
    if(result.state!=='completed')return {...result,error:'自动负载探测：'+(result.error||(result.state==='stopped'?'已停止':'未完成'))};
    try{found=autoLoadFromRows(rows,auto.probeV);}catch(e){return {state:'failed',shutdown:probeShutdown,error:String(e.message||e)};}
    cache.set(auto.resource,found);
   }
   const max=auto.rangeV*found.loadOhms/(50+found.loadOhms);
   if(auto.peak>max+1e-12)return {state:'failed',shutdown:probeShutdown,error:'自动负载测得 '+systemNumber(found.loadOhms)+
    ' Ω：峰值 '+systemNumber(auto.peak)+' V 超过该负载下的输出能力 '+systemNumber(Number(max.toPrecision(4)))+' V'};
   setup=setup.map(c=>c===auto.command?c.replace(/,[^,]+$/,','+systemNumber(found.loadOhms)):c);
   measured.push({resource:auto.resource,...found});
  }
  io.onAutoLoad?.(measured);
  const onBatch=io.onBatch,tag=Object.fromEntries(measured.map(m=>[m.resource,m.loadOhms]));
  return executePulseTask({...p,setup,autoLoads:undefined,channels:p.channels?.map(c=>({...c,autoLoads:undefined}))},
   {...io,onBatch:rows=>onBatch(rows.map(row=>tag[row.pulseResource]!==undefined?{...row,pulseAutoLoadOhms:tag[row.pulseResource]}:row))});
 }
 const {command,wait,cancelled,onBatch}=io;
 const waitForPoll=io.waitForPoll||wait;
 const integerReply=(s,max)=>{const raw=String(s).trim().replace(/,\s*$/,'');if(!/^\d+$/.test(raw)||Number(raw)>max)throw Error('PMU 状态或点数无效');return Number(raw)};
 const status=async()=>integerReply(await command(p.statusQuery,true),1);
 const verify=async()=>{const s=parseStatusByte(await command('SP',true));if(s.syntaxError)throw Error('仪器指令错误：'+(kxciLastError(await command(':ERROR:LAST:GET',true))||'请查看仪器 KXCI Console'));return s};
 let touched=false,started=false,acknowledged=false,state='completed',error='',shutdown='not-started',sequence=0,biasTouched=false,biasReadback=[],drainPreTriggerSnapshot=null;
 let incompleteWindowRows=0,pmuIdleObservedAtMs=null;
 const channels=p.channels||[p],closed=new Set(),cursors=new Map(channels.map(c=>[c.pulseChannel,0])),counts=new Map();
 // TEST STATUS is the PMU task state; SP busy is the KXCI command state.
 // Neither proves physical output-off. Keep the existing commands-sent contract.
 // Verified on 4200A 1498377 (2026-12-01): after :PMU:EXECUTE the SP busy bit
 // latches while TEST STATUS already reads 0. Reading data, BC, DE, UL,
 // :PMU:INIT and :PMU:ABORT do not clear it; the next KXCI task that runs to
 // completion does. With allowLatch an idle task plus a latched SP is reported
 // as 'latched' so the buffer can be read before the latch is released.
 let latched=false;
 const verifyQuiescent=async(label,{allowLatch=false}={})=>{
   let latchPolls=0;
   for(let i=0;i<30;i++){
     const taskBusy=await status(),flags=await verify();
     if(!taskBusy&&(!flags.busy||(allowLatch&&++latchPolls>=3))){
       const last=kxciLastError(await command(':ERROR:LAST:GET',true));
       if(last)throw Error(label+'：'+last);
       if(flags.busy)latched=true;
       return flags.busy?'latched':'idle';
     }
     if(taskBusy)latchPolls=0;
     if(i<29)await wait(100);
   }
   throw Error(label+'：PMU TEST STATUS 或 KXCI SP 持续 Busy');
 };
 // Release the latch with a no-output SystemUtil task. Its completion is the
 // positive evidence that KXCI is idle; then require SP=0 and no last error.
 const releaseLatch=async label=>{
   await command('UL');
   try{
     await command('EX SystemUtil systeminfo(,2048,)');
     let done=false;
     for(let i=0;i<50;i++){const s=await verify();if(!s.busy){done=true;break}await wait(100)}
     if(!done)throw Error('SystemUtil 未完成');
     await command('GN result',true);
   }finally{await command('DE');}
   latched=false;
   if(await verifyQuiescent(label)!=='idle')throw Error(label+'：SP 仍 Busy');
 };
 const disable=async c=>{
   await command(c.offCommand);
   // ACK is transport acceptance, not confirmation of an idle, error-free KXCI.
   await verifyQuiescent(c.resource+' 关闭输出后状态未获确认',{allowLatch:true});
   closed.add(c.pulseChannel);
 };
 const appendError=e=>{error+=(error?'；':'')+String(e.message||e)};
 async function drain(c,live){
   if(c.skipRead)return;
   let cursor=cursors.get(c.pulseChannel);
   const count=parseWithEvidence(await command(c.countQuery,true),raw=>integerReply(raw,c.count),io.onRejectedReply,c.countQuery,'pmu-count');
   if(count<cursor||count<(counts.get(c.pulseChannel)||0))throw Error('PMU 缓冲区点数意外减少');
   counts.set(c.pulseChannel,count);
   // Rev F: non-destructive reads; short blocks permitted. Bound live work for cancellation fairness.
   for(let blocks=0;cursor<count&&(!live||blocks<2);blocks++){
     if(cancelled()&&live)break;
     // 2048 per block is allowed; smaller blocks while measuring keep Stop responsive.
     const n=Math.min(live?512:1024,count-cursor),query=':PMU:DATA:GET '+c.pulseChannel+','+cursor+','+n+','+c.fields;
     const reply=await command(query,true);
     let rows;
     try{
      rows=parsePulseBlock(reply,c,cursor);
      if(rows.length>n||!rows.length){if(live&&!rows.length)break;throw Error('PMU 缓冲区计数不一致');}
     }catch(error){try{io.onRejectedReply?.(query,'pmu-data-parse',error);}catch{}throw error;}
     if(!live||!cancelled())await verify();
     incompleteWindowRows+=rows.filter(row=>row.measurementCompleteness==='partial').length;
     onBatch(rows.map(row=>({...row,pulseChannelSequence:row.sequence,sequence:++sequence,measurementCompleteness:!live&&c.expected!==null&&count!==c.expected?'partial':row.measurementCompleteness})));
     cursor+=rows.length;cursors.set(c.pulseChannel,cursor);
   }
 }
 try{
   if((await verify()).busy||await status())throw Error('仪器正在执行其他测试');
   if(cancelled())return {state:'stopped',shutdown,error};
   await command(':ERROR:LAST:CLEAR');touched=true;
   for(const c of p.setup){
     if(io.beforeEnable&&/^:PMU:OUTPUT:STATE [1-8],1$/.test(c))await io.beforeEnable();
     if(cancelled())break;
     await command(c);
     if(cancelled())break;
     if((await verify()).busy)throw Error('配置期间 Busy');
   }
   if(p.smuBias?.length&&!cancelled()){
     biasTouched=true;await command(USER_MODE);
     for(const b of p.smuBias){
       if(cancelled())break;
       await command(b.on);if((await verify()).busy)throw Error('SMU'+b.channel+' 固定偏置配置期间 Busy');
       if(cancelled())break;
       if(b.logical==='D'&&p.drainRangeCommand){
        await command(p.drainRangeCommand);
        if((await verify()).busy)throw Error('漏极 SMU 量程设定期间 Busy');
        if(cancelled())break;
       }
       // Read the output back before pulsing: proof the bias is really applied.
       // R-20261211-006: Rev F TV numbers SMU5-8 as 7-10 (5/6 are VM1/VM2), so
       // use the shared trigger map and strict parser: the reply must name the
       // requested channel and report Normal status, not just end in a number.
       const tv=parseTv(await command('TV'+voltageTrigger(b.channel),true),b.channel);
       biasReadback.push({channel:b.channel,trigger:tv.trigger,status:tv.status,voltageV:tv.voltageV,rawResponse:tv.rawResponse});
       if(tv.status!=='N')throw Error('SMU'+b.channel+' 固定偏置回读状态为 '+tv.status+'（非正常 N），不启动脉冲');
       if(Math.abs(tv.voltageV-b.voltageV)>0.02+Math.abs(b.voltageV)*0.01)throw Error('SMU'+b.channel+' 固定偏置回读 '+tv.voltageV+' V，与设定 '+b.voltageV+' V 不符');}
   }
   if(p.drainPreTriggerRead&&!cancelled()){
     const b=p.smuBias?.[0],tv=biasReadback[0],query=p.drainPreTriggerRead;
     if(p.smuBias?.length!==1||b.logical!=='D'||query!=='TI'+b.channel||tv?.status!=='N'||
       !Number.isFinite(tv.voltageV)||Math.abs(tv.voltageV)>1||!(b.complianceA>0&&b.complianceA<=0.01))
      throw Error('不符合漏极触发前快照的电压、限流或通道条件。');
     const ti=parseWithEvidence(await command(query,true),raw=>parseTi(raw,b.channel),io.onRejectedReply,query,'drain-pre-trigger');
     if(!cancelled()){
      if(ti.status!=='N'||Math.abs(ti.currentA)>=b.complianceA)throw Error('漏极触发前电流限流或状态异常，不启动脉冲。');
      if((await verify()).busy)throw Error('漏极触发前快照后仪器忙，不启动脉冲。');
      if(!cancelled())drainPreTriggerSnapshot=Object.freeze({phase:'before-pmu-trigger',channel:b.channel,
        voltageV:tv.voltageV,currentA:ti.currentA,voltageStatus:tv.status,currentStatus:ti.status});
     }
   }
   if(!cancelled()){
     started=true;io.onTrigger?.();await command(':PMU:EXECUTE');acknowledged=true;
     while(!cancelled()){
       const busy=await status();if(!cancelled())await verify();
       if(!busy){started=false;pmuIdleObservedAtMs=Date.now();break}
       for(const c of channels){if(cancelled())break;await drain(c,true)}
       if(!cancelled())await waitForPoll(100);
     }
   }
   if(cancelled())state='stopped';
 }catch(e){state='failed';appendError(e)}
 finally{
   if(touched){
     let safe=true;
     if(started){try{await command(':PMU:ABORT');let idle=false;for(let i=0;i<100;i++){if(!await status()){idle=true;break}await wait(100)}if(!idle)throw Error('中止后仍 Busy')}catch(e){safe=false;appendError(e)}}
     for(const c of channels)if(!closed.has(c.pulseChannel)){try{await disable(c)}catch(e){safe=false;appendError(e)}}
     // Bias off right after the pulse channels, before data recovery or the
     // SP-latch release. No DE here: a mode change clears the PMU buffer.
     if(biasTouched){try{for(const b of p.smuBias){await command(b.off);await command(b.release);}
       if((await verify()).syntaxError)throw Error('SMU 固定偏置关断后指令状态异常');}
      catch(e){safe=false;appendError(Error('SMU 固定偏置关断未确认：'+(e.message||e)))}}
     shutdown=safe?'commands-sent':'unconfirmed';if(!safe)state='failed';
     io.onShutdown?.(shutdown);
     // Never retrieve a previous run's buffer following an ambiguous EXECUTE ACK.
     if(safe&&acknowledged&&state!=='failed'){
       try{
         let readError=null;
         try{for(const c of channels)await drain(c,false);}catch(e){readError=e;}
         // Check final KXCI state even if a data read failed.
         try{
           if(latched||await verifyQuiescent('PMU 数据回收后状态未获确认',{allowLatch:true})==='latched')
             await releaseLatch('PMU 释放 SP 锁存后状态未获确认');
         }
         catch(e){
           shutdown='unconfirmed';io.onShutdown?.(shutdown);
           if(readError)appendError(readError);
           throw e;
         }
         if(readError)throw readError;
         if(cancelled())state='stopped';
         if(state==='completed'){
           const warnings=channels.filter(c=>!c.skipRead).filter(c=>cursors.get(c.pulseChannel)===0||(c.expected!==null&&cursors.get(c.pulseChannel)!==c.expected)).map(c=>c.resource+' 实测 '+cursors.get(c.pulseChannel)+' 点，计划 '+(c.expected??'非空')+' 点');
           if(incompleteWindowRows)warnings.push('PMU 低电平回读不完整：'+incompleteWindowRows+' 行；可用字段与原始回包已保留');
           if(warnings.length)throw Error(warnings.join('；'));
         }
       }catch(e){state='failed';appendError(e)}
     }
     // Stopped or failed runs skip the data read; still release the SP latch
     // so the next test does not see a busy instrument.
     // Leave KXCI user mode only after the PMU buffer has been read.
     if(biasTouched){try{await command('DE');}catch(e){shutdown='unconfirmed';io.onShutdown?.(shutdown);state='failed';appendError(e)}}
     if(latched&&shutdown==='commands-sent'){
       try{await releaseLatch('PMU 释放 SP 锁存后状态未获确认');}
       catch(e){shutdown='unconfirmed';io.onShutdown?.(shutdown);state='failed';appendError(e)}
     }
   }
 }
 return {state,shutdown,error,pmuIdleObservedAtMs,...(biasReadback.length?{smuBiasReadback:biasReadback}:{}),...(drainPreTriggerSnapshot?{drainPreTriggerSnapshot}:{})};
}
function compilePulsePair(input,hardware){
 const a=input.settings,b=input.secondary.settings,as=input.summary,bs=input.secondary.summary;
 if(a.mode!==b.mode||!['spot','waveform'].includes(a.mode))throw Error('两通道须共享采集模式');
 const waveform=a.mode==='waveform';
 if(waveform&&bs.points!==1&&bs.points!==as.points)throw Error('双通道波形需要等点数同步扫描或固定伴随脉冲');
 if(a.terminal===b.terminal||input.resource===input.secondary.resource)throw Error('Xsweep 与伴随端子不能使用同一端子或通道');
 for(const field of ['periodUs','pulseCount','rateHz'])if(Number(a[field])!==Number(b[field]))throw Error('双通道必须共享周期、脉冲数和采样率');
 if(!waveform&&bs.points>1&&as.points===1)throw Error('Psweep 多点步进需要 Xsweep 多点扫描');
 const main=compilePulse({...input,secondary:undefined,pointMultiplier:waveform?1:bs.points},hardware);
 const outer=compilePulse({...input,...input.secondary,secondary:undefined,pointMultiplier:waveform?(bs.points===1?as.points:1):as.points},hardware);
 const x=main.pulse,condition=b.role==='condition';
 const companion=outer.pulse;
 if(condition&&(companion.points!==1||companion.base!==companion.topA||companion.base!==companion.baseEnd))
  throw Error('固定偏置须使用相同的 PMU 基线和峰值');
 // Both channels record the same pulses: X sweeps inside, a stepped Psweep moves after each full X sweep.
 const plannedSweep=x.plannedSweep&&Object.freeze({x:x.plannedSweep.x,
  ...(!condition&&bs.points>1?{p:Object.freeze({levels:companion.plannedSweep.x.levels,stride:Number(a.pulseCount)*as.points})}:{})});
 const p=condition?{...companion,plannedSweep,skipRead:true,estimatedRecords:0}:{...companion,plannedSweep};
 if(x.pulseChannel===p.pulseChannel)throw Error('PMU 通道重复');
 const power=hardware.capabilities.calculateChassisPower({inventory:hardware.inventory,activePulseChannels:[x,p].map(z=>({family:'PMU',cardIndex:z.card,rangeV:z.rangeV}))});
 if(!power.known||!power.withinLimit)throw Error('双通道机箱功耗超限或未核验');
 const shared=/^:PMU:(?:INIT |MEASURE:MODE |SAMPLE:RATE |PULSE:BURST:COUNT )/;
 const channelSetup=z=>z.setup.filter(c=>c!=='SS'&&c!=='ZE'&&!shared.test(c)&&!c.startsWith(':PMU:OUTPUT:STATE '));
 const xSetup=channelSetup(x),pSetup=channelSetup(p).map(c=>{
  if(!waveform&&bs.points>1&&/^:PMU:SWEEP:PULSE:(AMPLITUDE|BASE) /.test(c))return c.replace(':PMU:SWEEP:',':PMU:STEP:').replace(/,0$/,'');
  return c;
 });
 // Rev F example programs VAR2 before VAR1; both are configured before enabling either output.
 const setup=['SS','ZE',':PMU:INIT 0',...x.setup.filter(c=>shared.test(c)&&!c.startsWith(':PMU:INIT ')),...pSetup,...xSetup,`:PMU:OUTPUT:STATE ${x.pulseChannel},1`,`:PMU:OUTPUT:STATE ${p.pulseChannel},1`];
 const pulse={...x,plannedSweep,setup,reads:[x.statusQuery,x.countQuery,...(condition?[]:[p.countQuery])],cleanup:[x.offCommand,p.offCommand,':PMU:ABORT'],channels:[{...x,plannedSweep},p],peak:Math.max(x.peak,p.peak),estimatedRecords:x.estimatedRecords+p.estimatedRecords,resources:[x.resource,p.resource],sweepPoints:waveform?as.points:as.points*bs.points,pairedMode:condition?'fixed-bias':waveform?'parallel-waveform':'nested-spot'};
 return {...main,pulse,channels:{...main.channels,...outer.channels},active:[...main.active,...outer.active],totalPoints:pulse.estimatedRecords,requiresInterlock:main.requiresInterlock||outer.requiresInterlock,canExecute:main.canExecute&&outer.canExecute};
}
function compilePulseSegments(input,hardware){
 const segments=input.summary?.segments,outer=input.summary?.secondary?.segments;
 const paired=input.secondary&&input.secondary.settings.role!=='condition';
 if(!Array.isArray(segments)||!segments.length||segments.length>16||
    (paired&&(!Array.isArray(outer)||!outer.length||outer.length>16||input.settings.mode!=='spot'))||
    (!paired&&segments.length<2))throw Error('多段脉冲方案无效');
 const compiled=[];
 const compile=(secondary,outerIndex={})=>{
  for(const [index,{levels,summary}] of segments.entries()){
   const metadata={...outerIndex,xSegment:index+1};
   const segment={...input,settings:{...input.settings,...levels,xSegments:[]},summary,secondary};
   try{
    const result=secondary?compilePulsePair(segment,hardware):compilePulse(segment,hardware);
    compiled.push({...result,pulse:{...result.pulse,segment:metadata}});
   }catch(error){
    const prefix=metadata.pPoint?'Psweep 第 '+metadata.pPoint+' 点 · ':'';
    throw Error(prefix+'Xsweep 第 '+metadata.xSegment+' 段：'+error.message);
   }
  }
 };
 if(paired){
  const pCount=outer.reduce((count,part)=>count+part.summary.points,0);
  if(!Number.isInteger(pCount)||pCount<1||pCount*segments.length>4096||
     input.summary.totalSweepPoints*Number(input.settings.pulseCount)>16*65536)
   throw Error('双轴分段的任务数或测量点数超限');
  let pPoint=0;
  for(const [index,{levels,summary}] of outer.entries()){
   const {points,basePeakV}=summary;
   const start=Number(levels.start),stop=Number(levels.stop),step=Number(levels.step);
   if(!Number.isInteger(points)||points<1||points>4096||!Number.isFinite(start)||!Number.isFinite(stop)||!Number.isFinite(step)||
      (points===1?start!==stop||step!==0:step===0||Math.abs((stop-start)/step-(points-1))>=1e-6))throw Error('Psweep 点数不一致');
   for(let i=0;i<points;i++){
    const level=i===points-1?stop:gridLevel(start+i*step,step);
    const settings={...input.secondary.settings,...levels,start:String(level),stop:String(level),step:'0'};
    if(settings.sweep==='base')settings.basePeakV=String(basePeakV);
    const base=settings.sweep==='base'?level:Number(settings.fixedV);
    const peak=settings.sweep==='base'?basePeakV:base+level;
    compile({...input.secondary,settings,summary:{...summary,points:1}},
     {pSegment:index+1,pPoint:++pPoint,plannedPVoltageV:settings.sweep==='base'?base:peak,plannedPBaseV:base,plannedPPeakV:peak});
   }
  }
 }else compile(input.secondary);
 const first=compiled[0],programs=compiled.map(result=>result.pulse);
 const totalPoints=compiled.reduce((count,result)=>count+result.totalPoints,0);
 const commands=key=>[...new Set(programs.flatMap(program=>program[key]))];
 const pulse={...first.pulse,programs,setup:commands('setup'),reads:commands('reads'),cleanup:commands('cleanup'),
  estimatedRecords:totalPoints,peak:Math.max(...programs.map(program=>program.peak))};
 return {...first,pulse,totalPoints,requiresInterlock:compiled.some(result=>result.requiresInterlock),
  canExecute:compiled.every(result=>result.canExecute)};
}
function compileSegmentArb(input,hardware){
 const {inventory,capabilities:h}=hardware,v=input.settings,check=(b,m)=>{if(!b)throw Error(m)};
 const m=/^PMU([1-9])-([12])$/.exec(input.resource||'');check(m,'请选择独立 PMU 通道');
 const card=Number(m[1]),sub=Number(m[2]),ch=2*(card-1)+sub;
 const cards=inventory?.slots?.filter(z=>['PMU','PGU'].includes(z.family))||[],ids=cards.map(z=>z.channel).sort((a,b)=>a-b);
 check(ids.length<=4&&ids.every((z,i)=>z===i+1)&&ch<=8,'核对 KCon 通道编号');
 const slot=cards.find(z=>z.family==='PMU'&&z.channel===card);check(slot?.physicalIdentityVerified&&slot.ratingsVerified,'PMU 模块未核验');
 const rpm=slot.rpmChannels?.includes(sub)===true;check(!rpm||input.wiringConfirmed===true,'请确认 RPM 接线');
 const s=h.normalizeSegmentArb(v,{withRpm:rpm});
 check(s.loadOhms!==null,'请填写负载');
 const output=h.getPulseOutputLimits('pmu',s.rangeV,s.loadOhms);
 check(s.peakV<=output.maxVoltageV+1e-12,'峰值超过负载对应的输出能力');
 const ir=Number(v.currentRangeA);check(v.currentRangeA!==''&&h.getPmuCurrentRanges(s.rangeV,rpm).some(x=>Math.abs(x-ir)<=x*1e-12),'任意序列必须选择实际支持的固定电流量程');
 const power=h.calculateChassisPower({inventory,activePulseChannels:[{family:'PMU',cardIndex:card,rangeV:s.rangeV}]});
 check(power.known&&power.withinLimit,'机箱功耗未核验或超限');
 const role={D:'drain',G:'gate',S:'source',B:'body'}[v.terminal],waveform=v.mode==='waveform',cmd=(name,...args)=>':PMU:'+name+' '+args.map(x=>typeof x==='number'?systemNumber(x):x).join(',');
 // Exact decimal representation of 10 ns ticks, including long-duration values.
 const sec=t=>{const whole=Math.floor(t/1e8),frac=String(t%1e8).padStart(8,'0').replace(/0+$/,'');return String(whole)+(frac?'.'+frac:'')};
 const setup=['SS','ZE',':PMU:INIT 1'];
 if(rpm)setup.push(cmd('RPM:CONFIGURE',input.resource,0));
 setup.push(cmd('LOAD',ch,s.loadOhms),cmd('SOURCE:RANGE',ch,s.rangeV),cmd('MEASURE:RANGE',ch,2,ir),cmd('SAMPLE:RATE',s.rateHz));
 const blocks=s.blocks||[s];
 for(let bi=0;bi<blocks.length;bi++){
 const seq=bi+1,segments=blocks[bi].segments;
 const arrays=[['STARTV',segments.map(x=>systemNumber(x.startV))],['STOPV',segments.map(x=>systemNumber(x.stopV))],['TIME',segments.map(x=>sec(x.durationTicks))],['MEAS:TYPE',segments.map(x=>x.measure?(waveform?'2':'1'):'0')],['MEAS:START',segments.map(x=>sec(x.startTicks))],['MEAS:STOP',segments.map(x=>sec(x.stopTicks))]];
 for(const [key,values] of arrays)for(let offset=0;offset<values.length;offset+=128)setup.push(':PMU:SARB:SEQ:'+key+(offset?':ADD':'')+' '+ch+','+seq+','+values.slice(offset,offset+128).join(','));
 }
 const list=blocks.map((b,i)=>String(i+1)+','+String(b.loops));
 for(let i=0;i<list.length;i+=64)setup.push(':PMU:SARB:WFM:SEQ:LIST'+(i?':ADD':'')+' '+ch+','+list.slice(i,i+64).join(','));
 setup.push(cmd('OUTPUT:STATE',ch,1));
 const countQuery=cmd('DATA:COUNT?',ch),statusQuery=':PMU:TEST:STATUS?',fields=waveform?'V,I,T,S':'VH,IH,TH,SH',offCommand=cmd('OUTPUT:STATE',ch,0);
 const pulse=Object.freeze({setup,reads:[countQuery,statusQuery],cleanup:[offCommand,':PMU:ABORT'],rdNames:[],count:65536,pulseChannel:ch,fields,countQuery,statusQuery,offCommand,resource:input.resource,role,waveform,expected:s.points?(waveform?null:s.records):0,skipRead:s.points===0,peak:s.peakV,estimatedRecords:s.estimatedRecords,arb:true,sequenceLoops:s.loops,sequenceCount:blocks.length,sequenceSchedule:blocks.map((b,i)=>({sequence:i+1,loops:b.loops,segments:b.segments.length})),durationTicksExact:s.durationTicksExact,rangeV:s.rangeV,card,segments:s.segments,autoLoads:s.autoLoad?Object.freeze([loadProbe(input,hardware,{ch,range:s.rangeV,peak:s.peakV,command:cmd('LOAD',ch,s.loadOhms)})]):undefined});
 const physicalVerified=inventory?.physicalModelsVerified===true&&inventory?.hardwareLimitsVerified===true;
 return Object.freeze({plan:{kind:'pulse'},pulse,physicalVerified,capabilityVerified:true,requiresInterlock:s.peakV>21,canExecute:physicalVerified&&s.peakV<=21&&!s.autoLoad,channels:{[role]:ch},active:[role],totalPoints:s.estimatedRecords,commandMode:'KXCI-PMU-SARB'});
}
function compileSegmentArbPair(input,hardware){
 const summary=hardware.capabilities.normalizeArbPair(input.settings);
 if(!input.arbPartner||!summary.partner)throw Error('缺少第二端子配置');
 const a=compileSegmentArb({...input,settings:{...input.settings,arbPartner:null}},hardware),b=compileSegmentArb({...input,...input.arbPartner,settings:{...input.arbPartner.settings,arbPartner:null}},hardware);
 const x=a.pulse,y=b.pulse;
 if(x.role===y.role||x.pulseChannel===y.pulseChannel)throw Error('两个时序端子不能共享物理输出');
 // R-20261210-027: PMU manual 4-11 lets each channel run its own Segment Arb; :PMU:SAMPLE:RATE and
 // :PMU:EXECUTE act on the whole test, and starting two cards together needs a TRIGGER OUT/IN cable
 // (manual 2-13) that KXCI does not set up. So both channels must be on one card.
 if(x.card!==y.card)throw Error('两个 PMU 通道须在同一块 PMU 卡上（如 PMU1-1 与 PMU1-2）');
 if(x.durationTicksExact!==y.durationTicksExact||x.durationTicksExact!==summary.durationTicksExact)throw Error('时序总时长不一致');
 const power=hardware.capabilities.calculateChassisPower({inventory:hardware.inventory,activePulseChannels:[x,y].map(z=>({family:'PMU',cardIndex:z.card,rangeV:z.rangeV}))});
 if(!power.known||!power.withinLimit)throw Error('双通道机箱功耗超限或未核验');
 const local=z=>z.setup.filter(c=>!['SS','ZE',':PMU:INIT 1'].includes(c)&&!c.startsWith(':PMU:SAMPLE:RATE ')&&!c.startsWith(':PMU:OUTPUT:STATE '));
 const setup=['SS','ZE',':PMU:INIT 1',...x.setup.filter(c=>c.startsWith(':PMU:SAMPLE:RATE ')),...local(x),...local(y),`:PMU:OUTPUT:STATE ${x.pulseChannel},1`,`:PMU:OUTPUT:STATE ${y.pulseChannel},1`];
 const pulse={...x,setup,reads:[x.statusQuery,x.countQuery,y.countQuery],cleanup:[x.offCommand,y.offCommand,':PMU:ABORT'],channels:[x,y],resources:[x.resource,y.resource],peak:Math.max(x.peak,y.peak),estimatedRecords:x.estimatedRecords+y.estimatedRecords};
 return {...a,pulse,channels:{...a.channels,...b.channels},active:[...a.active,...b.active],totalPoints:pulse.estimatedRecords,requiresInterlock:a.requiresInterlock||b.requiresInterlock,canExecute:a.canExecute&&b.canExecute};
}
// KXCI "GD <lib> <module>" returns the module's parameter list ("name, type, direction, default, min, max;..."),
// not its description, so the installed DKTSsmu module is verified by its exact signature.
const SMU_PULSE_OUTPUTS='vd:double array:output;vdsize:int:input;id:double array:output;idsize:int:input;'+
 'elapsed:double array:output;elapsedsize:int:input;receipt:long *:output';
const SMU_PULSE_TAIL='onms:long:input;offms:long:input;gatev:double:input;dlim:double:input;dvr:double:input;dir:double:input;'+
 'glim:double:input;gvr:double:input;gir:double:input;token:long:input;'+SMU_PULSE_OUTPUTS;
const SMU_PULSE_SIGNATURES=Object.freeze({
 Smupulse:'drain:long:input;gate:long:input;start:double:input;stop:double:input;points:long:input;'+SMU_PULSE_TAIL,
 Smupulselist:'drain:long:input;gate:long:input;levels:double array:input;points:int:input;'+SMU_PULSE_TAIL
});
function kultSignature(reply){
 return String(reply).trim().replace(/;\s*$/,'').split(';')
  .map(item=>item.split(',').slice(0,3).map(part=>part.trim().toLowerCase().replace(/\s+/g,' ')).join(':')).join(';');
}
function compileCorun(input,hardware){
 const h=hardware.capabilities,v=input.settings,c=v.corun,bias=input.smuBias?.[0],topology=input.corunTopology;
 if(!topology||!c||!bias||input.smuBias.length!==1||v.sequenceDrainBias?.currentRangeA==='auto')
  throw Error('选择固定 SMU 量程，并确认 D 直连及 DKTS 独占仪器。');
 const verified=compileArbSequence({...input,executionMode:'pulse'},hardware);
 if(!verified.canExecute||!verified.physicalVerified||verified.requiresInterlock)throw Error('双 PMU 额定值或时序尚未满足。');
 const slot=hardware.inventory.slots.find(x=>x.family==='SMU'&&x.channel===bias.channel);
 const rating=h.getSmuLimits(slot,bias.voltageV,bias.complianceA),ir=Number(v.sequenceDrainBias.currentRangeA);
 if(!rating.known||rating.requiresInterlock||!h.drainFixedCurrentRanges(rating,bias.complianceA).includes(ir))throw Error('请选择额定值允许的固定 SMU 量程。');
 const configs=[{settings:v,resource:input.resource},{settings:input.arbPartner.settings,resource:input.arbPartner.resource}].map(x=>{
  const m=/^PMU([1-4])-([12])$/.exec(x.resource);if(!m)throw Error('请选择 PMU 卡和通道');
  const card=Number(m[1]),channel=Number(m[2]),slot=hardware.inventory.slots.find(z=>z.family==='PMU'&&z.channel===card),rpm=slot.rpmChannels?.includes(channel)===true;
  const a=h.normalizeSegmentArb(x.settings,{withRpm:rpm}),blocks=a.blocks||[a];if(blocks.length!==1)throw Error('并行采集当前使用一组双通道序列，可在序列内编辑分段和重复。');
  if(a.autoLoad||!blocks[0].segments.length)throw Error('并行采集须填写实际负载与波形。');
  const block=blocks[0],mode=x.settings.mode==='waveform'?2:1,flat=block.segments.flatMap(z=>[z.startV,z.stopV,z.durationTicks/1e8,z.measure?mode:0,z.measure?z.startTicks/1e8:0,z.measure?z.stopTicks/1e8:0]);
  const limit=h.getPulseOutputLimits('pmu',a.rangeV,a.loadOhms);
  return {card,channel,rpm,flat,loops:Number(block.loops),ticks:block.segments.reduce((n,z)=>n+z.durationTicks,0),rate:Number(a.rateHz),range:Number(a.rangeV),currentRange:Number(x.settings.currentRangeA),load:a.loadOhms,limit:Math.min(limit.maxCurrentA,a.rangeV===10?.2:.4),role:x.settings.terminal==='G'?'gate':'body'};
 }).sort((a,b)=>a.channel-b.channel);
 const [a,b]=configs;
 if(a.card!==b.card||a.channel!==1||b.channel!==2||a.ticks!==b.ticks||a.loops!==b.loops||a.rate!==b.rate||topology.pmuCard!==a.card||topology.smu!==bias.channel)
  throw Error('两路 PMU 必须同一块卡、序列等长、重复次数相同。');
 const required=(key,min,max,int=false)=>{const x=Number(c[key]);if(!String(c[key]??'').trim()||!Number.isFinite(x)||x<min||x>max||(int&&!Number.isInteger(x)))throw Error('并行采集参数无效：'+key);return x;};
 const first=required('firstMs',0,604800000)/1000,interval=required('intervalMs',1,604800000)/1000,pairs=required('pairs',1,888,true),plc=required('plc',.01,10),grace=required('graceMs',0,interval*1000)/1000;
 const duration=a.ticks/1e8*a.loops,rate=200e6/Math.floor(200e6/a.rate);
 if(duration<.001||duration>604800||first+(pairs-1)*interval>=duration||grace>=interval)throw Error('SMU 读取窗口超过波形总时长。');
 const capacity=x=>{let bound=0;for(let i=0;i<x.flat.length;i+=6){const m=x.flat[i+3];bound+=m===1?1:m===2?Math.ceil((x.flat[i+5]-x.flat[i+4])*rate)+2:0;}const n=bound*x.loops*4;if(!Number.isSafeInteger(n)||n<4||n>15996)throw Error('PMU 采样超出 KULT 单次返回容量；请缩短采集窗口或降低采样率。');return n};
 const npa=capacity(a),npb=capacity(b),cfg=[a.card,bias.channel,Number(a.rpm),Number(b.rpm),a.range,b.range,a.range,b.range,a.currentRange,b.currentRange,a.limit,b.limit,a.load,b.load,bias.voltageV,rating.voltageRangeNominalV,ir,bias.complianceA,plc,1,0];
 const wireInput={cfg,wa:a.flat,wb:b.flat,opts:[a.loops,a.rate,first,interval,pairs,grace],token:input.token??1,npa,npb};
 return {plan:{kind:'pmu-smu-corun'},corun:{wireInput,topology,channels:configs.map(x=>({role:x.role,resource:'PMU'+x.card+'-'+x.channel,channel:x.channel})),duration},
  physicalVerified:true,capabilityVerified:true,requiresInterlock:false,canExecute:true,channels:{gate:input.resource,body:input.arbPartner.resource,drain:bias.channel},active:['gate','body','drain'],
  totalPoints:npa/4+npb/4+pairs*2,commandMode:'KXCI-PMU-SMU-CORUN',stopCapability:'completion-only'};
}
function corunTaskApi(){return typeof module!=='undefined'&&module.exports?require('./corun-task.js'):window.DKDSPluginModules.require('com.dkts.keithley-4200','dkts-corun-task');}
function corunRows(result,program){
 const rows=[];const add=r=>rows.push({...r,sequence:rows.length+1,point:rows.length+1,source:'4200A-KXCI-PMU-SMU-CORUN',measurementStatus:'unknown'});
 for(const [i,channel] of program.channels.entries())for(const [j,r] of (i?result.pmuB:result.pmuA).entries()){
  const [v,a,t,status]=r,good=Math.abs(v)<1e22&&Math.abs(a)<1e22;
  add({timeS:t,corunPmuTimeS:t,timeOrigin:'pmu-card-clock',corunChannel:channel.resource,corunQuantity:'PMU IV',
   [channel.role+'VoltageV']:Math.abs(v)<1e22?v:null,[channel.role+'CurrentA']:Math.abs(a)<1e22?a:null,
   corunStatusRaw:status,measurementCompleteness:good?'complete':'partial',rawKxciResponse:result.rawRecords?.[i+1]?.[j]||r.join(';')});
 }
 for(const [j,r] of result.smu.entries()){const [slot,q,begin,end,before,after,code,value,kind]=r;const measured=[0,1,5].includes(kind)&&Math.abs(value)<1e22&&code>=0;
  add({timeS:begin,corunHostBeginS:begin,corunHostEndS:end,timeOrigin:'smu-host-call-clock',corunChannel:'D',corunQuantity:q===0?'I':'V',
   corunSlot:slot,corunKind:kind,corunStatusBefore:before,corunStatusAfter:after,corunStatusRaw:code,
   [q===0?'drainCurrentA':'drainVoltageV']:measured?value:null,measurementCompleteness:measured?'complete':'partial',rawKxciResponse:result.rawRecords?.[0]?.[j]||r.join(';')});
 }
 if(rows.length)rows[0].corunMetadata=JSON.stringify(result.metadata);
 return rows;
}
function compileSmuPulse(input,hardware){
 const {inventory,capabilities}=hardware,v=input.settings;
 const check=(valid,message)=>{if(!valid)throw Error(message);};
 const {start,stop,points,onMs,offMs,gateV,drainLimitA,gateLimitA}=v;
 const token=input.token??1;
 check(Number.isInteger(token)&&token>=1&&token<=2147483647,'SMU 脉冲回执无效');
 check(Number.isInteger(points)&&points>=1&&points<=256,'SMU 脉冲点数无效');
 const listed=Array.isArray(v.segments);
 const parts=listed?v.segments:[{start,stop,points}];
 check(parts.length>=1&&parts.length<=16&&(!listed||parts.length>=2),'SMU 脉冲段数无效');
 const levels=[];
 for(const [index,part] of parts.entries()){
  const {start,stop,step,points:count}=part;
  check(Number.isFinite(start)&&Number.isFinite(stop)&&Number.isInteger(count)&&count>=1&&count<=points-levels.length&&
   (count===1?start===stop:start!==stop)&&(!listed||(count===1?step===0:Number.isFinite(step)&&step!==0&&Math.abs((stop-start)/step-(count-1))<1e-6)),
   'SMU 脉冲扫描范围或点数无效');
  for(let i=0;i<count;i++)levels.push({segment:index+1,point:i+1,voltage:i===count-1?stop:gridLevel(start+(listed?step*i:(stop-start)*i/(count-1)),listed?step:(stop-start)/(count-1))});
 }
 check(levels.length===points,'SMU 脉冲点数不一致');
 const voltages=listed?levels.map(point=>systemNumber(point.voltage)):null;
 check([onMs,offMs].every(ms=>Number.isInteger(ms)&&ms>=5&&ms<=20000)&&points*(onMs+offMs)<=120000,'SMU 脉冲等待参数无效');
 const selected=(resource,peak,limit)=>{
  const channel=/^SMU[1-8]$/.test(resource)?channelNumber(resource):null;
  const slot=inventory?.slots?.find(item=>item.family==='SMU'&&item.channel===channel);
  check(channel&&slot?.physicalIdentityVerified===true&&slot.ratingsVerified===true,resource+' 需要实装 SMU 身份与额定值核验');
  check(Number.isFinite(peak)&&Math.abs(peak)<=21&&Number.isFinite(limit)&&limit>0&&limit<=1,'SMU 脉冲电压或限流超限');
  const limits=capabilities.getSmuLimits(slot,peak,limit);
  const electrical=capabilities.getModuleCapability(limits.moduleType)?.electrical;
  const current=limits.availableCurrentRangesA?.find(range=>range>=limit&&limit>=range*electrical.complianceMinFractionOfRange);
  check(limits.known&&!limits.requiresInterlock&&current,'SMU 脉冲需选择可覆盖限流的固定电流量程');
  return {channel,rangeV:limits.voltageRangeNominalV,rangeA:current};
 };
 const drainPeak=Math.max(...levels.map((point,i)=>Math.max(Math.abs(point.voltage),voltages?Math.abs(Number(voltages[i])):0)));
 const drain=selected(input.drain,drainPeak,drainLimitA);
 const gate=v.gate?selected(input.gate,gateV,gateLimitA):null;
 check(!gate||gate.channel!==drain.channel,'SMU 脉冲漏极和栅极须使用不同端口');
 // R-20261207-009: Pulse I–V may change range; 0 selects autorange in the module.
 const inputs=[drain.channel,gate?.channel||0,start,stop,points,onMs,offMs,gate?gateV:0,
  drainLimitA,drain.rangeV,0,gate?gateLimitA:0,gate?.rangeV||0,0,token];
 const numerics=inputs.map(systemNumber);
 check([8,11].every(i=>Number(numerics[i])<=inputs[i]),'限流无法按 KXCI 数值格式无上调地表示');
 const module=listed?'Smupulselist':'Smupulse',description='GD DKTSsmu '+module;
 const signature=SMU_PULSE_SIGNATURES[module];
 if(listed){
  levels.forEach((point,i)=>{point.voltage=Number(voltages[i]);});
  numerics.splice(2,2,voltages.join(';'));
 }
 const moduleExecute='EX DKTSsmu '+module+'('+[...numerics,'',points,'',points,'',points,''].join(',')+')';
 const reads=['GN receipt',...['vd','id','elapsed'].map(name=>'GN '+name+' '+points)];
 // R-20261210-014: one module call returns nothing until it ends (GN is refused while it runs),
 // so progress is told from the plan: each point takes onMs + offMs; segment ends in points.
 const segmentEnds=[];levels.forEach((point,i)=>{if(levels[i+1]?.segment!==point.segment)segmentEnds.push(i+1);});
 const smuPulse={setup:['UL',moduleExecute],reads:[description,...reads],cleanup:['AB','DE','SS','ZE'],rdNames:[],count:points,
  progressPlan:Object.freeze({pointMs:onMs+offMs,segmentEnds:Object.freeze(segmentEnds),points}),
  module,description,signature,moduleExecute,receipt:reads[0],columns:reads.slice(1),token,levels,listed,gateV:gate?gateV:null,
  resources:[input.drain,...(gate?[input.gate]:[])],peak:Math.max(drainPeak,gate?Math.abs(gateV):0),
  currentPeak:Math.max(drainLimitA,gate?gateLimitA:0)};
 const physicalVerified=inventory?.physicalModelsVerified===true&&inventory.hardwareLimitsVerified===true;
 const channels={drain:drain.channel,...(gate?{gate:gate.channel}:{})};
 const roleMaxV=Object.freeze({drain:drainPeak,...(gate?{gate:Math.abs(gateV)}:{})});
 return {plan:{kind:'pulse'},smuPulse,channels,roleMaxV,active:Object.keys(channels),totalPoints:points,physicalVerified,
  capabilityVerified:true,requiresInterlock:false,canExecute:physicalVerified,commandMode:'KXCI-SMU-PULSE-KULT'};
}
// R-20261207-009: SMU time bias by segment duration (DKTSsmu/Smutimed).
const SMU_TIMED_SIGNATURE=['chcfg','segs','sense','opts'].map(name=>name+':double array:input;n'+name+':int:input').join(';')+
 ';token:long:input;'+['rv','rt','rd','et','ed'].map(name=>name+':double array:output;n'+name+':int:input').join(';')+
 ';skipped:long *:output;receipt:long *:output';
const SMU_TIMED_ERRORS={'-1':'参数未通过模块检查','-2':'找不到 SMU 或 PMU','-3':'设置量程、限流或 RPM 失败','-4':'关闭输出失败','-5':'仪器计时器失败','-6':'输出失败','-7':'测量失败','-8':'仪器计时停止，模块已自行关闭输出'};
const SMU_TIMED_FIELD={Current:'CurrentA',Voltage:'VoltageV'};
function compileSmuTimed(input,hardware){
 const {inventory,capabilities}=hardware,t=input.smuTimed;
 const check=(valid,message)=>{if(!valid)throw Error(message);};
 const token=input.token??1;
 check(Number.isInteger(token)&&token>=1&&token<=2147483647,'时间偏置回执无效');
 const plan=t?.plan;
 check(plan&&Array.isArray(plan.segments)&&plan.segments.length>=1&&plan.segments.length<=64&&
  Number.isInteger(t.cycles)&&t.cycles>=1&&Array.isArray(t.channels)&&t.channels.length>=1&&t.channels.length<=4&&
  plan.channels===t.channels.length,'时间偏置计划无效');
 // Smutimed ABI-1 rejects total durations beyond 24 hours before output.
 check(plan.segments.every(row=>Number.isFinite(row.durationMs)&&row.durationMs>=1&&row.durationMs<=3600000)
  &&plan.segments.reduce((ms,row)=>ms+row.durationMs,0)*t.cycles<=86400000,
  '时间偏置单次最多 24 小时（包含全部循环）；请减少时长或循环次数。');
 const roles=t.channels.map(c=>c.role);
 // Object.fromEntries below must never hide an earlier active SMU (and its OV).
 check(new Set(roles).size===roles.length,'时间偏置端子重复，无法逐通道核实过压上限');
 check(t.channels.every(c=>['drain','gate','source','body'].includes(c.role)&&['voltage','current'].includes(c.mode)),'时间偏置端子或源模式无效');
 const routes=checkUserRpmRoutes(input.rpmRoutes||[],roles,Object.fromEntries(t.channels.map(c=>[c.role,channelNumber(c.resource)])),inventory);
 const chans=t.channels.map(c=>{
  const channel=/^SMU[1-8]$/.test(c.resource)?channelNumber(c.resource):null;
  const slot=inventory?.slots?.find(item=>item.family==='SMU'&&item.channel===channel);
  check(channel&&slot?.physicalIdentityVerified===true&&slot.ratingsVerified===true,c.resource+' 需要实装 SMU 身份与额定值核验');
  check(c.levels.length===plan.segments.length&&c.levels.every(Number.isFinite)&&Number.isFinite(c.limit)&&c.limit>0,c.role+' 偏置或保护限值无效');
  const current=c.mode==='current',peak=Math.max(...c.levels.map(Math.abs));
  const limits=capabilities.getSmuLimits(slot,current?c.limit:peak);
  const electrical=capabilities.getModuleCapability(limits.moduleType)?.electrical;
  check(limits.known&&!limits.requiresInterlock,c.resource+' 额定值未知或需要高压互锁');
  // Fixed current range: the smallest that covers the compliance (or the current bias).
  const need=current?peak:c.limit;
  if(!current){
   check(c.limit>=limits.minComplianceA&&c.limit<=limits.maxComplianceA,c.resource+' 限流超出该 SMU 范围');
   check(peak<=limits.maxAbsVoltageV&&c.levels.every(v=>Math.abs(Number(systemNumber(v)))<=limits.maxAbsVoltageV),c.resource+' 电压超出已选源档范围');
  }
  const irange=limits.availableCurrentRangesA?.find(range=>range>=need-1e-15&&(current||need>=range*electrical.complianceMinFractionOfRange-1e-15));
  check(irange,c.resource+' 没有能覆盖'+(current?'电流偏置':'限流')+'的固定电流量程');
  // The plan's reading times assume this range (and preamplifier when known); a plan made for a
  // different range could overrun its readings and delay the next edge.
  const assumed=plan.ranges?.[{drain:'D',gate:'G',source:'S',body:'B'}[c.role]];
  check(assumed&&Math.abs(assumed.rangeA/irange-1)<1e-6&&(assumed.preamp===null||assumed.preamp===limits.preamplifier),
   c.resource+' 的计划电流量程与仪器不符，请重新打开时间页让计划按实际量程计算');
  const route=routes.find(r=>r.smu===c.resource),m=route&&/^PMU([1-9])-([12])$/.exec(route.pmu);
  return {...c,channel,irange,vrange:limits.voltageRangeNominalV,rpm:m?Number(m[1])*10+Number(m[2]):0};
 });
 check(new Set(chans.map(c=>c.channel)).size===chans.length,'时间偏置端口重复');
 const index=Object.fromEntries(chans.map((c,i)=>[c.role,i]));
 const ROLE={D:'drain',G:'gate',S:'source',B:'body'};
 const signals=t.signals.map(s=>{
  const role=ROLE[s.terminal];
  check(index[role]!==undefined&&SMU_TIMED_FIELD[s.quantity],'采集信号必须对应实装 SMU');
  return {role,quantity:s.quantity,code:index[role]*2+(s.quantity==='Voltage'?1:0)};
 });
 check(signals.length===plan.signals&&new Set(signals.map(s=>s.code)).size===signals.length,'采集信号重复');
 const reads=plan.readsPerCycle*t.cycles,edges=plan.segments.length*t.cycles+1;
 check(reads>=1&&reads<=4096,'时间偏置单次最多 4096 次读数');
 const list=values=>values.map(systemNumber).join(';');
 const chcfg=chans.flatMap(c=>[c.channel,c.mode==='current'?1:0,c.rpm,c.limit,c.vrange,c.irange]);
 const limitText=chans.map(c=>systemNumber(c.limit));
 check(chans.every((c,i)=>Number(limitText[i])<=c.limit),'限值无法按 KXCI 数值格式无上调地表示');
 const segs=plan.segments.flatMap((row,i)=>[row.durationMs,row.firstReadMs,row.readings,...chans.map(c=>c.levels[i])]);
 const opts=[chans.length,t.cycles,plan.plc,plan.delayFactor??1,plan.readMs,plan.stepMs];
 const sizes={rv:reads*signals.length,rt:reads,rd:reads,et:edges,ed:edges};
 // The original Smutimed ABI rejected even the manufacturer-documented
 // 105% voltage-source levels. Use the independently installed range-v2
 // module only for such values; never increase the selected nominal range,
 // change a user limit, or relax the already checked hardware envelope.
 const needsRangeV2=chans.some(c=>c.mode!=='current'&&[.2,2,20].includes(c.vrange)&&c.levels.some(v=>Math.abs(Number(systemNumber(v)))>c.vrange));
 const library=needsRangeV2?'DKTSsmuRangeV2':'DKTSsmu',description='GD '+library+' Smutimed';
 const moduleExecute='EX '+library+' Smutimed('+[list(chcfg),chcfg.length,list(segs),segs.length,list(signals.map(s=>s.code)),signals.length,
  list(opts),opts.length,token,...Object.values(sizes).flatMap(n=>['',n]),'',''].join(',')+')';
 const columns=Object.entries(sizes).map(([name,count])=>({query:'GN '+name+' '+count,count}));
 const smuPulse={setup:[...routes.map(r=>':PMU:OUTPUT:STATE '+r.pulseChannel+',0'),'UL',moduleExecute],reads:[description,'GN receipt','GN skipped','GN et 1','GN ed 1',...columns.map(c=>c.query)],
  cleanup:['AB','DE','SS','ZE',...routes.map(r=>'RP '+r.pmu+', 0')],rdNames:[],count:reads,
  module:'Smutimed',description,signature:SMU_TIMED_SIGNATURE,moduleExecute,receipt:'GN receipt',
  columns:columns.map(c=>c.query),columnCounts:columns.map(c=>c.count),token,timed:Object.freeze({plan,cycles:t.cycles,signals,
   channels:chans.map(({role,mode,levels})=>({role,mode,levels}))}),
  rpmRoutes:Object.freeze(routes.slice()),resources:chans.map(c=>c.resource),
  peak:Math.max(...chans.map(c=>c.mode==='current'?c.limit:Math.max(...c.levels.map(Math.abs)))),
  currentPeak:Math.max(...chans.map(c=>c.mode==='current'?Math.max(...c.levels.map(Math.abs)):c.limit))};
 const physicalVerified=inventory?.physicalModelsVerified===true&&inventory.hardwareLimitsVerified===true;
 const channels=Object.fromEntries(chans.map(c=>[c.role,c.channel]));
 const roleMaxV=Object.freeze(Object.fromEntries(chans.map(c=>[c.role,c.mode==='current'?c.limit:Math.max(...c.levels.map(Math.abs))])));
 return {plan:{kind:'time'},smuPulse,channels,roleMaxV,active:Object.keys(channels),totalPoints:reads,physicalVerified,
  capabilityVerified:true,requiresInterlock:false,canExecute:physicalVerified,commandMode:'KXCI-SMU-TIMED-KULT',
  stopCapability:Object.freeze({mode:'deferred',plannedModuleDurationMs:t.cycles*plan.segments.reduce((ms,segment)=>ms+segment.durationMs,0),guaranteedShutdownWithinMs:null})};
}
function smuTimedRows(p,[values,times,durations,edgeStarts],skippedCount){
 const {plan,cycles,signals,channels}=p.timed,perCycle=plan.readsPerCycle,nseg=plan.segments.length;
 const located=plan.segments.flatMap((row,segment)=>Array.from({length:row.readings},(_,k)=>({segment,k})));
 const finite=v=>Math.abs(v.value)<1e20?v.value:null;
 const rows=[];let skipped=0;
 for(let r=0;r<perCycle*cycles;r++){
  const cycle=Math.floor(r/perCycle),{segment,k}=located[r%perCycle],row=plan.segments[segment];
  const edge=cycle*nseg+segment,start=edgeStarts[edge].value,next=edgeStarts[edge+1].value;
  if(start<0||next<start)throw Error('时间偏置边沿时间无效');
  const time=times[r].value,missed=time<0;
  if(missed)skipped++;
  const out={sequence:r+1,cycle:cycle+1,point:r%perCycle+1,timeSegment:segment+1,
   timeS:missed?(cycle*plan.cycleMs+row.startMs+row.firstReadMs+k*plan.stepMs)/1000:time/1000,
   plannedTimeS:(cycle*plan.cycleMs+row.startMs+row.firstReadMs+k*plan.stepMs)/1000,
   segmentStartS:start/1000,plannedSegmentStartS:(cycle*plan.cycleMs+row.startMs)/1000,segmentWidthS:(next-start)/1000,
   readDurationS:missed?null:durations[r].value/1000,timeOrigin:'instrument-timer',source:'4200A-KXCI-SMU-TIMED',
   measurementCompleteness:'complete',measurementStatus:'unknown',
   rawKxciResponse:[times[r].literal,...signals.map((_,m)=>values[r*signals.length+m].literal)].join(';')};
  for(const [m,s] of signals.entries()){
   const value=missed?null:finite(values[r*signals.length+m]);
   out[s.role+SMU_TIMED_FIELD[s.quantity]]=value;
   if(value===null)out.measurementCompleteness='partial';
  }
  for(const c of channels){
   const key='planned'+c.role[0].toUpperCase()+c.role.slice(1)+(c.mode==='current'?'CurrentA':'VoltageV');
   out[key]=c.levels[segment];
  }
  rows.push(out);
 }
 if(skipped!==skippedCount)throw Error('时间偏置跳过读数计数不一致');
 return rows;
}
function smuPulseValues(raw,count){
 const values=String(raw).trim().replace(/;\s*$/,'').split(';').map(literal=>parseSystemValues(literal));
 if(values.length!==count||values.some(items=>items.length!==1))throw Error('SMU 脉冲实测列点数不一致');
 return values.map(items=>items[0]);
}
async function executeSmuPulseTask(p,io){
 const {command,wait,cancelled,onBatch}=io;
 const waitForPoll=io.waitForPoll||wait;
 let switched=false,attempted=false,idle=false,state='completed',shutdown='not-started',error='',timedReadbackComplete=false;
 const append=e=>{error+=(error?'；':'')+String(e.message||e);};
 const status=async()=>{
  const flags=parseStatusByte(await command('SP',true));
  if(flags.syntaxError)throw Error('SMU 脉冲指令状态异常 SP='+flags.value);
  return flags;
 };
 const waitIdle=async(seconds,stopDuringWait)=>{
  const deadline=Date.now()+seconds*1000;
  for(let checks=0;checks<seconds*5&&Date.now()<deadline;checks++){
   if(stopDuringWait&&cancelled())return false;
   if(!(await status()).busy)return true;
   await (stopDuringWait?waitForPoll:wait)(200);
  }
  throw Error('等待 SMU 脉冲仪器空闲超时');
 };
 try{
  if((await status()).busy)throw Error('4200A 正在执行其他测试');
  if(p.rpmRoutes?.length){
   const pulse=String(await command(':PMU:TEST:STATUS?',true)).trim().replace(/,\s*$/,'');
   if(pulse!=='0')throw Error('PMU 正在测量或状态无法确认；未切换 RPM');
   for(const route of p.rpmRoutes)await command(':PMU:OUTPUT:STATE '+route.pulseChannel+',0');
  }
  if(cancelled())return {state:'stopped',shutdown,error};
  switched=true;
  await command('UL');await status();
  let description;try{description=await command(p.description,true)}catch(e){throw corunTaskApi().kultInterfaceError(p.description,false,e)}
  if(kultSignature(description)!==p.signature)throw corunTaskApi().kultInterfaceError(p.description,true);
  if(!cancelled()){
   attempted=true;
   const moduleReply=command(p.moduleExecute);
   if(p.timed)io.onTimedPhase?.('waiting-for-module');
   await moduleReply;
   if(p.progressPlan)io.onModuleStarted?.({...p.progressPlan,startedAt:Date.now()});
   // Smutimed is never interrupted: AB during the module left KXCI busy until restarted
   // (4200A 1498377, 2026-12-08). A stop waits for the planned end and keeps the data.
   const planS=p.timed?Math.ceil(p.timed.cycles*p.timed.plan.cycleMs/1000)+15:180;
   idle=await waitIdle(planS,!p.timed);
   if(idle&&(p.timed||!cancelled())){
    if(p.timed)io.onTimedPhase?.('reading-results');
    const [receipt]=smuPulseValues(await command(p.receipt,true),1);
    if(receipt.value!==p.token&&p.timed){
     // Smutimed reports its return code in et[0] and the failing LPT status in ed[0].
     const code=await command('GN et 1',true).then(r=>smuPulseValues(r,1)[0].value).catch(()=>null);
     const lpt=await command('GN ed 1',true).then(r=>smuPulseValues(r,1)[0].value).catch(()=>null);
     const what=SMU_TIMED_ERRORS[code];
     // LPT -233: the SMU is behind an RPM that was not switched to it, i.e. the RPM wiring is wrong.
     const hint=lpt===-233?(p.rpmRoutes?.length?'。SMU 没有接通：请在 端口 界面核对各路 RPM 所接的 SMU':'。SMU 没有接通：它接在 RPM 上，请在 端口 界面为它所在的 RPM 选上这个 SMU'):'';
     throw Error('时间偏置模块未完成'+(what?'：'+what:'')+(code!==null&&code<0?'（返回 '+code+(lpt?'，LPT 状态 '+lpt:'')+'）':'')+hint);
    }
    if(receipt.value!==p.token)throw Error('SMU 脉冲没有返回本次运行的关断回执');
    const skipped=p.timed?smuPulseValues(await command('GN skipped',true),1)[0].value:0;
    const columns=[];
    for(const [i,query] of p.columns.entries()){
     if(cancelled()&&!p.timed)break;
     columns.push(parseWithEvidence(await command(query,true),raw=>smuPulseValues(raw,p.columnCounts?.[i]??p.count),io.onRejectedReply,query,'smu-library-data'));
    }
    if(columns.length===p.columns.length&&p.timed){
     onBatch(smuTimedRows(p,columns,skipped));timedReadbackComplete=true;
    }
    else if(columns.length===p.columns.length){
     const [voltage,current,elapsed]=columns;
     if(elapsed.some(({value},i)=>value<0||(i&&value<elapsed[i-1].value)))throw Error('SMU 脉冲仪器时间无效');
     const rows=elapsed.map((time,i)=>{
      const v=voltage[i],a=current[i],drainVoltageV=Math.abs(v.value)<1e20?v.value:null,drainCurrentA=Math.abs(a.value)<1e20?a.value:null;
      const {voltage:plannedDrainVoltageV,segment:xSegment,point}=p.levels[i];
      return {sequence:i+1,cycle:1,point,timeS:time.value,timeOrigin:'instrument-after-mpulse',
       source:'4200A-KXCI-SMU-PULSE',measurementCompleteness:drainVoltageV===null||drainCurrentA===null?'partial':'complete',
       measurementStatus:'unknown',drainVoltageV,drainCurrentA,plannedDrainVoltageV,...(p.listed?{xSegment}:{}),
       ...(p.gateV===null?{}:{plannedGateVoltageV:p.gateV}),
       rawKxciResponse:[v.literal,a.literal,time.literal].join(';')};
     });
     onBatch(rows);
    }
   }
  }
  if(cancelled())state='stopped';
 }catch(e){state='failed';append(e);}
 finally{
  if(attempted){
   if(p.timed)io.onTimedPhase?.('sending-shutdown');
   let safe=true;
   if(!idle){
    try{await command('AB');await waitIdle(15,false);}
    catch(e){safe=false;append(e);}
   }
   for(const cmd of ['DE','SS','ZE',...(p.rpmRoutes||[]).map(r=>'RP '+r.pmu+', 0')]){
    try{await command(cmd);if((await status()).busy)throw Error('关闭 SMU 时仪器仍忙');}
    catch(e){safe=false;append(e);}
   }
   shutdown=safe?'commands-sent':'unconfirmed';
   if(!safe)state='failed';
   io.onShutdown?.(shutdown);
  }else if(switched){
   try{await command('DE');await status();}
   catch(e){state='failed';append(e);}
  }
 }
 const deferredStop=state!=='failed'&&cancelled()&&timedReadbackComplete;
 if(deferredStop)state='stopped';
 return {state,shutdown,error,...(deferredStop?{timedModuleCompletedBeforeStop:true}:{})};
}
// R-20261211-018: SMU overvoltage limit (KXCI Rev F 5-48, OV ch, V; 0 to 221 V, set before the
// source turns on) and PMU connection compensation (Rev F 7-5, :PMU:CONNECTION:COMP ch, type, key;
// :PMU:INIT resets it to disabled, so it follows every :PMU:INIT). ch is the card's lowest channel.
function instrumentSettings(input){
 const s=input?.instrumentSettings;if(!s)return null;
 const ov=[];
 for(const [name,value] of Object.entries(s.smuOv||{})){
  const ch=Number(/^SMU([1-9])$/.exec(name)?.[1]);if(!ch||String(value??'').trim()==='')continue;
  const v=Number(value);if(!Number.isFinite(v)||v<0||v>221)throw Error(name+' 过压上限须在 0 至 221 V');
  ov.push([ch,v]);
 }
 ov.sort((a,b)=>a[0]-b[0]);
 const comp=[s.pmuComp?.short?1:0,s.pmuComp?.offset?3:0].filter(Boolean);
 return ov.length||comp.length?{ov:ov.map(([c,v])=>'OV '+c+', '+v),limits:new Map(ov),comp}:null;
}
// A routine may carry global protection as well as a stage-specific setting. Never
// let a blank/looser stage override erase the stricter user-selected bound.
function stageInput(entry,global){
 if(!global)return entry;
 const local=instrumentSettings(entry),smuOv={};
 for(const {limits} of [global,...(local?[local]:[])])for(const [channel,value] of limits){
  const name='SMU'+channel;
  smuOv[name]=Math.min(smuOv[name]??value,value);
 }
 const comp=[...global.comp,...(local?.comp||[])];
 return {...entry,instrumentSettings:{smuOv,pmuComp:{short:comp.includes(1),offset:comp.includes(3)}}};
}
function configurePulse(p,s,over){
 // A container's setup is an allowlist union, not the commands the runner sends.
 // Apply settings at the executable leaves, then rebuild the parent's exact union.
 if(p.retentionBursts){
  const bursts=p.retentionBursts.map(burst=>({...burst,pulse:configurePulse(burst.pulse,s,over)}));
  return Object.freeze(mergeRetentionBursts(bursts,p.retentionEndS));
 }
 if(p.programs){
  const programs=Object.freeze(p.programs.map(child=>configurePulse(child,s,over)));
  const setup=Object.freeze([...new Set(programs.flatMap(child=>child.setup))]);
  return Object.freeze({...p,programs,setup});
 }
 let setup=p.setup.slice();
 for(const b of p.smuBias||[])over(b.channel,b.voltageV);
 if(p.smuBias?.length)setup=[...s.ov,...setup];
 if(s.comp.length){
  const at=setup.findIndex(c=>c.startsWith(':PMU:INIT '));
  const cards=[...new Set(setup.map(c=>/^:PMU:OUTPUT:STATE ([1-8]),1$/.exec(c)?.[1]).filter(Boolean).map(n=>2*Math.ceil(Number(n)/2)-1))].sort((a,b)=>a-b);
  if(at<0||!cards.length)throw Error('PMU 初始化或输出通道不明确，无法应用连接补偿');
  const comp=cards.flatMap(ch=>s.comp.map(t=>':PMU:CONNECTION:COMP '+ch+', '+t+', 1'));
  setup=[...setup.slice(0,at+1),...comp,...setup.slice(at+1)];
 }
 return Object.freeze({...p,setup:Object.freeze(setup)});
}
function withInstrumentSettings(compiled,input){
 const s=instrumentSettings(input);
 if(!s||compiled.stages)return compiled;
 if(compiled.corun){if(s.limits.has(compiled.channels.drain)||s.comp.length)throw Error('当前 KULT 并行模块不能继承外部 OV/PMU 补偿设定；请先核对仪器配置。');return compiled;}
 const over=(ch,v)=>{const limit=s.limits.get(ch);if(limit!==undefined&&Math.abs(v)>limit+1e-9)throw Error('SMU'+ch+' 计划输出 '+Math.abs(v)+' V 超过设定的过压上限 '+limit+' V');};
 const fields={};
 if(compiled.roleMaxV)for(const [role,v] of Object.entries(compiled.roleMaxV))over(compiled.channels[role],v);
 if(compiled.system)fields.system=Object.freeze({...compiled.system,setup:Object.freeze([...s.ov,...compiled.system.setup])});
 else if(compiled.smuPulse){
  // KULT reconfigures the sources inside the module. An OV preceding UL/EX
  // is not evidence that the module kept that limit in force.
  const ch=Object.values(compiled.channels).find(channel=>s.limits.has(channel));
  if(ch!==undefined)throw Error('KULT '+compiled.smuPulse.module+' 无法核实 SMU'+ch+' 的过压上限已生效，已阻止执行');
  return compiled;
 }else if(compiled.pulse)fields.pulse=configurePulse(compiled.pulse,s,over);
 else if(s.ov.length)fields.instrumentSetup=Object.freeze(s.ov.slice());
 return Object.freeze({...compiled,...fields,instrumentSettings:Object.freeze({overvoltage:Object.freeze(s.ov.slice()),compensation:Object.freeze(s.comp.slice())})});
}
function compileNativeSequence(input,hardware){
 const repeat=Number(input.repeat),entries=input.stages;
 if(!Number.isSafeInteger(repeat)||repeat<1||repeat>10000||!Array.isArray(entries)||!entries.length)throw Error('流程循环或测试页无效');
 const global=instrumentSettings(input),seen=new Set(),stages=entries.map((entry,i)=>{
  if(!entry?.scope?.pageId||!entry.scope.routineId||seen.has(entry.scope.stageKey||entry.scope.pageId)||!['system','pulse','smu-timed','user'].includes(entry.input?.executionMode))throw Error('流程仅包含独立测试页');
  // R-20261212-010: a stress–measure test runs as stages of one page, each with its own stage key.
  seen.add(entry.scope.stageKey||entry.scope.pageId);
  const compiled=compileSweep(stageInput(entry.input,global),hardware);
  return Object.freeze({index:i+1,scope:Object.freeze({...entry.scope}),compiled});
 });
 if(new Set(stages.map(s=>s.scope.routineId)).size!==1)throw Error('流程包含其他工程的测试页');
 const totalPoints=repeat*stages.reduce((n,s)=>n+s.compiled.totalPoints,0);
 if(!Number.isSafeInteger(totalPoints)||totalPoints<0)throw Error('流程记录数超出软件可表示范围');
 const physicalVerified=stages.every(s=>s.compiled.physicalVerified),capabilityVerified=stages.every(s=>s.compiled.capabilityVerified),requiresInterlock=stages.some(s=>s.compiled.requiresInterlock);
 const blocked=stages.find(s=>s.compiled.blockedReason);
 return Object.freeze({plan:{kind:'routine'},stages:Object.freeze(stages),repeat,totalPoints,physicalVerified,capabilityVerified,requiresInterlock,
  canExecute:stages.every(s=>s.compiled.canExecute),...(blocked?{blockedReason:'流程阶段 '+blocked.index+'：'+blocked.compiled.blockedReason}:{}),
  commandMode:'KXCI-NATIVE-ROUTINE',channels:{},active:[],
  ...(stages.some(s=>s.compiled.stopCapability)?{stopCapability:Object.freeze({mode:'stage-dependent',guaranteedShutdownWithinMs:null,
   deferredStages:Object.freeze(stages.filter(s=>s.compiled.stopCapability).map(s=>Object.freeze({stageIndex:s.index,pageId:s.scope.pageId,
    plannedModuleDurationMs:s.compiled.stopCapability.plannedModuleDurationMs})))})}:{})});
}
async function executeNativeSequence(compiled,io){
 if(compiled.blockedReason)return {state:'failed',shutdown:'not-started',error:compiled.blockedReason,stageResults:[]};
 const results=[];let sequence=0,lastShutdown='not-started',state='completed',error='',lastHybridBurst=null;
 for(let cycle=1;cycle<=compiled.repeat&&!io.cancelled();cycle++){
  for(const stage of compiled.stages){
   if(io.cancelled())break;
   const stageInfo={...stage.scope,routineCycle:cycle,stageIndex:stage.index,...(stage.compiled.stopCapability?{stopCapability:stage.compiled.stopCapability}:{})};
   // Keep the full settings once per stage, not in every row and journal chunk.
   const {pageId,routineId,stageKey}=stage.scope;
   const rowScope={pageId,routineId,...(stageKey?{stageKey}:{}),routineCycle:cycle,stageIndex:stage.index};
   const post=stage.scope.hybrid?.phase==='post-burst';
   const anchor=lastHybridBurst;
   if(post&&(anchor?.pageId!==pageId||anchor.cycle!==cycle||anchor.burst!==stage.scope.hybrid.burst))
    return {state:'failed',shutdown:lastShutdown,error:'缺少同一序列的 PMU 完成与正常关断回执；不启动段后读数。',stageResults:results};
   lastHybridBurst=null;

   let local=0,result,entered=false;
   try{
    io.onStage?.(stageInfo);
    const program=stage.compiled.pulse||stage.compiled.smuPulse||stage.compiled.system;
    // R-20261209-035: a Point By Point (user mode) stage runs through the runner's user-mode executor.
    if(!program)result=await io.executeUser(stage.compiled,rows=>io.onBatch(rows.map(row=>{
     const elapsed=post?Date.now()-anchor.pmuIdleObservedAtMs:null;
     return {...row,...rowScope,stageSequence:++local,sequence:++sequence,...(post?{
      timeS:elapsed>=0?elapsed/1000:null,timeOrigin:'host-observed-pmu-idle',
      pulseReadPhase:'post-burst',pulseBurst:anchor.burst,pmuIdleObservedAtMs:anchor.pmuIdleObservedAtMs,
      ...(stage.scope.hybrid.interleaved?{interleavePoint:anchor.burst,programmedGatePmuV:stage.scope.hybrid.gateV,
       programmedBodyPmuV:stage.scope.hybrid.bodyV,programmedDrainSmuV:stage.scope.hybrid.drainV}:{})}: {})};
    })));
    else{
    io.beginProgram(program);entered=true;
    result=await (stage.compiled.pulse?executePulseTask:stage.compiled.smuPulse?executeSmuPulseTask:executeSystemProgram)(program,{onRejectedReply:io.onRejectedReply,command:io.command,wait:io.wait,waitForPoll:io.waitForPoll,cancelled:io.cancelled,onShutdown:io.onShutdown,
     onBatch:rows=>io.onBatch(rows.map(row=>({...row,...rowScope,stageSequence:++local,sequence:++sequence}))),
     onModuleStarted:timer=>io.onModuleStarted?.(timer),onTimedPhase:phase=>io.onTimedPhase?.(phase),
     onPreview:rows=>typeof io.onPreviewWindow==='function'
      ?io.onPreviewWindow(rows,rowScope,local,sequence)
      :io.onPreview(rows.map((row,i)=>({...row,...rowScope,stageSequence:local+i+1,sequence:sequence+i+1})))});
    }
   }catch(e){result={state:'failed',shutdown:'unconfirmed',error:String(e.message||e)};}
   finally{if(entered)try{io.endProgram();}catch(e){result={state:'failed',shutdown:'unconfirmed',error:String(e.message||e)};}
    if(typeof io.onPreviewWindow==='function')io.onPreviewWindow([]);else io.onPreview([]);}
   lastShutdown=result.shutdown;
   if(stage.scope.hybrid?.phase==='burst'&&result.state==='completed'&&lastShutdown==='commands-sent'&&
      Number.isFinite(result.pmuIdleObservedAtMs))
    lastHybridBurst={pageId,cycle,burst:stage.scope.hybrid.burst,pmuIdleObservedAtMs:result.pmuIdleObservedAtMs};
   const timedCompletion=result.timedModuleCompletedBeforeStop?{timedModuleCompletedBeforeStop:true}:{};
   const record={...stageInfo,...(post?{hybrid:{...stageInfo.hybrid,pmuIdleObservedAtMs:anchor.pmuIdleObservedAtMs,
    timeOrigin:'host-observed-pmu-idle'}}:{}),state:result.state,shutdown:result.shutdown,error:result.error,rows:local,...timedCompletion,...(result.drainPreTriggerSnapshot?{drainPreTriggerSnapshot:result.drainPreTriggerSnapshot}:{})};results.push(record);io.onStageResult?.(record);
   if(result.state!=='completed'||result.shutdown!=='commands-sent'){state=result.state==='stopped'&&result.shutdown!=='unconfirmed'?'stopped':'failed';error=result.error|| (state==='failed'?'流程阶段未确认安全关闭':'');return {state,shutdown:lastShutdown,error,stageResults:results,...timedCompletion};}
  }
 }
 if(io.cancelled())state='stopped';
 return {state,shutdown:lastShutdown,error,stageResults:results};
}
  function dcPlanner(){
    return typeof require==='function'
      ?require('./measurement-plan.js')
      :window.DKDSPluginModules.require('com.dkts.keithley-4200','dkts-plan');
  }
  function hasAutoProbe(p){
    return Boolean(p&&(p.autoLoads?.length||p.channels?.some(c=>c.autoLoads?.length)||
      p.programs?.some(hasAutoProbe)||p.retentionBursts?.some(b=>hasAutoProbe(b.pulse))));
  }
  function compileSweep(input,hardware={}){
    const compiled=withInstrumentSettings(compileSweepCore(input,hardware),input);
    // The probe is an additional output, not a passive read. Keep its preview
    // available, but no live lease until both probe status interpretation and the
    // exact measured-load command are verified for the connected firmware.
    if(hasAutoProbe(compiled.pulse))return Object.freeze({...compiled,canExecute:false,
      blockedReason:'PMU 自动负载探测的状态与指令授权尚未核验，已阻止输出；请填写已知负载（Ω）'});
    return compiled;
  }
  function compileArbSequence(input,hardware){
   const settings=input.settings,drain=settings.sequenceDrainBias;
   if(!drain)return settings.arbPartner?compileSegmentArbPair(input,hardware):compileSegmentArb(input,hardware);
   const bias=input.smuBias?.[0],single=input.singlePmu===true;
   if(settings.terminal!=='G'||settings.arbPartner?.terminal!=='B'||input.smuBias?.length!==1||
    bias.logical!=='D'||Number(bias.voltageV)!==Number(drain.voltageV)||Number(bias.complianceA)!==Number(drain.complianceA))
    throw Error('双栅同步需要 G、B 两路 PMU 及已经规划的 D 固定偏置。');
   const slot=hardware.inventory?.slots?.find(item=>item.family==='SMU'&&item.channel===bias.channel);
   const rating=hardware.capabilities.getSmuLimits(slot,bias.voltageV,bias.complianceA);
   if(!slot?.physicalIdentityVerified||!slot.ratingsVerified||!rating.known)throw Error('漏极 SMU 型号或额定值未核验。');
   const range=drain.currentRangeA===undefined?'auto':drain.currentRangeA;
   if(range!=='auto'&&(typeof range!=='string'||!hardware.capabilities.drainFixedCurrentRanges(rating,bias.complianceA).includes(Number(range))))
    throw Error('漏极 SMU 固定电流量程与该模块或限流不匹配；请调整限流或选 Auto。');
   // DV starts the bias; select the range before TV/TI or the PMU trigger.
   if(range!=='auto'&&Number(numeric(Number(bias.complianceA)))>Number(bias.complianceA))
    throw Error('限值无法按 KXCI 数值格式无上调地表示');
   const drainRangeCommand=range==='auto'
    ?'RG '+bias.channel+','+numeric(rating.preamplifier?1e-9:1e-7)
    :'RI '+bias.channel+','+numeric(Number(range))+','+numeric(Number(bias.complianceA));
   const snapshot=drain.preTriggerSnapshot;
   if(snapshot!==undefined&&typeof snapshot!=='boolean')throw Error('漏极触发前快照设置无效。');
   if(snapshot&&(input.drainSnapshotRouteConfirmed!==true||Math.abs(Number(bias.voltageV))>1||
     !(Number(bias.complianceA)>0&&Number(bias.complianceA)<=0.01)))
    throw Error('漏极触发前快照仅支持双栅同步、D 直连 SMU、S 接 GNDU、|D| ≤ 1 V 且限流 ≤ 10 mA。');
   const compiled=withSmuBias(single?compileSegmentArb({...input,settings:{...settings,arbPartner:null}},hardware):
    compileSegmentArbPair(input,hardware),input);
   compiled.pulse=Object.freeze({...compiled.pulse,drainRangeCommand});
   if(!snapshot)return compiled;
   const query='TI'+bias.channel;
   return {...compiled,pulse:Object.freeze({...compiled.pulse,drainPreTriggerRead:query,
     reads:Object.freeze([...compiled.pulse.reads,query])})};
  }
  function compilePmuRetention(input,hardware){
   const plan=input.retentionPlan,v=input.settings,cap=hardware.capabilities;
   const limits=cap.getSegmentArbLimits('pmu',Number(v.rangeV));
   const ticks=seconds=>Math.round(seconds*1e8);
   const minimum=ticks(limits.kxciMinSegmentS),limit=ticks(limits.kxciMaxSegmentS);
   const port=/^PMU([1-9])-([12])$/.exec(input.resource);
   const withRpm=hardware.inventory?.slots?.find(row=>row.family==='PMU'&&row.channel===Number(port?.[1]))?.rpmChannels?.includes(Number(port?.[2]))===true;
   const rise=Math.max(minimum,Math.ceil(cap.pmuTransitionMinimumUs(v,0,plan.readV,false,withRpm)*100-1e-8));
   const segment=(startV,stopV,duration,measure=false)=>({startV,stopV,durationUs:duration/100,
    measure,measureStartUs:0,measureStopUs:measure?duration/100:0});
   const bursts=plan.groups.map(group=>{
    const segments=[segment(0,plan.readV,rise)],windows=[];
    const end=ticks(group.endS-group.startS)-rise;
    let cursor=rise;
    const hold=(duration,measure)=>{
     if(!duration)return;
     // TIME:ADD is limited to 1 s. Equal chunks avoid an undersized tail.
     const count=Math.ceil(duration/limit);
     if(segments.length+count>=limits.maxSegments||duration<minimum)
      throw Error('PMU 持续偏置超过段表容量，或某段小于设备最短时长；请拆分读出区间');
     for(let i=0;i<count;i++){
      const end=Math.round(duration*(i+1)/count),start=Math.round(duration*i/count);
      segments.push(segment(plan.readV,plan.readV,end-start,measure));
     }
    };
    for(const window of group.windows){
     const from=Math.max(rise,ticks(window.startS-group.startS)),to=Math.min(end,ticks(window.endS-group.startS));
     if(to<=from)throw Error('读出窗口不足以容纳 PMU 输出边沿，请延长时长');
     hold(from-cursor,false);hold(to-from,true);cursor=to;
     windows.push({...window,fromS:from/1e8,toS:to/1e8});
    }
    if(end<cursor)throw Error('保持阶段不足以容纳 PMU 输出边沿，请延长时长');
    hold(end-cursor,false);
    segments.push(segment(plan.readV,0,rise));
    const compiled=compileSegmentArb({...input,settings:{...v,arb:{loops:'1',segments}}},hardware);
    return {...group,windows,pulse:compiled.pulse,compiled};
   });
   const first=bursts[0].compiled;
   const pulse=mergeRetentionBursts(bursts,plan.durationS);
   return {...first,pulse,totalPoints:bursts.reduce((sum,b)=>sum+b.compiled.totalPoints,0),
    canExecute:bursts.every(b=>b.compiled.canExecute),requiresInterlock:bursts.some(b=>b.compiled.requiresInterlock)};
  }
  function mergeRetentionBursts(bursts,durationS){
   const union=key=>[...new Set(bursts.flatMap(b=>b.pulse[key]))];
   return {...bursts[0].pulse,setup:union('setup'),reads:union('reads'),cleanup:union('cleanup'),
    retentionBursts:bursts.map(({compiled,...burst})=>burst),retentionEndS:durationS};
  }
  function compileSmuRetention(system,input,hardware){
   const plan=input.retentionPlan,port=input.sweepProgram.terminals.drain,ch=channelNumber(port);
   const slot=hardware.inventory.slots.find(row=>row.family==='SMU'&&row.channel===ch);
   const current=plan.sourceMode==='current',rating=hardware.capabilities.getSmuLimits(slot,current?plan.complianceV:plan.readV,
    current&&plan.readA===0?undefined:current?Math.abs(plan.readA):plan.complianceA);
   if(!rating.known||rating.requiresInterlock)throw Error('保持读出需要已核验的 SMU 量程和电压保护');
   const chosen=input.retentionRangeA==='auto'?null:Number(input.retentionRangeA);
   const codes=new Map([[1e-9,1],[1e-8,2],[1e-7,3],[1e-6,4],[1e-5,5],[1e-4,6],[1e-3,7],[1e-2,8],[0.1,9],[1,10],[1e-12,11],[1e-11,12],[1e-10,13]]);
   const fitted=current||chosen===null?null:dcPlanner().fitCurrentRange(chosen,plan.complianceA);
   if(chosen!==null&&(!rating.availableCurrentRangesA.includes(chosen)||current&&(!codes.has(chosen)||Math.abs(plan.readA)>chosen)||
    !current&&(chosen>0.1||fitted.rangeA!==chosen||fitted.complianceA!==plan.complianceA)))
    throw Error('所选 SMU 量程与实装端口、设定值或限流不匹配');
   const driver=current?'DI':'DV';
   const on=driver+ch+','+(current?codes.get(chosen)||0:0)+','+numeric(current?plan.readA:plan.readV)+','+numeric(current?plan.complianceV:plan.complianceA);
   const off=driver+ch;
   const range=current?null:chosen===null?'RG '+ch+','+numeric(slot.preamplifier?1e-9:1e-7):
    'RI '+ch+','+numeric(chosen)+','+numeric(plan.complianceA);
   const routes=system.rpmRoutes||[],integration=system.timing?.integration||input.systemIntegration||'IT2';
   if(!['IT1','IT2','IT3'].includes(integration))throw Error('SMU 积分档无效');
   const setup=[':ERROR:LAST:CLEAR','EM 1,0','US','BC',integration];
   const voltage='TV'+voltageTrigger(ch),readCurrent='TI'+ch;
   const routeCommands=routes.flatMap(route=>[':PMU:OUTPUT:STATE '+route.pulseChannel+',0','RP '+route.pmu+', 2','RP '+route.pmu+', 0']);
   return {...system,setup:[...setup,on,...(range?[range]:[]),'SS','ZE','DE',...routeCommands],
    reads:[readCurrent,voltage,...(routes.length?[':PMU:TEST:STATUS?']:[])],cleanup:[off],rdNames:[],
    retentionSmu:{setup,channel:ch,on,off,range,routes,current:readCurrent,voltage,settleS:plan.readSettleS,
     groups:plan.groups,rateHz:plan.rateHz,durationS:plan.durationS}};
  }
  function compileSweepCore(input,hardware={}){
    if(input.executionMode==='routine')return compileNativeSequence(input,hardware);
    if(input.executionMode==='pmu-smu-corun')return compileCorun(input,hardware);
    if(input.executionMode==='smu-pulse')return compileSmuPulse(input,hardware);
    if(input.executionMode==='smu-timed')return compileSmuTimed(input,hardware);
    if(input.executionMode==='pulse'){
      if(input.retentionPlan)return compilePmuRetention(input,hardware);
      const mode=input.settings?.testMode;
      if(mode==='bias-steps')return input.settings.biasPartner?compileSegmentArbPair(input,hardware):compileSegmentArb(input,hardware);
      if(mode==='sequence'||mode===undefined&&input.settings?.arb!=null)
        return compileArbSequence(input,hardware);
      if(input.summary?.segments||input.settings?.xSegments?.length)return withSmuBias(compilePulseSegments(input,hardware),input);
      return withSmuBias(input.secondary?compilePulsePair(input,hardware):compilePulse(input,hardware),input);
    }
    const planner=dcPlanner();
    const plan=planner.normalizeSweepProgram(input,hardware);
    const active=ROLES.filter(role=>channelNumber(plan.terminals[role])!==null);
    const channels=Object.fromEntries(active.map(role=>[role,channelNumber(plan.terminals[role])]));
    const listRole=input.timeList?.timestampRole;
    const nativeMasterList=typeof listRole==='string'&&input.smuListPulse?.engine==='native-list'&&input.executionMode==='system'&&input.pageKind==='time'&&listRole===plan.xSweep.terminal&&active.includes(listRole);
    const measurementRole=nativeMasterList?listRole:'drain';
    if(!channels[measurementRole])throw Error('当前 KXCI 执行需要漏极 SMU');
    // KXCI SMU current-mode TI responses map SMU1..SMU8 to A..H.
    // An SMU9 assignment must not be accepted without protocol evidence.
    if(channels[measurementRole]>8)throw Error('当前 KXCI TI 电流回读仅核验 SMU1 至 SMU8，不能选择 SMU9 测量');
    if(active.some(role=>channels[role]>8))
      throw Error('当前用户模式要求所有启用 SMU 均支持 TI 通道回读（SMU1 至 SMU8）');
    const unsupported=ROLES.filter(role=>{
      const name=plan.terminals[role];
      return name!=='None'&&name!=='GNDU'&&!channelNumber(name);
    });
    if(unsupported.length)throw Error('DC KXCI 用户模式暂不支持非 SMU 电压源：'+unsupported.join(', '));
    if(input.executionMode!=='system'){
      // Rev F 5-51 documents RI ranges only up to 100 mA (4200/4201-SMU);
      // a fixed 1 A range on 4210/4211 has no documented RI form.
      const fixed=role=>[plan.portSettings[role]?.rangeMode==='fixed'?plan.portSettings[role].rangeA:'auto',
        ...[plan.xSweep,plan.pSweep].filter(a=>a?.terminal===role).flatMap(a=>a.segments.map(s=>s.rangeA))];
      if(active.some(role=>fixed(role).some(r=>r!=='auto'&&Number(r)>0.1+1e-12)))
        throw Error('KXCI RI 在 Rev F 中仅列出至 100 mA 的固定量程；1 A 请使用自动量程');
    }
    const limitRoles=active.every(role=>plan.limitsByRole?.[role]?.known);
    // Keep the hardware's documented ratings; only unresolved physical
    // interlocks and incomplete identity block output, never invent a derating.
    const physicalVerified=hardware.inventory?.physicalModelsVerified===true &&
      hardware.inventory?.hardwareLimitsVerified===true;
    let highestV=0;const roleMaxV={};
    for(const role of active){
      const axis=plan.xSweep.terminal===role?plan.xSweep:
        plan.pSweep?.terminal===role?plan.pSweep:null;
      const volts=plan.listFollowers?.[role]&&plan.sourceModes?.[role]!=='current'?plan.listFollowers[role].values:plan.generators?.[role]?plan.generators[role].segments.flatMap(s=>[s.startV,s.stopV]):plan.sourceModes?.[role]==='current'?[plan.portSettings[role].complianceV]:axis?axis.segments.flatMap(s=>[s.startV,s.stopV]):
        [plan.fixedVoltages[role]];
      highestV=Math.max(highestV,...volts.map(v=>Math.abs(v)));roleMaxV[role]=Math.max(0,...volts.map(v=>Math.abs(v)));
    }
    const requiresInterlock=highestV>21||active.some(role=>
      plan.limitsByRole?.[role]?.segmentLimits?.some(s=>s.requiresInterlock));
    const base={plan,channels,active};
    let system=input.executionMode==='system'?compileSystemPlan(base,input,hardware.inventory):null;
    if(system&&input.stopOnCompliance===false)system=Object.freeze({...system,stopOnCompliance:false});
    if(system&&input.retentionPlan)system=compileSmuRetention(system,input,hardware);
    const schedule=input.retentionSchedule;
    if(schedule!==undefined){
      if(!system||!system.timing||system.count!==1||system.cycles!==1||
         !Array.isArray(schedule)||schedule.length<1||schedule.length>4096||
         schedule.some((time,index)=>!Number.isFinite(time*1000)||time<0||index>0&&time<=schedule[index-1]))
        throw Error('无效的阻态保持计划');
      system=Object.freeze({...system,retentionSchedule:Object.freeze(schedule.slice())});
    }
    const userRpmRoutes=system?Object.freeze([]):checkUserRpmRoutes(input.rpmRoutes||[],active,channels,hardware.inventory);
    // R-20261209-004: Point By Point reads only what Outputs (and the target plot) ask for.
    const userReads=system?null:userReadPlan([...(input.requestedOutputs||[]),...(input.plotSignals||[])],active);
    // R-20261209-011: Point By Point Auto restores the instrument default autorange floor (KXCI Rev F 5-51:
    // 1 nA with a preamplifier, 100 nA without) so an earlier test's RG cannot carry over.
    const slots=hardware.inventory?.slots||[];
    const autoFloors=Object.freeze(Object.fromEntries(active.map(role=>[role,
      slots.find(s=>s.family==='SMU'&&s.channel===channels[role])?.preamplifier?1e-9:1e-7])));
    return Object.freeze({plan,channels,active,system,physicalVerified,userRpmRoutes,userReads,autoFloors,roleMaxV:Object.freeze(roleMaxV),
      capabilityVerified:limitRoles,requiresInterlock,
      canExecute:physicalVerified&&limitRoles&&!requiresInterlock,
      commandMode:system?'KXCI-SYSTEM-ME1':'KXCI-US-DV-TI',measurementChannel:channels[measurementRole],
      stopOnCompliance:input.stopOnCompliance!==false,markCompliance:input.markCompliance===true,totalPoints:input.retentionPlan?.totalPoints??schedule?.length??plan.totalPoints,integration:input.systemIntegration||'IT2',timeProgram:input.timeProgram||null});
  }
// Signals such as Id, Ig, Vd → per role whether to read current (TI) and voltage (TV).
// Without requested signals every active role is read as before.
function userReadPlan(signals,active){
 const names={d:'drain',g:'gate',s:'source',b:'body'},plan=new Map();
 for(const signal of signals){
  const m=/^([IV])([dgsb])$/i.exec(String(signal||'').trim());
  if(!m)continue;
  const role=names[m[2].toLowerCase()];
  if(!active.includes(role))throw Error('Outputs 中的 '+signal+' 没有接到 SMU');
  const entry=plan.get(role)||{current:false,voltage:false};
  entry[m[1].toUpperCase()==='I'?'current':'voltage']=true;
  plan.set(role,entry);
 }
 if(!plan.size)return null;
 const order=['drain','gate','source','body'].filter(role=>plan.has(role));
 return Object.freeze(order.map(role=>Object.freeze({role,...plan.get(role)})));
}
function voltageTrigger(channel){
 const ids=[1,2,3,4,7,8,9,10];
 if(!Number.isInteger(channel)||!ids[channel-1])throw Error('Invalid SMU voltage trigger channel');
 return ids[channel-1];
}
function parseTv(raw,channel){
 const text=String(raw??'').replace(/\0/g,'').trim().replace(/,\s*$/,'');
 // Rev F 5-2/5-42 print the reply as 'XYZ ±N.NNNN E±NN' or 'X Y Z ...';
 // accept optional whitespace between fields and before the exponent.
 const m=/^([NC])\s*([A-Z])\s*V\s*([+-]?\s*(?:\d+(?:\.\d*)?|\.\d+)\s*[Ee]\s*[+-]?\d+)$/i.exec(text);
 if(!m)throw Error('KXCI TV 原始响应无法解析：'+text.slice(0,95));
 const trigger=voltageTrigger(channel),observed=m[2].toUpperCase().charCodeAt(0)-64;
 if(observed!==trigger)throw Error('KXCI TV 响应通道无法确认：SMU'+channel+' / '+m[2]);
 const voltageV=Number(m[3].replace(/\s+/g,''));if(!Number.isFinite(voltageV)||Math.abs(voltageV)>=9e37)throw Error('TV 读数无效');
 return Object.freeze({voltageV,status:m[1].toUpperCase(),rawResponse:text,channel:m[2].toUpperCase(),requestedSmU:channel,trigger});
}
  function parseTi(raw,expectedChannel){
    const text=String(raw??'').replace(/\0/g,'').trim().replace(/,\s*$/,'');
    // 4200A user-mode: status letter, channel letter, I, signed scientific reading.
    // Rev F 5-2/5-41: 'XYZ ±N.NNNN E±NN'; whitespace between fields is optional.
    const m=/^([A-Z])\s*([A-Z])\s*I\s*([+-]?\s*(?:\d+(?:\.\d*)?|\.\d+)\s*[Ee]\s*[+-]?\d+)$/i.exec(text);
    if(!m)throw Error('KXCI TI 原始响应无法解析：'+text.slice(0,95));
    const currentA=Number(m[3].replace(/\s+/g,''));
    if(!Number.isFinite(currentA))throw Error('KXCI TI 返回非有限电流');
    const status=m[1].toUpperCase();
    if(!['N','C'].includes(status))throw Error('KXCI TI 状态异常：'+status);
    const requested=integer(expectedChannel,'TI 请求通道',1,8);
    const channel=m[2].toUpperCase();
    const observed='ABCDEFGH'.indexOf(channel)+1;
    if(observed!==requested)
      throw Error('KXCI TI 响应通道不匹配：请求 SMU'+requested+'，返回 '+channel+
        (observed?' (SMU'+observed+')':' (未知通道)'));
    return Object.freeze({currentA,status,channel,
      rawResponse:text,requestedSmU:requested});
  }
  // Verified on 4200A 1498377: :ERROR:LAST:GET answers "ACK" when there is no
// error and e.g. "KXCI command error. (-992)\r\n" after a rejected command.
function kxciLastError(raw){
 const text=String(raw??'').replace(/\0/g,'').trim().replace(/,+$/,'');
 if(!text||/^ACK$/i.test(text)||/^no\s+errors?\b/i.test(text))return '';
 const code=text.match(/\((-?\d+)\)/);
 return code&&Number(code[1])===0?'':text.replace(/\s+/g,' ');
}
function parseStatusByte(raw){
    const text=String(raw??'').trim().replace(/,\s*$/,'');
    if(!/^\d{1,3}$/.test(text)||Number(text)>255)throw Error('KXCI SP 状态字节无法解析：'+text);
    const value=Number(text);
    return {value,ready:Boolean(value&1),syntaxError:Boolean(value&2),busy:Boolean(value&16)};
  }
  function createRunner(options={}){
    const {controller,execution}=options;
    const wait=typeof options.wait==='function'?options.wait:null;
    const onProgress=typeof options.onProgress==='function'?options.onProgress:null;
    const onProgressSignal=typeof options.onProgressSignal==='function'?options.onProgressSignal:null;
    if(!controller||typeof controller.measurementExchange!=='function')
      throw Error('缺少经过身份验证的 KXCI 会话');
    let job=null,sequence=0;
    const PLOT_PAGE_ROWS=512;
    const PLOT_NUMBERS=new Set(('timeS corunPmuTimeS corunHostBeginS corunHostEndS drainVoltageV gateVoltageV sourceVoltageV bodyVoltageV drainCurrentA gateCurrentA sourceCurrentA bodyCurrentA '+
     'pulseVoltageV pulseCurrentA retentionResistanceOhm retentionMeanA retentionMeanV retentionMeanResistanceOhm plannedXVoltageV plannedXCurrentA '+
     'peFieldKVcm pePolarizationUCcm2 peWriteV peReadConductanceS plannedDrainVoltageV plannedGateVoltageV plannedPVoltageV plannedPCurrentA '+
     'cycle pPoint pRepeat xRepeat xSegment pVoltageV pulseChannelSequence').split(' '));
    // The system-mode RD preview is a replaceable prefix, not another
    // committed stream. Remember the announced length, not an eagerly copied
    // array; acquisition may append to that same array before its next signal.
    function rememberPreview(j,rows,scope=null,local=0,global=0){
      if(!rows.length){j.plotPreview=null;return;}
      const previous=j.plotPreview;
      if(previous?.rows===rows&&previous.scope===scope&&previous.local===local&&
         previous.global===global&&rows.length>=previous.length){
        previous.length=rows.length;return;
      }
      j.plotPreview={id:(j.plotPreviewEpoch=(j.plotPreviewEpoch||0)+1),rows,
       length:rows.length,base:j.rows.length,scope,local,global};
    }
    function previewRow(preview,i){
      const row=preview.rows[i];
      return preview.scope?{...row,...preview.scope,stageSequence:preview.local+i+1,sequence:preview.global+i+1}:row;
    }
    function liveWindow(j){
      if(j.state!=='running')return [];
      const p=j.plotPreview,skip=p?Math.max(0,j.rows.length-p.base):0,
       count=p?Math.max(0,p.length-skip):0;
      const preview=[];
      for(let i=p?Math.max(skip,p.length-4096):0;p&&i<p.length;i++)preview.push(previewRow(p,i));
      if(count>=4096)return preview;
      const live=j.rows.slice(count-4096);
      const stage=j.currentStage;
      const current=stage?live.filter(r=>r.stageIndex===stage.stageIndex&&r.routineCycle===stage.routineCycle):live;
      return preview.length?current.concat(preview):current;
    }
    function plotReadState(){
      const j=job;
      if(!j)return null;
      const p=j.plotPreview;
      const skip=p?Math.min(p.length,Math.max(0,j.rows.length-p.base)):0;
      const preview=p&&p.length>skip?{id:p.id,base:p.base,start:skip,end:p.length}:null;
      return Object.freeze({jobId:j.id,committed:j.rows.length,preview:preview&&Object.freeze(preview),running:!j.finishedAt});
    }
    // This is a private renderer callback, not a tool/capability or a copy of
    // the acquisition journal. Return only requested numeric quantities and
    // grouping identifiers; never raw response strings or instrument metadata.
    function readPlotRows({jobId,start,limit=PLOT_PAGE_ROWS,previewId=null,fields=[]}={}){
      const j=job;if(!j||jobId!==j.id)return null;
      if(!Number.isSafeInteger(start)||start<0||!Number.isInteger(limit)||limit<1||limit>PLOT_PAGE_ROWS||
         !Array.isArray(fields)||fields.length>PLOT_NUMBERS.size||!fields.every(k=>PLOT_NUMBERS.has(k)))
       throw Error('Invalid live plot range');
      const p=previewId==null?null:j.plotPreview;
      if(previewId!=null&&p?.id!==previewId)return null;
      const first=p?Math.min(p.length,Math.max(start,j.rows.length-p.base)):Math.min(start,j.rows.length);
      const end=Math.min(first+limit,p?p.length:j.rows.length),rows=[],stageSignals={};
      const defaultSignals=j.compiled.system?.timing||j.compiled.system?.timeList?j.compiled.system.requestedOutputs:null;
      for(let i=first;i<end;i++){
       const row=p?p.rows[i]:j.rows[i],scope=p?.scope||row;
       const stageIndex=scope.stageIndex;
       if(stageIndex&&!Object.hasOwn(stageSignals,stageIndex)){
        const signals=j.compiled.stages?.[stageIndex-1]?.scope?.timeSignals;
        if(signals)stageSignals[stageIndex]=signals.slice();
       }
       const sample={rowIndex:(p?p.base:0)+i,pageId:scope.pageId||null,routineId:scope.routineId||null,
        stageIndex:stageIndex||null,routineCycle:scope.routineCycle||null,
        pulse:row.source==='4200A-KXCI-PMU',resource:row.pulseResource||null,preview:!!p,
        sequence:p?.scope?p.global+i+1:row.sequence};
       for(const key of fields){
        const value=row[key];
        if((typeof value==='number'||value===null)&&!Object.hasOwn(sample,key))sample[key]=value;
       }
       rows.push(sample);
      }
      return {start:first,nextCursor:end,rows,defaultSignals:defaultSignals?.slice()||null,stageSignals};
    }
    function publicState(cursor=0,view){
      const j=job;
      if(!j)return {state:'idle',running:false,rows:[],nextCursor:0,totalRows:0};
      const from=integer(cursor,'数据游标',0,j.rows.length);
      const summary=view?.summary===true;
      const rows=summary?[]:j.rows.slice(from,Math.min(from+250,j.rows.length));
      // A task may already have failed while its asynchronous shutdown is active.
      // Keep the execution lease visible until the cleanup has actually finished.
      const running=!j.finishedAt;
      const stopCapability=j.compiled.stages?j.currentStage?.stopCapability:j.compiled.stopCapability;
      return {runId:j.id,state:running&&j.state==='failed'?'stopping':j.state,running,
        totalPoints:j.compiled.totalPoints,totalRows:j.rows.length,
        nextCursor:from+rows.length,rows,liveRows:view?.rowsOnly||summary?[]:liveWindow(j),currentStage:j.currentStage||null,
        timeSignals:j.currentStage?.timeSignals||(j.compiled.system?.timing||j.compiled.system?.timeList?j.compiled.system.requestedOutputs:null),
        stageResults:view?.rowsOnly||summary?[]:(j.stageResults?.slice()||[]),error:j.error,moduleTimer:j.state==='running'&&j.moduleTimer||null,
        ...(summary?{receivedRows:Math.max(j.rows.length,j.plotPreview?j.plotPreview.base+j.plotPreview.length:0)}:{}),
        ...(j.compiled.stopCapability?{stopCapability:j.compiled.stopCapability}:{}),
        ...(j.stopRequestedAt?{stopRequestedAt:j.stopRequestedAt}:{}),
        ...(j.timedModuleCompletedBeforeStop?{timedModuleCompletedBeforeStop:true}:{}),
        ...(running&&stopCapability?{activeStopCapability:stopCapability,stopPhase:j.timedPhase||'before-module'}:{}),
        shutdown:j.shutdown,startedAt:j.startedAt,finishedAt:j.finishedAt,...(j.autoLoad?{autoLoad:j.autoLoad}:{}),...(j.drainPreTriggerSnapshot?{drainPreTriggerSnapshot:j.drainPreTriggerSnapshot}:{})};
    }
    async function command(cmd,reply=false){
      const r=await controller.measurementExchange(cmd,reply);
      return String(r||'');
    }
    async function shutdown(j){
      // DVn with no arguments disables that SMU output (KXCI Rev F 5-40, ex. 2 on 5-55).
      let ok=true;
      const failed=[];
      // Drain a prior syntax flag before checking the off commands themselves.
      try{await command('SP',true);}catch{}
      for(const role of [...j.compiled.active].reverse()){
        try{
          await command('DV'+j.compiled.channels[role]);
          const flags=parseStatusByte(await command('SP',true));
          if(flags.syntaxError||flags.busy)throw Error('关闭命令状态异常 SP='+flags.value);
        }
        catch(e){ok=false;failed.push(role+': '+String(e.message||e));}
      }
      j.shutdown=ok?'commands-sent':'unconfirmed';
      if(!ok)j.error=(j.error?j.error+'；':'')+
        '输出关闭未获确认，请在仪器现场检查：'+failed.join('; ');
      return ok;
    }
    // UI and journal consumers fetch their own cursors; don't allocate a second
    // 250-row page and 4096-row live window just to signal that state changed.
    function progress(){
      try{onProgressSignal?.();}catch{}
      try{onProgress?.(publicState(0));}catch{}
    }
    async function waitForPoll(j,delay){
      if(delay<=0||j.cancelled)return;
      if(!wait)throw Error('宿主缺少受控时序调度器');
      const pending=wait(delay);
      try{
        await Promise.race([Promise.resolve(pending),new Promise(resolve=>{
          j.wake=()=>{try{pending?.cancel?.();}finally{resolve();}};
        })]);
      }finally{j.wake=null;}
    }
    function recordShutdown(job,status){
      job.shutdown=status;
      try{options.onShutdownEvidence?.(status);}catch{}
      if(job.cancelled||status==='unconfirmed')progress();
    }
    async function executeNative(j,lease){
      try{
        const {smuPulse,pulse,system}=j.compiled;
        const program=smuPulse||pulse||system;
        controller.beginSystemProgram(program);
        const task=smuPulse?executeSmuPulseTask:pulse?executePulseTask:executeSystemProgram;
        const result=await task(program,{onRejectedReply:options.onRejectedReply,command,wait,waitForPoll:delay=>waitForPoll(j,delay),cancelled:()=>j.cancelled,
          onShutdown:status=>recordShutdown(j,status),
          onBatch:rows=>{j.rows.push(...rows);progress();},
          onAutoLoad:list=>{j.autoLoad=list;progress();},
          onModuleStarted:timer=>{j.moduleTimer=timer;progress();},
          onTimedPhase:phase=>{j.timedPhase=phase;progress();},
          onPreview:rows=>{rememberPreview(j,rows);progress();}});
        Object.assign(j,result);
      }catch(error){j.state='failed';j.error=String(error.message||error);j.shutdown='unconfirmed';}
      finally{controller.endSystemProgram();j.plotPreview=null;j.finishedAt=new Date().toISOString();lease.end();}
      return publicState(0);
    }
    async function executeRoutine(j,lease){
     try{j.stageResults=[];
      const result=await executeNativeSequence(j.compiled,{onRejectedReply:options.onRejectedReply,command,wait,waitForPoll:delay=>waitForPoll(j,delay),onShutdown:status=>recordShutdown(j,status),cancelled:()=>j.cancelled,beginProgram:p=>controller.beginSystemProgram(p),executeUser:(compiled,onBatch)=>executeUserStage(j,compiled,onBatch),endProgram:()=>controller.endSystemProgram(),onStage:s=>{j.currentStage=s;j.moduleTimer=null;j.timedPhase=null;j.shutdown='pending';progress();},onTimedPhase:phase=>{j.timedPhase=phase;progress();},onModuleStarted:timer=>{j.moduleTimer=timer;progress();},onStageResult:r=>{j.stageResults.push(r);progress();},onBatch:rows=>{j.rows.push(...rows);progress();},onPreviewWindow:(rows,scope,local,sequence)=>{rememberPreview(j,rows,scope,local,sequence);progress();}});Object.assign(j,result);
     }catch(e){j.state='failed';j.error=String(e.message||e);j.shutdown='unconfirmed';}
     finally{j.plotPreview=null;j.finishedAt=new Date().toISOString();lease.end();}return publicState(0);
    }
    async function execute(j,lease){
      if(j.compiled.corun){
        const p=j.compiled.corun;try{
          const r=await corunTaskApi().executeCorun(p.wireInput,{acquire:()=>controller.acquireCorun(p.topology,j.id+'-'+j.startedAt),
           wait,now:()=>Date.now(),cancelled:()=>j.cancelled,onPhase:phase=>{j.timedPhase=phase;progress()}});
          if(r.result)j.rows.push(...corunRows(r.result,p));
          j.state=r.state;j.error=r.error;j.shutdown=r.shutdown;progress();
        }catch(e){j.state='failed';j.error=String(e.message||e);j.shutdown='unconfirmed'}
        finally{j.finishedAt=new Date().toISOString();lease.end()}return publicState(0);
      }
      if(j.compiled.stages)return executeRoutine(j,lease);
      if(j.compiled.system||j.compiled.pulse||j.compiled.smuPulse)return executeNative(j,lease);
      try{await executeUserMode(j);}
      finally{j.finishedAt=new Date().toISOString();lease.end();}
      return publicState(0);
    }
    // R-20261209-035: KXCI user mode (Point By Point and user-mode time tests), for a single run and for
    // every stage and cycle of a routine. Settles j.state and j.shutdown; the caller ends the lease.
    async function executeUserMode(j,onPointAccepted=progress){
      const plan=j.compiled.plan;
      const lastCommands=Object.create(null);
      let previousP=null,timeOrigin=null;
      let outputAttempted=false;
      const switchedRpm=[];
      // SP after an RPM/page command: wait while busy, fail on a syntax error.
      const settleRpm=async()=>{
        for(let i=0;i<30;i++){
          const flags=parseStatusByte(await command('SP',true));
          if(flags.syntaxError){
            let detail='';
            try{detail=kxciLastError(await command(':ERROR:LAST:GET',true));}catch(error){detail=String(error.message||error);}
            throw Error('RPM 切换命令错误（SP='+flags.value+'）：'+(detail||'请查看仪器 KXCI Console'));
          }
          if(!flags.busy)return;
          await waitForPoll(j,100);
        }
        throw Error('RPM 切换后 SP 持续 Busy');
      };
      const timing=j.compiled.timeProgram;
      const started=Date.now();
      const waitFor=delay=>waitForPoll(j,delay);
      const verifyError=async()=>{
        const flags=parseStatusByte(await command('SP',true));
        if(flags.syntaxError){
          let detail='';
          try{detail=kxciLastError(await command(':ERROR:LAST:GET',true));}catch(error){detail=String(error.message||error);}
          throw Error('KXCI 命令错误（SP='+flags.value+'）：'+(detail||'请查看仪器 KXCI Console'));
        }
        if(flags.busy)throw Error('仪器仍处于 Busy 状态，拒绝叠加新的测量');
      };
      try{
        const initialStatus=parseStatusByte(await command('SP',true));
        if(initialStatus.busy)throw Error('仪器已有测量正在运行；未启动本次输出');
        await command(':ERROR:LAST:CLEAR');
        await command('EM 1,0');
        // R-20261201-008: route RPM-attached SMUs to the SMU path before user mode.
        const userRpmRoutes=j.compiled.userRpmRoutes||[];
        if(userRpmRoutes.length){
          const pulseState=String(await command(':PMU:TEST:STATUS?',true)).trim().replace(/,\s*$/,'');
          if(pulseState!=='0')throw Error('PMU 正在测量或状态无法确认；未切换 RPM');
          await command('SS');await settleRpm();
          await command('ZE');await settleRpm();
          for(const route of userRpmRoutes){
            await command(':PMU:OUTPUT:STATE '+route.pulseChannel+',0');await settleRpm();
            switchedRpm.push(route);
            await command('RP '+route.pmu+', 2');await settleRpm();
          }
        }
        for(const c of j.compiled.instrumentSetup||[]){await command(c);await verifyError();}
        await command('US');
        await command('BC');
        // IT2 is the documented medium/default preset. Do not inherit IT1/IT3 from a previous run.
        const integration=timing?.integration||j.compiled.integration||'IT2';
        if(!['IT1','IT2','IT3'].includes(integration))throw Error('测量速度无效');
        await command(integration);
        await verifyError();
        for(const point of points(plan)){
          if(j.cancelled)break;
          for(const role of j.compiled.active){
            const ch=j.compiled.channels[role];
            const voltage=point.voltages[role];
            const setting=plan.portSettings[role];
            const isX=plan.xSweep.terminal===role;
            const isP=plan.pSweep?.terminal===role;
            const segmentRange=isX?point.rangeX:isP?point.rangeP:'auto';
            let selected=segmentRange!=='auto'?Number(segmentRange):
              setting.rangeMode==='fixed'?Number(setting.rangeA):null;
            let compliance=setting.complianceMode==='custom'?
              setting.complianceA:(selected??setting.complianceA);
            // R-20261209-029: range and compliance follow the smaller of the two (same rule as the plan check).
            if(selected!==null)({rangeA:selected,complianceA:compliance}=dcPlanner().fitCurrentRange(selected,compliance));
            const code='DV'+ch+',0,'+numeric(voltage)+','+numeric(compliance);
            // R-20261209-025: a new sweep segment with another measurement range re-sends DV even
            // when it starts at the previous level, then applies its own RI (fixed) or RG (Auto).
            const rangeKey=selected!==null?'fixed '+numeric(selected):'auto';
            if(lastCommands[role+'-segment-range']!==undefined&&lastCommands[role+'-segment-range']!==rangeKey)delete lastCommands[role];
            lastCommands[role+'-segment-range']=rangeKey;
            if(lastCommands[role]!==code){
              outputAttempted=true;
              await command(code);
              await verifyError();
              lastCommands[role]=code;
              // DV may change range state; reapply the selected range after a new source level.
              delete lastCommands[role+'-range'];
            }
            if(selected!==null){
              const rangeCode='RI '+ch+','+numeric(selected)+','+numeric(compliance);
              if(lastCommands[role+'-range']!==rangeCode){
                await command(rangeCode);
                await verifyError();
                lastCommands[role+'-range']=rangeCode;
              }
            }else if(setting.rangeMode==='limited-auto'||j.compiled.autoFloors?.[role]){
              const floor=setting.rangeMode==='limited-auto'?Number(setting.rangeA):j.compiled.autoFloors[role];
              const rangeCode='RG '+ch+','+numeric(floor);
              if(lastCommands[role+'-range']!==rangeCode){
                await command(rangeCode);
                await verifyError();
                lastCommands[role+'-range']=rangeCode;
              }
            }
            if(j.cancelled)break;
          }
          if(j.cancelled)break;
          if(timing&&timeOrigin===null)timeOrigin=Date.now();
          // R-20261211-019: a held retention read follows its own (log or linear) schedule.
          const plannedS=timing?.schedule?timing.schedule[point.xRepeat-1]:
            timing?(point.cycle-1)*timing.durationS+timing.startS+(point.xRepeat-1)*timing.intervalS:null;
          const deadline=timing?timeOrigin+plannedS*1000:null;
          const delay=timing?Math.max(0,deadline-Date.now()):point.delayMs+(point.changedP&&previousP!==null?point.pDelayMs:0);
          previousP=point.pPoint;
          await waitFor(delay);
          if(timing&&!j.cancelled&&Date.now()>deadline+timing.windowS*1000)throw Error('I–T 采样窗口已错过');
          const sampleStarted=Date.now();
          if(j.cancelled)break;
          // TI samples one SMU at a time. All actively driven terminals need
          // their own compliance check; a healthy drain never proves the gate
          // or source is within its independent current protection.
          // R-20261209-004: with Outputs set, read only those ports and quantities (Is can be skipped).
          const readPlan=j.compiled.userReads||['drain',...j.compiled.active.filter(role=>role!=='drain')].map(role=>({role,current:true,voltage:true}));
          const rolesToRead=readPlan.map(entry=>entry.role);
          const readings=Object.create(null);
          let complianceRole=null,readError=null;
          for(const {role,current,voltage:readVoltage} of readPlan){
            if(j.cancelled)break;
            const channel=j.compiled.channels[role];
            try{
             readings[role]={currentA:null,rawResponse:null,status:null,voltageV:null,voltageRaw:null,voltageStatus:null};
             if(current){
              const query='TI'+channel;
              const sample=parseWithEvidence(await command(query,true),raw=>parseTi(raw,channel),options.onRejectedReply,query,'smu-ti-data');
              Object.assign(readings[role],sample);
              if(sample.status==='C')complianceRole=complianceRole||role;
             }
             if(j.cancelled)break;
             // R-20261209-006: only Outputs are read; the extra voltage read at compliance belongs to the optional C flag.
             if(readVoltage){
              const query='TV'+voltageTrigger(channel);
              const voltage=parseWithEvidence(await command(query,true),raw=>parseTv(raw,channel),options.onRejectedReply,query,'smu-tv-data');
              Object.assign(readings[role],{voltageV:voltage.voltageV,voltageRaw:voltage.rawResponse,voltageStatus:voltage.status});
              if(voltage.status==='C')complianceRole=complianceRole||role;
             }
             // Stop reading other ports only when the test stops at compliance; Continue reads every Output.
             if(complianceRole&&j.compiled.stopOnCompliance!==false)break;
            }catch(e){readError=e;break;}
          }
          // Keep a partial row if cancellation arrives between channel reads,
          // rather than fabricating values for channels never measured.
          if(Object.values(readings).some(value=>Number.isFinite(value.currentA)||Number.isFinite(value.voltageV))){
            const now=Date.now();
            const full=readPlan.every(({role,current,voltage})=>(!current||Number.isFinite(readings[role]?.currentA))&&(!voltage||Number.isFinite(readings[role]?.voltageV)));
            j.rows.push(Object.freeze({
              timeS:(now-(timeOrigin??started))/1000,plannedTimeS:plannedS,
              sampleStartS:timing?(sampleStarted-timeOrigin)/1000:null,
              sampleWindowOverrun:timing?now>deadline+timing.windowS*1000:false,
              voltageV:readings.drain?.voltageV??null,
              currentA:readings.drain?.currentA??null,
              drainCurrentA:readings.drain?.currentA??null,
              gateCurrentA:readings.gate?.currentA??null,
              sourceCurrentA:readings.source?.currentA??null,
              sourceVoltageV:readings.source?.voltageV??null,
              drainVoltageV:readings.drain?.voltageV??null,gateVoltageV:readings.gate?.voltageV??null,
              bodyCurrentA:readings.body?.currentA??null,bodyVoltageV:readings.body?.voltageV??null,
              plannedSourceVoltageV:point.voltages.source,plannedDrainVoltageV:point.voltages.drain,plannedGateVoltageV:point.voltages.gate,plannedBodyVoltageV:point.voltages.body??null,
              xVoltageV:readings[plan.xSweep.terminal]?.voltageV??null,pVoltageV:plan.pSweep?readings[plan.pSweep.terminal]?.voltageV??null:null,
              plannedXVoltageV:point.xVoltageV,plannedPVoltageV:point.pVoltageV,timeOrigin:'host-elapsed',
              sequence:j.rows.length+1,cycle:point.cycle,pRepeat:point.pRepeat,
              pPoint:point.pPoint,pSegment:point.pSegment,
              xRepeat:point.xRepeat,xSegment:point.xSegment,
              point:point.xPoint,
              measurementStatus:complianceRole?'C':'N',
              complianceRole,measurementCompleteness:full?'complete':'partial',
              measurementOrder:[...rolesToRead.filter(role=>Boolean(readings[role]))],
              measurementStatusByRole:Object.fromEntries(
                Object.entries(readings).map(([role,value])=>[role,value.status==='C'||value.voltageStatus==='C'?'C':
                 [value.status,value.voltageStatus].filter(Boolean).every(status=>status==='N')?'N':'unknown'])),
              rawKxciResponses:Object.fromEntries(Object.entries(readings).flatMap(([role,value])=>[...(value.rawResponse?[[role+':I',value.rawResponse]]:[]),...(value.voltageRaw?[[role+':V',value.voltageRaw]]:[])])),
              ...(timing?.retention?{retentionResistanceOhm:Number.isFinite(readings.drain?.voltageV/readings.drain?.currentA)&&readings.drain?.currentA!==0?
                Math.abs(readings.drain.voltageV/readings.drain.currentA):null,retentionHold:true}:{}),
              rawKxciResponse:Object.values(readings).map(value=>value.rawResponse||value.voltageRaw).find(Boolean),source:'4200A-KXCI-TI'
            }));
            onPointAccepted?.();
          }
          if(timing&&Date.now()>deadline+timing.windowS*1000&&!j.cancelled)throw Error('I–T 超出采样窗口，已保留真实读数并停止');
          if(readError)throw readError;
          // U2: On limit = Skip records the compliance point (flagged C) and keeps sweeping.
          if(complianceRole&&j.compiled.stopOnCompliance!==false)
            throw Error(complianceRole+' SMU 触及电流保护（Compliance），测量已终止');
          if(j.cancelled)break;
        }
        if(timing&&timeOrigin!==null&&!j.cancelled)await waitFor(timeOrigin+timing.durationS*timing.cycles*1000-Date.now());
        if(j.cancelled)j.state='stopping';
        // KXCI exposes its last error non-destructively. A failed query is
        // handled as a communication failure, not as an acceptable null read.
        if(!j.cancelled){
          await verifyError();
          const last=kxciLastError(await command(':ERROR:LAST:GET',true));
          if(last)throw Error('4200A KXCI 仪器错误：'+last.slice(0,140));
        }
      }catch(error){j.state='failed';j.error=String(error.message||error);}
      finally{
        const outputsOff=outputAttempted?await shutdown(j):true;
        // Switch RPMs back to PMU after the SMU outputs are off, even after a failure.
        let rpmRestored=true;
        if(switchedRpm.length){
          try{
            await command('SS');await settleRpm();
            await command('ZE');await settleRpm();
            for(const route of [...switchedRpm].reverse()){await command('RP '+route.pmu+', 0');await settleRpm();}
            await command('DE');await settleRpm();
          }catch(error){
            rpmRestored=false;
            j.error=(j.error?j.error+'；':'')+'RPM 未能切回 PMU，请在仪器现场检查：'+String(error.message||error);
          }
        }
        const safe=outputsOff&&rpmRestored;
        if(!outputAttempted)j.shutdown=rpmRestored?'not-started':'unconfirmed';
        else if(!rpmRestored)j.shutdown='unconfirmed';
        if(j.state!=='failed')j.state=safe?(j.cancelled?'stopped':'completed'):'failed';
      }
    }
    // One routine stage in user mode: rows go to the routine (onBatch), stop and wake-ups to the routine job.
    async function executeUserStage(outer,compiled,onBatch){
      const rows=[];
      rows.push=(...added)=>{Array.prototype.push.apply(rows,added);onBatch(added);return rows.length;};
      const stage={compiled,rows,state:'running',error:'',shutdown:'pending',
        get cancelled(){return outer.cancelled;},set cancelled(value){},
        get wake(){return outer.wake;},set wake(value){outer.wake=value;}};
      // Stage batches are already published once by the enclosing routine.
      await executeUserMode(stage,null);
      return {state:stage.state,shutdown:stage.shutdown,error:stage.error};
    }
    function start(input,hardware,authorization){
      if(job&&!job.finishedAt)
        throw Error('已有测试正在执行或关断尚未完成');
      if(job?.shutdown==='unconfirmed')throw Error('上一次输出关断未获确认');
      if(authorization!=='CONFIRM_WIRING_AND_OUTPUT')
        throw Error('必须确认实际接线、电流保护及现场安全条件');
      if(controller.status().phase!=='connected')
        throw Error('4200A 未连接');
      const compiled=compileSweep(input,hardware);
      if(compiled.blockedReason)throw Error(compiled.blockedReason);
      const policy=hardware.capabilities?.DATABASE?.safetyPolicies?.kxci||{};
      const stages=compiled.stages||[];
      function checkPulsePolicy(pulse,context=''){
        if(policy.allowPulseModeOutput!==true||policy.pmuModeManualVerified!==true)
          throw Error(context+'当前策略未开放 PMU 实机输出');
        if(pulse.arb&&(policy.allowSegmentArbOutput!==true||policy.segmentArbManualVerified!==true))
          throw Error(context+'当前策略未开放 Segment Arb 实机输出');
      }
      for(const stage of stages){
        const context='流程阶段 '+stage.scope.pageName+'：';
        if(stage.compiled.pulse)checkPulsePolicy(stage.compiled.pulse,context);
        else if(stage.compiled.smuPulse){if(!(policy.smuPulseKultManualVerified&&policy.allowSmuPulseOutput))throw Error(context+'当前策略未开放 KULT SMU 输出');}
        else if(stage.compiled.system&&!stage.compiled.system.retentionSmu&&(policy.allowSystemModeOutput!==true||policy.smuSystemModeManualVerified!==true))
          throw Error(context+'当前策略未开放 System Mode 实机输出');
      }
      if(compiled.pulse)checkPulsePolicy(compiled.pulse);
      if(compiled.corun&&!(policy.allowPulseModeOutput&&policy.allowSegmentArbOutput&&policy.smuPulseKultManualVerified&&policy.allowSmuPulseOutput))throw Error('当前策略未开放 PMU/SMU 模块输出');
      if([compiled,...stages.map(stage=>stage.compiled)].some(item=>item.system?.retentionSmu)&&
       !(policy.smuUserModeManualVerified&&policy.allowUserModeOutput))throw Error('当前策略未开放 SMU 用户模式保持读出');
      if(compiled.smuPulse&&!(policy.smuPulseKultManualVerified&&policy.allowSmuPulseOutput))
       throw Error('当前策略未开放 KULT SMU 脉冲输出');
      if(!compiled.capabilityVerified||!compiled.physicalVerified)
        throw Error('实际模块型号及其理论额定值尚未完整核验');
      if(compiled.requiresInterlock)
        throw Error('该方案需要硬件高压互锁，尚未实现互锁状态的可靠读取');
      // No implicit partial plan override and no software-derived measurement.
      const needsWait=Boolean(compiled.corun)||Boolean(compiled.stages)||Boolean(compiled.pulse)||Boolean(compiled.smuPulse)||Boolean(compiled.system)||Boolean(compiled.timeProgram)||compiled.plan.xSweep.delayMs>0||
        compiled.plan.xSweep.segments.some(s=>(s.delayMs||0)>0)||
        Boolean(compiled.plan.pSweep&&(compiled.plan.pSweep.delayMs>0||
          compiled.plan.pSweep.segments.some(s=>(s.delayMs||0)>0)));
      if(needsWait&&!wait)throw Error('当前 DKDS 插件宿主未提供受控测量时序调度器');
      const lease=execution.begin(compiled.plan.kind);
      job={id:'kxci-'+(++sequence),state:'running',cancelled:false,
        compiled,rows:[],error:'',shutdown:'pending',wake:null,task:null,
        startedAt:new Date().toISOString(),finishedAt:null};
      job.task=execute(job,lease);
      return publicState(0);
    }
    function stop(){
      if(!job)return publicState(0);
      if(job.state==='running'||job.state==='stopping'){
        job.stopRequestedAt??=new Date().toISOString();
        job.cancelled=true;job.state='stopping';job.wake?.();
      }
      return publicState(job.rows.length);
    }
    function acknowledgeShutdown(){
      if(job&&!job.finishedAt)throw Error('测量仍在运行或关断尚未完成');
      if(job?.shutdown==='unconfirmed'){job.shutdown='checked-on-instrument';controller.acknowledgeCorunShutdown?.();}
    }
    function waitForCompletion(){
      return job?.task||Promise.resolve(publicState(0));
    }
    async function dispose(){
      stop();
      // Wait for the owned execution task to finish before disconnecting.
      if(job?.task)await job.task;
    }
    return Object.freeze({start,stop,acknowledgeShutdown,status:publicState,plotReadState,readPlotRows,waitForCompletion,dispose});
  }
  const api=Object.freeze({kxciLastError,autoLoadFromRows,compileSweep,compileNativeSequence,executeNativeSequence,points,parseTi,parseTv,voltageTrigger,parseStatusByte,createRunner,compileSystemPlan,parseSystemValues,systemRows,executeSystemTask,systemNumber,acquiredColumnPrefix,compilePulse,compilePulsePair,compileSegmentArb,compileSegmentArbPair,compileCorun,corunRows,parsePulseBlock,executePulseTask});
  if(typeof window!=='undefined'&&window.DKDSPluginModules)
    window.DKDSPluginModules.define('com.dkts.keithley-4200','dkts-kxci-measurement',api,{replace:true});
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})();

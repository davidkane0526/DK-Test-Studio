(() => {
  'use strict';
  function capabilityApi(hardware) {
    if (hardware?.capabilities) return hardware.capabilities;
    const own = typeof window !== 'undefined' ? window.DKDSPluginModules?.require?.('com.dkts.keithley-4200','dkts-capabilities') : null;
    if (own) return own;
    if (typeof module !== 'undefined' && typeof require === 'function') return require('./hardware-capabilities.js');
    return null;
  }
  function finite(input, label, min, max) {
    if (input === undefined || input === null || String(input).trim() === '') throw Error(label + ' 不能为空');
    const n = Number(input);
    if (!Number.isFinite(n) || n < min || n > max) throw Error(label + ' 必须在 ' + min + ' 到 ' + max + ' 的规划范围内');
    return n;
  }
  function positive(input, label) {
    if (input === undefined || input === null || String(input).trim() === '') throw Error(label + ' 不能为空');
    const n = Number(input);
    if (!Number.isFinite(n) || n <= 0) throw Error(label + ' 必须是大于 0 的有限数值');
    return n;
  }
  function count(input, label, min, max) {
    const n = finite(input, label, min, max);
    if (!Number.isSafeInteger(n)) throw Error(label + ' 必须是整数');
    return n;
  }
  function findChannel(inventory, channel, allowedFamilies = ['SMU','VS','VM']) {
    if (!Array.isArray(inventory?.slots)) return null;
    const candidates=inventory.slots.filter(item=>item&&item.channel===Number(channel)&&allowedFamilies.includes(item.family));
    if(!candidates.length)return null;
    return candidates.find(item=>item.family===allowedFamilies[0])||candidates[0];
  }
  function detectedSmUClass(channel, inventory) {
    const slot = findChannel(inventory, channel, ['SMU']);
    return slot?.family === 'SMU' ? slot.powerClass : 'UNKNOWN';
  }
  function normalizePlan(input = {}, hardware = {}) {
    const kind = String(input.kind || 'iv');
    if (!['iv', 'it'].includes(kind)) throw Error('该测试方式尚未进入安全执行计划');
    const loops = count(input.loops ?? 1, '循环次数', 1, 10000);
    const points = count(input.points ?? 101, '每循环点数', 2, 4096);
    const sourceSmU = count(input.sourceSmU ?? 1, '源 SMU', 1, 9);
    const measureSmU = count(input.measureSmU ?? 1, '测量 SMU', 1, 9);
    const gateSmU = count(input.gateSmU ?? 0, '栅极 SMU（0 为不使用）', 0, 9);
    if (gateSmU && (gateSmU === sourceSmU || gateSmU === measureSmU)) throw Error('栅极 SMU 不得与源/测量 SMU 使用相同编号');
    const startV = finite(input.startV ?? -1, '扫描起始电压', -210, 210);
    const stopV = finite(input.stopV ?? 1, '扫描结束电压', -210, 210);
    const fixedV = finite(input.fixedV ?? 0.1, '固定偏置', -210, 210);
    const gateBiasV = finite(input.gateBiasV ?? 0, '栅极电压', -210, 210);
    if (!gateSmU && gateBiasV !== 0) throw Error('设置栅极偏置时必须选择独立的栅极 SMU');
    const sourceMaxAbsVoltage = kind === 'iv' ? Math.max(Math.abs(startV), Math.abs(stopV)) : Math.abs(fixedV);
    const gateMaxAbsVoltage = gateSmU ? Math.abs(gateBiasV) : 0;
    const sourceSlot = findChannel(hardware.inventory, sourceSmU, ['SMU','VS']);
    const measureSlot = findChannel(hardware.inventory, measureSmU, ['SMU']);
    const gateSlot = gateSmU ? findChannel(hardware.inventory, gateSmU, ['SMU','VS']) : null;
    const caps = capabilityApi(hardware);
    const hasInventory = Array.isArray(hardware.inventory?.slots);
    if (hasInventory && !sourceSlot) throw Error('源通道 ' + sourceSmU + ' 不在仪器 *OPT? 模块清单中');
    if (hasInventory && !measureSlot) throw Error('测量通道 ' + measureSmU + ' 不在仪器 *OPT? 模块清单中');
    if (hasInventory && gateSmU && !gateSlot) throw Error('栅极通道 ' + gateSmU + ' 不在仪器 *OPT? 模块清单中');
    if (sourceSlot && !['SMU', 'VS'].includes(sourceSlot.family)) throw Error('所选源通道不是 SMU 或 KXCI VS 电压源');
    if (measureSlot && measureSlot.family !== 'SMU') throw Error('I–V/I–t 电流测量通道必须是 SMU，VM 只能测量电压');
    if (gateSlot && !['SMU', 'VS'].includes(gateSlot.family)) throw Error('栅极通道必须是 SMU 或 KXCI VS 电压源');
    if (sourceSmU === measureSmU && sourceSlot?.family === 'VS') throw Error('VS 是电压源专用通道，不能同时承担电流测量');
    const complianceA = positive(input.complianceA ?? 1e-4, '电流限值');
    const sourceComplianceA=positive(input.sourceComplianceA??complianceA,'漏极电流保护值');
    const gateComplianceA=positive(input.gateComplianceA??complianceA,'栅极电流保护值');
    const independentCompliance=input.sourceComplianceA!=null||input.gateComplianceA!=null;
    const sourceLimits = caps?.getSourceLimits ? caps.getSourceLimits(sourceSlot, sourceMaxAbsVoltage, sourceComplianceA) : { known: false, maxAbsVoltageV: 210 };
    const gateLimits = gateSmU && caps?.getSourceLimits ? caps.getSourceLimits(gateSlot, gateMaxAbsVoltage) : null;
    const sourceVoltageMax = sourceLimits.maxAbsVoltageV ?? 210;
    if (sourceMaxAbsVoltage > sourceVoltageMax + 1e-12) throw Error('源电压超过所选通道的理论上限 ±' + sourceVoltageMax + ' V');
    if (gateLimits && gateMaxAbsVoltage > (gateLimits.maxAbsVoltageV ?? 210) + 1e-12) throw Error('栅极电压超过所选通道的理论上限 ±' + (gateLimits.maxAbsVoltageV ?? 210) + ' V');
    const sourceCompliance = sourceLimits?.known === true && sourceLimits.maxComplianceA != null ? sourceLimits : null;
    const gateSourceLimits = gateSmU && caps?.getSourceLimits ? caps.getSourceLimits(gateSlot, gateMaxAbsVoltage, gateComplianceA) : null;
    const gateCompliance = gateSourceLimits?.known === true && gateSourceLimits.maxComplianceA != null ? gateSourceLimits : null;
    const knownComplianceLimits = [sourceCompliance, gateCompliance].filter(Boolean);
    const knownMaxComplianceA = knownComplianceLimits.length ? Math.min(...knownComplianceLimits.map(item => item.maxComplianceA)) : null;
    const knownMinComplianceA = knownComplianceLimits.length ? Math.max(...knownComplianceLimits.map(item => item.minComplianceA)) : null;
    const allComplianceChannelsKnown = Boolean(sourceCompliance) && (!gateSmU || Boolean(gateCompliance));
    if (!independentCompliance&&knownMaxComplianceA !== null && complianceA > knownMaxComplianceA + 1e-15)
      throw Error('电流限值超过已识别 SMU 通道的理论能力上限 ' + knownMaxComplianceA + ' A');
    if (!independentCompliance&&knownMinComplianceA !== null && complianceA < knownMinComplianceA - 1e-15)
      throw Error('电流限值低于已识别 SMU 通道的 KXCI 最小值 ' + knownMinComplianceA + ' A');
    function fixedRange(role,requested,capability,protection){
      if(requested===undefined||requested===null||String(requested).toLowerCase()==='auto')
        return 'auto';
      const value=positive(requested,role+' 固定电流量程');
      if(!capability?.known)return formatCurrentRange(value);
      const available=capability.availableCurrentRangesA||[];
      if(!available.some(range=>Math.abs(range-value)<=Math.max(value,range)*1e-10))
        throw Error(role+' 电流档位不是已识别 SMU 支持的固定量程');
      const module=caps?.DATABASE?.modules?.[capability.moduleType];
      const factor=module?.electrical?.rangeOverrangeFactor??1.05;
      const fraction=module?.electrical?.complianceMinFractionOfRange??0.1;
      if(protection<value*fraction-1e-15||protection>value*factor+1e-15)
        throw Error(role+' 电流保护值与固定电流档位不匹配');
      return formatCurrentRange(value);
    }
    const sourceFixedCurrentRangeA=fixedRange('漏极',input.sourceCurrentRangeA,sourceLimits,sourceComplianceA);
    const gateFixedCurrentRangeA=gateSmU?
      fixedRange('栅极',input.gateCurrentRangeA,gateSourceLimits,gateComplianceA):'auto';
    const direction = String(input.direction || 'roundtrip');
    if (!['forward', 'reverse', 'roundtrip'].includes(direction)) throw Error('不支持的扫描方向');
    const delayMs = finite(input.delayMs ?? 20, '扫描点间延迟', 0, 6553);
    const intervalMs = finite(input.intervalMs ?? 100, 'I–t 采样间隔', 10, 10000);
    const pointsPerCycle = kind === 'iv' && direction === 'roundtrip' ? points * 2 - 1 : points;
    if (pointsPerCycle > 4096) throw Error('单次 KXCI 列表扫描最多 4096 个点；往返扫描请相应减少每个方向的点数');
    const totalPoints = loops * pointsPerCycle;
    if (totalPoints > 250000) throw Error('预计采样点超过 250000，请减少循环或点数');
    const maxAbsVoltage = Math.max(sourceMaxAbsVoltage, gateMaxAbsVoltage);
    const activeSmuChannels = [sourceSlot, measureSlot, gateSlot].filter(Boolean).map(slot=>({channel:slot.channel,family:slot.family}));
    const powerBudget = caps?.calculateChassisPower ? caps.calculateChassisPower({ inventory: hardware.inventory, activeSmuChannels }) : { known: false, reason: '能力数据库不可用' };
    if (powerBudget.known && !powerBudget.withinLimit) throw Error('4200A 机箱功耗预算超限：' + powerBudget.totalW + ' W > ' + powerBudget.limitW + ' W');
    const capabilityStatus = !hasInventory ? 'not-inspected' : allComplianceChannelsKnown ? 'identified' : knownComplianceLimits.length ? 'partial' : 'unresolved';
    const requiresInterlock = sourceMaxAbsVoltage > 21 || gateMaxAbsVoltage > 21 || Boolean(sourceLimits.requiresInterlock || gateLimits?.requiresInterlock);
    return Object.freeze({
      schema: 'dk-test-studio.smu-plan.v2', kind, loops, points, direction, sourceSmU, measureSmU, gateSmU,
      sourceModel: sourceSlot?.type || 'UNKNOWN', gateModel: gateSlot?.type || null, sourcePowerClass: sourceSlot?.powerClass || null,
      sourceMaxAbsVoltageV: sourceMaxAbsVoltage, gateMaxAbsVoltageV: gateMaxAbsVoltage, maxAbsVoltageV: maxAbsVoltage,
      sourceVoltageRangeV: sourceCompliance?.voltageRangeNominalV ?? null, gateVoltageRangeV: gateCompliance?.voltageRangeNominalV ?? null,
      sourceMaxComplianceA: sourceCompliance?.maxComplianceA ?? null, gateMaxComplianceA: gateCompliance?.maxComplianceA ?? null,
      maxComplianceA: allComplianceChannelsKnown ? knownMaxComplianceA : null, knownMaxComplianceA,
      minComplianceA: allComplianceChannelsKnown ? knownMinComplianceA : null,
      sourceCurrentRangeA: sourceCompliance?.selectedCurrentRangeA ?? null, gateCurrentRangeA: gateCompliance?.selectedCurrentRangeA ?? null,
      complianceA, sourceComplianceA,gateComplianceA,
      sourceFixedCurrentRangeA,gateFixedCurrentRangeA,
      delayMs, intervalMs, startV, stopV, fixedV, gateBiasV, pointsPerCycle, totalPoints,
      hardwareCapabilityStatus: capabilityStatus, hardwareLimitsVerified: Boolean(hardware.inventory?.hardwareLimitsVerified),
      powerBudget, requiresInterlock, interlockStatus: requiresInterlock ? 'not-read-by-current-read-only-bridge' : 'not-required-for-selected-voltage-range',
      executable: false, hardwareVerified: false, provenance: 'user-test-plan',
      capabilityDatabaseVersion: caps?.DATABASE?.databaseVersion || null,
      safetyNote: '未识别模块不套用猜测的电流上限；已识别通道按模块和电压档校验。未知或未完整识别的方案仍不可执行。'
    });
  }
  function previewPlan(plan, limit = 300, hardware = {}) {
    if(plan?.sweepProgram)return previewSweepProgram(plan,limit,hardware);
    const p = normalizePlan(plan, hardware), max = Math.min(p.totalPoints, Math.max(2, Math.trunc(limit))), rows = [];
    for (let index = 0; index < max; index++) {
      const cycle = Math.floor(index / p.pointsPerCycle) + 1, pos = index % p.pointsPerCycle;
      let voltageV = p.fixedV;
      if (p.kind === 'iv') {
        const fraction = pos < p.points ? pos / (p.points - 1) : (p.pointsPerCycle - pos - 1) / (p.points - 1);
        const progress = p.direction === 'reverse' ? 1 - fraction : fraction;
        voltageV = p.startV + (p.stopV - p.startV) * progress;
      }
      rows.push({ cycle, point: pos + 1, setVoltageV: voltageV, plannedElapsedS: p.kind === 'it' ? index * p.intervalMs / 1000 : null });
    }
    return { plan: p, firstPoints: rows, truncated: p.totalPoints > max };
  }

  // Multi-segment, nested-parameter DC scan planner. This is a read-only
  // validation/preview contract, NOT an instrument execution implementation.
  const DC_ROLES=Object.freeze(['source','drain','gate','body']);
  const SCIENTIFIC_RANGES=Object.freeze([1e-12,1e-11,1e-10,1e-9,1e-8,1e-7,
    1e-6,1e-5,1e-4,1e-3,1e-2,1e-1,1]);
  // R-20261209-029: a fixed current range and its compliance follow the smaller of the two instead of
  // failing. A compliance above the range is lowered to the range; a compliance below the range's 10 %
  // floor moves the range down to the smallest range that still covers the compliance.
  function fitCurrentRange(range,limit,fraction=0.1){
    let rangeA=Number(range),complianceA=Number(limit);
    if(complianceA>rangeA)complianceA=rangeA;
    if(complianceA<rangeA*fraction-1e-15){
      const lower=SCIENTIFIC_RANGES.find(value=>value>=complianceA-1e-15);
      if(lower!==undefined&&lower<rangeA)rangeA=lower;
    }
    return {rangeA,complianceA};
  }
  function formatCurrentRange(value){
    const n=Number(value);
    if(!Number.isFinite(n)||n<=0)throw Error('电流量程必须为正数');
    return n.toExponential(0).replace('e+','e');
  }
  function scanChannel(value,label){
    const raw=String(value??'None').toUpperCase().trim();
    if(raw==='NONE')return {name:'None',family:'none',number:null};
    if(raw==='GNDU')return {name:'GNDU',family:'GNDU',number:null};
    const match=/^(SMU|VS|VM|PMU|VPU)([1-9])(?:-([12]))?$/.exec(raw);
    if(!match)throw Error(label+' 不是有效的 4200A 通道标识');
    if(match[3]&& !['PMU','VPU'].includes(match[1]))
      throw Error(label+' 的子通道编号只适用于 PMU/PGU');
    return {name:raw,family:match[1],number:Number(match[2]),subchannel:match[3]?Number(match[3]):null};
  }
  function sweepSegment(input,index,axisName,mode='voltage'){
    if(!input||typeof input!=='object')throw Error(axisName+' 第 '+index+' 段参数无效');
    const label=axisName+' 第 '+index+' 段';
    const current=mode==='current',max=current?1.05:210;
    const startV=finite(current?input.startA:input.startV,label+' 起点',-max,max);
    const stopV=finite(current?input.stopA:input.stopV,label+' 终点',-max,max);
    const stepV=finite(current?input.stepA:input.stepV,label+' 步长',-2*max,2*max);
    const quantities=current?{startA:startV,stopA:stopV,stepA:stepV}:{startV,stopV,stepV};
    const rangeA=String(input.rangeA??'auto').toLowerCase();
    if(rangeA!=='auto'&&!SCIENTIFIC_RANGES.some(v=>
      Math.abs(v-Number(rangeA))<=v*1e-12))
      throw Error(label+' 电流档位必须为 4200A 支持的离散硬件档位');
    const delta=stopV-startV;
    if(delta===0){
      if(stepV!==0)throw Error(label+' 起止相同必须使用 0 步长');
      return Object.freeze({...quantities,points:1,
        rangeA,
        delayMs:input.delayMs==null||input.delayMs===''?null:
          finite(input.delayMs,label+' 点间延迟',0,6553)});
    }
    if(stepV===0||Math.sign(delta)!==Math.sign(stepV))
      throw Error(label+' 步长符号必须与扫描方向一致');
    const interval=delta/stepV,nearest=Math.round(interval);
    if(!Number.isSafeInteger(nearest)||nearest<1||
       Math.abs(interval-nearest)>1e-8*Math.max(1,Math.abs(interval)))
      throw Error(label+' 步长不能准确到达终点，请修改起点、终点或步长');
    // Per-command KXCI list capacity, not a guessed hardware voltage limit.
    if(nearest+1>4096)throw Error(label+' 超过 KXCI 单段 4096 点，请拆分扫描段');
    return Object.freeze({...quantities,points:nearest+1,
      rangeA,
      delayMs:input.delayMs==null||input.delayMs===''?null:
        finite(input.delayMs,label+' 点间延迟',0,6553)});
  }
  function sweepAxis(input,name,defaultRole,sourceModes={}){
    if(!input||typeof input!=='object')throw Error(name+' 设置缺失');
    const terminal=String(input.terminal||defaultRole).toLowerCase();
    if(!DC_ROLES.includes(terminal))throw Error(name+' 必须指定源极、漏极或栅极');
    const delayMs=finite(input.delayMs??20,name+' 点间延迟',0,6553);
    const repeats=count(input.repeats??1,name+' 重复次数',1,10000);
    if(!Array.isArray(input.segments)||input.segments.length<1||input.segments.length>4096)
      throw Error(name+' 需要 1–4096 个扫描段');
    const sourceMode=sourceModes[terminal]||'voltage';
    const segments=input.segments.map((row,i)=>sweepSegment(row,i+1,name,sourceMode));
    const points=segments.reduce((sum,row)=>sum+row.points,0);
    if(!Number.isSafeInteger(points))throw Error(name+' 点数超出安全整数范围');
    return Object.freeze({terminal,sourceMode,delayMs,repeats,segments,points});
  }
  function pointOnAxis(axis,index){
    let offset=index;
    for(const segment of axis.segments){
      if(offset<segment.points)return Object.freeze({
        voltageV:offset===segment.points-1?segment.stopV:
          segment.startV+offset*segment.stepV,
        rangeA:segment.rangeA,delayMs:segment.delayMs??axis.delayMs,
        segmentIndex:axis.segments.indexOf(segment)+1});
      offset-=segment.points;
    }
    throw Error('扫描点索引越界');
  }
  function normalizeSweepProgram(input={},hardware={}){
    const program=input.sweepProgram||input;
    const kind=String(input.kind||program.kind||'iv');
    if(!['iv','transfer','output'].includes(kind))
      throw Error('当前扫描规划仅支持 I–V、转移特性和输出特性');
    const requested=program.terminals||{};
    const terminalChannels=Object.create(null),taken=new Set();
    for(const role of DC_ROLES){
      const channel=scanChannel(requested[role],role);
      if(channel.name!=='None'){
        if(taken.has(channel.name))throw Error('端口冲突：同一仪器通道不能同时分配给多个电极');
        taken.add(channel.name);
      }
      terminalChannels[role]=channel.name;
    }
    const sourceModes=Object.fromEntries(DC_ROLES.map(r=>[r,program.sourceModes?.[r]||'voltage']));
    if(Object.values(sourceModes).some(m=>!['voltage','current'].includes(m)))throw Error('源模式无效');
    if(Object.values(sourceModes).includes('current')&&input.executionMode!=='system')throw Error('电流源目前仅支持 Optimized 原生扫描');
    const x=sweepAxis(program.xSweep,'Xsweep',kind==='transfer'?'gate':'drain',sourceModes);
    const pEnabled=program.pSweep?.enabled===true;
    const p=pEnabled?sweepAxis(program.pSweep,'Psweep',
      x.terminal==='gate'?'drain':'gate',sourceModes):null;
    if(p&&p.terminal===x.terminal)
      throw Error('Psweep 和 Xsweep 不能扫描同一个电极');
    if(['None','GNDU'].includes(terminalChannels[x.terminal])||
       (p&&['None','GNDU'].includes(terminalChannels[p.terminal])))
      throw Error('扫描电极必须分配能输出电压的仪器通道');
    // For DC drain-current characterization, a VS-only/VM channel cannot
    // provide the current measurement. The drain must be a true SMU.
    const listPulse=input.smuListPulse?.engine==='native-list'&&input.executionMode==='system'&&input.pageKind==='time'&&
      input.timeList?.timestampRole===x.terminal&&/^SMU[1-8]$/.test(terminalChannels[x.terminal])&&!p;
    if(!listPulse&&!/^SMU[1-9]$/.test(terminalChannels.drain))
      throw Error('I–V、转移特性和输出特性必须为漏极分配可测量电流的 SMU 通道');
    const loops=count(program.loops??1,'整体循环次数',1,10000);
    const totalPoints=x.points*x.repeats*(p?p.points*p.repeats:1)*loops;
    if(!Number.isSafeInteger(totalPoints))throw Error('总规划点数超过安全整数范围');
    const fixedVoltages=Object.create(null);
    for(const role of DC_ROLES)
      fixedVoltages[role]=finite(program.fixedVoltages?.[role]??0,
        role+' 固定电压',-210,210);
    for(const role of DC_ROLES){
      if(['None','GNDU'].includes(terminalChannels[role])&&fixedVoltages[role]!==0)
        throw Error(role+' 未分配源通道或为 GNDU，不能施加非零偏置');
    }
    const fixedCurrents=Object.fromEntries(DC_ROLES.map(r=>[r,finite(program.fixedCurrents?.[r]??0,r+' 固定电流',-1.05,1.05)]));
    for(const r of DC_ROLES){if(sourceModes[r]==='current'&&!/^SMU[1-9]$/.test(terminalChannels[r]))throw Error('电流源需要 SMU');if(sourceModes[r]==='current'&&fixedVoltages[r]!==0||sourceModes[r]==='voltage'&&fixedCurrents[r]!==0)throw Error('固定偏置单位不匹配');}
    const generators=Object.create(null);
    for(const [role,g] of Object.entries(program.generators||{})){
      if(!['system','user'].includes(input.executionMode)||!DC_ROLES.includes(role)||!/^SMU[1-9]$/.test(terminalChannels[role])||role===x.terminal||role===p?.terminal||sourceModes[role]!=='voltage'||sourceModes[x.terminal]!=='voltage')throw Error('Generator 需要独立电压 SMU 和原生电压 Xsweep');
      if(fixedVoltages[role]!==0||fixedCurrents[role]!==0)throw Error('Generator 与固定输出冲突');
      // R-20261211-019: a function Generator (point by point only) carries its level for every X/P point.
      if(Array.isArray(g?.table)){
        if(input.executionMode!=='user'||!g.table.length||g.table.length>16384)throw Error('函数 Generator 只用于逐点模式');
        const table=g.table.map(row=>Object.freeze([finite(row?.[0],'Generator X',-210,210),row?.[1]===null?null:finite(row?.[1],'Generator P',-210,210),finite(row?.[2],'Generator 电平',-210,210)]));
        const levels=table.map(row=>row[2]),lo=Math.min(...levels),hi=Math.max(...levels);
        generators[role]=Object.freeze({table:Object.freeze(table),segments:Object.freeze([Object.freeze({startV:lo,stopV:hi,rangeA:'auto'})])});
        continue;
      }
      const ratio=finite(g?.ratio,'Generator ratio',-10,10),offset=finite(g?.offset,'Generator offset',-210,210);
      const segments=x.segments.map(s=>{const a=s.startV*ratio+offset,b=s.stopV*ratio+offset;return {startV:finite(a,'Generator 起点',-210,210),stopV:finite(b,'Generator 终点',-210,210),rangeA:'auto'};});
      generators[role]=Object.freeze({ratio,offset,segments:Object.freeze(segments.map(Object.freeze))});
    }
    const listFollowers=Object.create(null);
    for(const [role,values] of Object.entries(program.listFollowers||{})){
      if((!input.timeList&&!input.dcList)||input.executionMode!=='system'||!DC_ROLES.includes(role)||!/^SMU[1-9]$/.test(terminalChannels[role])||role===x.terminal||p||generators[role]||!Array.isArray(values)||values.length!==x.points||x.points>4096||fixedVoltages[role]!==0||fixedCurrents[role]!==0)throw Error('从属列表与主列表或端口冲突');
      const current=sourceModes[role]==='current',max=current?1.05:210;
      const numbers=values.map(v=>finite(v,role+' 从属列表电平',-max,max));
      listFollowers[role]=Object.freeze({values:Object.freeze(numbers),segments:Object.freeze(numbers.map(v=>Object.freeze(current?{startA:v,stopA:v,rangeA:'auto'}:{startV:v,stopV:v,rangeA:'auto'})))});
    }
    if(listPulse){
      const selected=DC_ROLES.filter(role=>!['None','GNDU'].includes(terminalChannels[role]));
      if(selected.length<2||selected.length>3||selected.length!==Object.keys(listFollowers).length+1||
         selected.some(role=>!/^SMU[1-8]$/.test(terminalChannels[role])||role!==x.terminal&&!listFollowers[role])||
         new Set(selected.map(role=>terminalChannels[role])).size!==selected.length)
        throw Error('主从列表需要 2–3 个独立的 SMU1–8，且所有从通道须有同长列表');
    }
    const caps=capabilityApi(hardware);
    const inventory=hardware.inventory;
    const configured=Array.isArray(inventory?.slots);
    const portSettings=Object.create(null),slotForRole=Object.create(null),limitsByRole=Object.create(null);
    for(const role of DC_ROLES){
      const name=terminalChannels[role];
      const channel=scanChannel(name,role);
      if(!['none','GNDU','SMU','VS'].includes(channel.family))
        throw Error(role+' 的 DC 扫描必须使用 SMU 或 VS；PMU/PGU 应在脉冲测试中配置');
      const entry=program.portSettings?.[role]||{};
      const rangeMode=String(entry.rangeMode||'auto');
      const complianceMode=String(entry.complianceMode||'follow-range');
      if(!['auto','fixed','limited-auto'].includes(rangeMode))
        throw Error(role+' 的电流测量模式无效');
      if(!['follow-range','custom'].includes(complianceMode))
        throw Error(role+' 的电流保护模式无效');
      const rangeA=String(entry.rangeA??'1e-6').toLowerCase();
      const current=sourceModes[role]==='current';
      const complianceV=current?positive(entry.complianceV,role+' 电压保护值'):null;
      if(current&&(complianceV>210||rangeMode!=='auto'))throw Error('电流源仅支持自动测量量程及不超过 210 V 的电压保护');
      const complianceA=current?null:positive(entry.complianceA??1e-4,role+' 电流保护值');
      if(complianceA>1.05+1e-15)
        throw Error(role+' 电流保护值超过 4200A 高功率 SMU 的理论上限 1.05 A');
      if(rangeMode!=='auto'&&!SCIENTIFIC_RANGES.some(v=>String(v)===String(Number(rangeA))))
        throw Error(role+' 固定量程/自动量程下限必须为原厂支持的离散档位');
      portSettings[role]=Object.freeze({rangeMode,complianceMode,rangeA,complianceA,complianceV});
      if(channel.family==='none'||channel.family==='GNDU')continue;
      const slot=inventory?.slots?.find(item=>item&&item.channel===channel.number&&
        (item.family===channel.family||
          (channel.family==='SMU'&&item.family==='SMU'))) ||null;
      if(configured&&!slot)throw Error(role+' 端口 '+name+' 未在实际模块清单中发现');
      slotForRole[role]=slot;
      if(!configured||!slot)continue;
      const ownAxis=x.terminal===role?x:p?.terminal===role?p:null;
      if(current){
       const segments=listFollowers[role]?.segments||(ownAxis?ownAxis.segments:[{startA:fixedCurrents[role],stopA:fixedCurrents[role],rangeA:'auto'}]);
       if(segments.some(s=>s.rangeA!=='auto'))throw Error('电流源暂不支持固定电压测量档');
       const lim=caps?.getSourceLimits?.(slot,complianceV);
       if(lim?.known!==true){limitsByRole[role]={known:false};continue;}
       const electrical=caps.DATABASE.modules[lim.moduleType].electrical;
       const maxA=Math.min(electrical.overrangeMaxCurrentA,lim.maxComplianceA);
       const segmentLimits=segments.map((s,i)=>{const peak=Math.max(Math.abs(s.startA),Math.abs(s.stopA));if(peak>maxA+1e-15)throw Error(role+' 第 '+(i+1)+' 段电流超过实装模块及电压保护对应的额定值');return {known:true,segment:i+1,sourceMode:'current',maxSourceCurrentA:maxA,requestedVoltageLimitV:complianceV,requiresInterlock:lim.requiresInterlock};});
       limitsByRole[role]=Object.freeze({known:true,moduleType:lim.moduleType,segmentLimits});continue;
      }
      // Validate independently for each voltage segment. A 2 V / 100 mA
      // segment must not inherit the 200 V / 10.5 mA envelope of a later
      // segment on the same SMU.
      const segmentRanges=listFollowers[role]?.segments||generators[role]?.segments||(ownAxis?ownAxis.segments:[
        {startV:fixedVoltages[role],stopV:fixedVoltages[role],rangeA:'auto'}]);
      const checkedSegments=[];
      for(const [i,segment] of segmentRanges.entries()){
        const segmentMaxVoltageV=Math.max(Math.abs(segment.startV),
          Math.abs(segment.stopV));
        const lim=caps?.getSourceLimits?.(slot,segmentMaxVoltageV);
        if(lim?.known!==true){
          checkedSegments.push(Object.freeze({segment:i+1,known:false}));
          continue;
        }
        if(segmentMaxVoltageV>lim.maxAbsVoltageV+1e-12)
          throw Error(role+' 第 '+(i+1)+' 段电压超出实装模块能力');
        const supported=lim.availableCurrentRangesA||[];
        function ensureRange(value,label){
          if(!supported.some(v=>Math.abs(v-value)<=Math.max(v,value)*1e-10))
            throw Error(label+' 不受已识别模块在当前电压段支持');
        }
        if(rangeMode!=='auto')
          ensureRange(Number(rangeA),role+' 电流量程/自动下限');
        const specific=segment.rangeA!=='auto'?Number(segment.rangeA):null;
        if(specific!==null)
          ensureRange(specific,role+' 第 '+(i+1)+' 段电流档位');
        let selectedRange=specific??(rangeMode==='fixed'?Number(rangeA):null);
        let limit=complianceMode==='custom'?complianceA:
          (selectedRange??complianceA);
        if(selectedRange!==null){
          const fraction=caps.DATABASE.modules[lim.moduleType]?.electrical?.complianceMinFractionOfRange??0.1;
          ({rangeA:selectedRange,complianceA:limit}=fitCurrentRange(selectedRange,limit,fraction));
          ensureRange(selectedRange,role+' 第 '+(i+1)+' 段电流档位');
        }
        const checked=caps.getSourceLimits(slot,segmentMaxVoltageV,limit);
        if(selectedRange!==null){
          const electrical=caps.DATABASE.modules[checked.moduleType].electrical;
          const fraction=electrical.complianceMinFractionOfRange;
          const factor=electrical.rangeOverrangeFactor;
          if(limit<selectedRange*fraction-1e-15||
             limit>selectedRange*factor+1e-15)
            throw Error(role+' 第 '+(i+1)+' 段电流保护值 '+formatCurrentRange(limit)+
              ' A 与固定档位 '+formatCurrentRange(selectedRange)+' A 不匹配');
        }
        checkedSegments.push(Object.freeze({
          segment:i+1,known:true,maxAbsVoltageV:segmentMaxVoltageV,
          maxComplianceA:checked.maxComplianceA,
          minComplianceA:checked.minComplianceA,
          currentRangesA:[...supported],selectedRangeA:selectedRange,
          requestedComplianceA:limit
        }));
      }
      if(checkedSegments.every(segment=>segment.known)){
        limitsByRole[role]=Object.freeze({
          known:true,moduleType:slot.type,
          // Summary is the intersection; each segment retains its own
          // higher capability in segmentLimits for hardware command planning.
          maxComplianceA:Math.min(...checkedSegments.map(z=>z.maxComplianceA)),
          minComplianceA:Math.max(...checkedSegments.map(z=>z.minComplianceA)),
          currentRangesA:[...new Set(checkedSegments.flatMap(z=>z.currentRangesA))],
          segmentLimits:checkedSegments
        });
      }else limitsByRole[role]=Object.freeze({
        known:false,segmentLimits:checkedSegments
      });
    }
    const roles=DC_ROLES.filter(role=>!['None','GNDU'].includes(terminalChannels[role]));
    const powerBudget=caps?.calculateChassisPower?.({
      inventory,activeSmuChannels:roles.map(role=>slotForRole[role]).filter(Boolean)
        .map(slot=>({channel:slot.channel,family:slot.family}))
    }) || {known:false,reason:'未识别物理模块'};
    if(powerBudget.known&&!powerBudget.withinLimit)
      throw Error('4200A 机箱功耗超过原厂 500 W 额定值');
    const allVerified=configured&&roles.length>0&&roles.every(role=>limitsByRole[role]?.known===true);
    return Object.freeze({
      schema:'dkts.sweep-program.v1',kind,terminals:terminalChannels,
      fixedVoltages,fixedCurrents,sourceModes,portSettings,generators,listFollowers,xSweep:x,pSweep:p,loops,totalPoints,
      hardwareCapabilityStatus:!configured?'not-inspected':allVerified?'identified':'unresolved',
      limitsByRole,powerBudget,hardwareVerified:false,executable:false,
      provenance:'user-configured-plan',
      note:'Xsweep 是内层扫描。每个 Psweep 点执行 Xsweep 指定的重复次数；未经硬件执行器校验，禁止输出。'
    });
  }
  function previewSweepProgram(input,limit=300,hardware={}){
    const plan=normalizeSweepProgram(input,hardware);
    const x=plan.xSweep,p=plan.pSweep;
    if(Object.values(plan.sourceModes||{}).includes('current'))throw Error('电流源使用原生任务预览，不生成电压逐点计划');
    const firstPoints=[];
    const max=Math.min(plan.totalPoints,Math.max(1,Math.trunc(limit)));
    const inner=x.points*x.repeats;
    const pPoints=p?p.points:1;
    for(let i=0;i<max;i++){
      const fullCycle=Math.floor(i/(inner*pPoints*(p?p.repeats:1)))+1;
      const pOffset=Math.floor(i/inner)%(pPoints*(p?p.repeats:1));
      const pPoint=p?pOffset%pPoints:0;
      const xOffset=i%x.points;
      const xp=pointOnAxis(x,xOffset);
      const pp=p?pointOnAxis(p,pPoint):null;
      const voltageByRole={...plan.fixedVoltages,
        [x.terminal]:xp.voltageV};
      if(p)voltageByRole[p.terminal]=pp.voltageV;
      firstPoints.push(Object.freeze({cycle:fullCycle,pPoint:pPoint+1,
        xRepeat:Math.floor(i/x.points)%x.repeats+1,
        xSegment:xp.segmentIndex,pSegment:pp?.segmentIndex||null,
        point:xOffset+1,setVoltageV:xp.voltageV,
        xVoltageV:xp.voltageV,pVoltageV:pp?.voltageV??null,
        sourceVoltageV:voltageByRole.source,drainVoltageV:voltageByRole.drain,
        gateVoltageV:voltageByRole.gate,
        currentRangeA:xp.rangeA,plannedPointDelayMs:xp.delayMs,
        pPointDelayMs:pp?.delayMs??null}));
    }
    return {plan,firstPoints,truncated:plan.totalPoints>max};
  }

  function createExecutionCoordinator() {
    let current = null;
    function status() { return Object.freeze({ running: current !== null, kind: current?.kind || null }); }
    function begin(kind) {
      const name = String(kind || '').trim();
      if (!name) throw Error('测试类型不能为空');
      if (current) throw Error('测试 ' + current.kind + ' 正在运行，不允许同时执行两项测试');
      const token = Symbol(name); current = { kind: name, token }; let finished = false;
      return Object.freeze({ kind: name, end() { if (finished) return false; finished = true; if (current?.token !== token) return false; current = null; return true; } });
    }
    async function run(kind, task) {
      if (typeof task !== 'function') throw Error('必须提供测试执行函数');
      const lease = begin(kind);
      try { return await task(); } finally { lease.end(); }
    }
    return Object.freeze({ status, begin, run });
  }
  const api = Object.freeze({ normalizePlan, previewPlan, normalizeSweepProgram, previewSweepProgram, formatCurrentRange, fitCurrentRange, detectedSmUClass, createExecutionCoordinator });
  if (typeof window !== 'undefined' && window.DKDSPluginModules) window.DKDSPluginModules.define('com.dkts.keithley-4200', 'dkts-plan',api,{replace:true});
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
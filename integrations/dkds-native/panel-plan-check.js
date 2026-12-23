(()=>{
 'use strict';
 // Plan checks and the messages shown before a run.
 // Part of the 4200A workbench: see panel-context.js for "late", "app" and "ws".
 function attach({ctx,app,late,ws}){
  const {tr,state,saveProject,isSmu,pulsePort,pulseCaptureChecks,pulseCompatibility,timePageOutputs,render,parameterInput}=late;
  const {model,measurementRuntimeModule,units,planOnlyKinds,segmentDrafts,timingDrafts,dcDrafts,timeDrafts,
   fieldIssues,runButtons,hardware,measurementRuntime}=app;
  Object.assign(app,{planMessage,pageParameterIssue,syncRunButton,refreshParameterIssue,updateEditorPlan,jumpToParameter,planAdvice,pulseEditorInfo});
  const dcLayout=(host,className)=>units.layout.create(host,{variant:'identity',className});
  // R-20261211-001/002: onHeader(host) adds controls at the right of the title (the panel +/−).
  // Unit stage 3: geometry the editor needs on a panel's own body or header goes through the public Layout
  // geometry (Core StyleGate is the writer), not through plugin CSS on Core parts.
  const dcPanel=(host,title,className,{actions,sizing='content',onHeader,bodyGeometry,headerGeometry}={})=>{
   const panel=units.panel.create(host,{variant:'headed',title,sizing,className,actions,...(onHeader?{actionHost:true}:{})});
   if(onHeader)onHeader(panel.header?.actionHost||panel.header?.actions);
   if(bodyGeometry&&panel.body)units.layout.apply(panel.body,{variant:'identity',geometry:bodyGeometry});
   if(headerGeometry&&panel.header?.element)units.layout.apply(panel.header.element,{variant:'identity',geometry:headerGeometry});
   app.scopedPanelHeader(panel,host);
   const classes=className.split(/\s+/);
   if(classes.includes('dkts-time-panel'))app.panelBodyBox(panel.body,{grid:'auto',gapPx:8,paddingPx:[8,11]});
   else if(classes.includes('dkts-pulse-channel-panel'))app.panelBodyBox(panel.body,{grid:'auto',gapPx:8,paddingPx:[8,10]});
   else if(classes.includes('dkts-dc-input-panel'))app.panelBodyBox(panel.body,{gapPx:0});
   else if(classes.includes('dkts-dc-plot'))app.panelBodyBox(panel.body,{grid:2,gapPx:[8,12]});
   else if(classes.includes('dkts-dc-quote'))app.panelBodyBox(panel.body,{grid:'auto',gapPx:4});
   // SMU pulse Limits uses its separately declared responsive body row flow.
   else if(classes.includes('dkts-dc-limits')&&!host?.classList?.contains?.('dkts-smu-pulse-options'))
    app.panelBodyBox(panel.body,{grid:'auto',gapPx:5});
   return panel.body;
  };
  function planMessage(error){
   const message=String(error.message||error);
   if(message.startsWith('Invalid numeric input'))return '请输入有效数值。';
   if(message.startsWith('Enter an expression'))return '请输入有效的数值或表达式。';
   if(message.includes('must be a positive integer'))return '请输入正整数。';
   if(message.includes('exceeds planning bound'))return '超过方案允许的上限。';
   if(message.includes('requires a step toward Stop'))return '步进须朝向终止值，且每段最多 4096 点。';
   if(message.includes('requires distinct endpoints'))return '起止值须不同且至少两点。对数扫描的起止值须非零且同号。';
   if(message.includes('SMU planning envelope'))return '超出 SMU 的规划范围，请核对设定值与保护限值。';
   if(message.includes('Ref must lead'))return '参考链须经已映射的电压端子接地，且不能形成循环。';
   if(message.includes('requires a positive'))return '请填写正数的保护限值。';
   if(message.includes('requires a single method'))return '此端子的所有扫描段须使用同一方法。';
   const shortest=/^Segment duration must be at least (\d+) ms/.exec(message);
   if(shortest)return '每段至少 '+shortest[1]+' ms（含切换与读数时间）。';
   // Pulse, time and retention plan checks (model.js) that users can reach from the editor.
   for(const [prefix,zh] of [
    ['Enter the fixed absolute peak voltage','多点基线扫描须填写固定的绝对峰值电压。'],
    ['Pulse base or top exceeds','脉冲基线或峰值超出所选电压量程。'],
    ['Load must be between','估计负载须在 1 Ω 至 1 MΩ 之间。'],
    ['Hold Time and Base Delay','保持时间和基线延迟不能为负。'],
    ['Fit the rise, flat top and fall','上升、平顶和下降须在周期内，测量窗口须在平顶内。'],
    ['Sample rate is below','采样率不能低于 1 kSa/s。'],
    ['Current range must be positive','电流量程须为正数。'],
    ['Waveform pre/post fraction','波形前后采集比例须在 0 至 1 之间。'],
    ['Waveform pre/post capture exceeds','波形前后采集超出可用的基线时间。'],
    ['Dual waveform requires','双通道波形须为等长同步扫描，或伴随通道为固定脉冲。'],
    ['Psweep requires a multi-point Xsweep','Psweep 需要多点 Xsweep。'],
    ['SWEEP_STEP','起止值相同时步进须为 0。'],
    ['SWEEP_DIRECTION','步进方向须指向终止值。'],
    ['SWEEP_ENDPOINT','步进须能整数步到达终止值。'],
    ['SWEEP_POINTS','每段最多 4096 点。'],
    ['Select a distinct second pulse terminal','请为第二路脉冲选择另一个端子。'],
    ['Missing custom sequence','请先编辑自定义序列。'],
    ['Use 1–64 bias segments','偏置段须为 1–64 段。'],
    // R-20261212-010: stress–measure.
    ['First stress time must be at least','首次累计应力时间至少 0.01 s。'],
    ['Last stress time must not be shorter','末次累计应力时间不能短于首次。'],
    ['Total stress is limited to','累计应力最长 64 h。'],
    ['One stress step is limited to','单段应力最长 64 h。'],
    ['Stress compliance must be','应力限流须大于 0 且不超过 0.1 A。'],
    ['Too many measurements for this stress time','测量次数太多，相邻两次测量至少间隔 10 ms，请减少点数。'],
    ['Use at least one reading per stress','每段应力至少监测 1 个点。'],
    ['The monitored terminal must be an SMU','监测端子须接 SMU。'],
    ['Stress bias needs an SMU on','该端子未接 SMU，应力偏置只能为 0。'],
    ['Use 1–64 time segments','时间段须为 1–64 段。'],
    ['Use 1–16 measurement events','测量事件须为 1–16 个。'],
    ['Use 1–6 measured signals','采集信号须为 1–6 个。'],
    ['Segment duration must be whole','段时长请填 1 ms 至 3600 s 的整毫秒。'],
    ['Sampling interval must be whole','采样间隔请填 1 ms 至 3600 s 的整毫秒。'],
    ['At most 4096 readings per run','单次最多 4096 次读数，请减少循环次数或加大采样间隔。'],
    ['Native fixed bias requires one bias segment','仪器固定偏置只能有一个偏置段。'],
    ['Events share one instrument averaging window','各测量事件须使用同一平均窗口（一次仪器任务只有一个积分设置）。'],
    ['Combined event grid exceeds 4096','各事件合并后的仪器采样点超过 4096，请让各事件的起点和间隔互为整数倍。'],
    ['Independent events need a positive interval','独立测量事件的间隔须大于 0。'],
    ['The common event interval must not be shorter','各事件间隔的公约数不能短于平均窗口。'],
    ['Use whole microseconds','时间请精确到微秒。'],
    ['Native fixed bias requires 1–6','仪器固定偏置须选择 1–6 个测量信号。'],
    ['Select a ground reference','请选择接地参考。'],
    ['Logarithmic retention requires','对数读出计划的首次时间须为正数。'],
    ['Enter a valid retention schedule','请填写有效的读出计划；单点时首末时间相同。'],
    ['Retention read voltage','读出电压须非零且在 ±21 V 以内。'],
    ['Retention bias or compliance','保持偏置或限流超出 SMU 规划范围。'],
    ['Retention times must be distinct','读出时间须互不相同。']
   ])if(message.startsWith(prefix))return zh;
   return ({
    'Outputs must be distinct measured signals on mapped SMUs':'请选择已映射 SMU 的测量信号，各信号只能出现一次。',
    'Ref Node must be GND or a mapped voltage Condition with Ref set to GND':'请选择地，或参考设为 GND 的已映射电压恒定端子。',
    'Select exactly one Xsweep and at most one Psweep on mapped SMUs':'请在已映射 SMU 上选择一个 Xsweep，最多一个 Psweep。',
    'Switching Step must be positive':'切换步长须大于零。',
    'Sampling Step must be positive':'采样间隔和采样率须大于零。',
    'Pulse I–V supports up to 16 sweep segments':'Pulse I–V 最多支持 16 个扫描段。',
    'Segmented dual-axis pulse requires Spot Mean':'双轴分段请在「目标」选用窗内均值（Pulse I–V）。',
    'Segmented dual-axis pulse exceeds 4096 instrument runs':'双轴分段最多 4096 次仪器采集，请减少 Psweep 点数或 Xsweep 段数。',
    'Segmented dual-axis pulse exceeds the total readout limit':'双轴分段的总读数过多，请减少扫描点或每点脉冲数。',
    'Pulse base or top exceeds the selected voltage range':'脉冲电压超出所选 PMU 电压量程，请调整量程或扫描电压。',
    'Fixed bias exceeds the selected PMU voltage range':'固定偏置超过所选 PMU 电压量程。',
    'SMU pulse timing requires 5–20000 whole milliseconds':'请输入 5–20,000 整毫秒。',
    'SMU pulse supports up to 256 points per run':'SMU 脉冲单次最多 256 点。',
    'SMU pulse programmed waits exceed 120 s per run':'SMU 脉冲单次设定等待总和最多 120 s。',
    'SMU pulse levels must be within ±21 V':'SMU 脉冲电压必须在 ±21 V 内。',
    'SMU pulse compliance must be greater than zero and at most 1 A':'限流须大于 0，且不得超过 1 A。',
    'The planned sampling grid exceeds 65,536 points per cycle':'每周期最多规划 65,536 个采样点。请降低采样率或增大采样间隔。',
    'The planned sampling grid needs at least one point per cycle':'每周期至少规划 1 个采样点。请提高采样率或缩短采样间隔。',
    'WT must be between 0 and 100 s':'首点前等待须为 0–100 s。',
    'IN must be between 0 and 10 s':'读数后等待须为 0–10 s。',
    'DT must be between 0 and 6.553 s':'每点稳定等待须为 0–6.553 s。',
    'Segment duration must be a positive multiple of Switching Step':'持续时间须为切换步长的正整数倍。',
    'The SMU integration time must fit within a sampling step':'SMU 积分时间须能放进一个采样间隔。',
    'Event start cannot be negative':'测量事件的起始时间不能为负。',
    'Event interval cannot be shorter than Sampling Step':'事件间隔不得短于计划采样间隔。',
    'The averaging window must fit the measurement interval and integration time':'平均窗口须满足积分时间，且不得超过事件间隔。',
    'A measurement event exceeds the cycle duration':'测量事件超出单周期终止时间，请调整事件起点、间隔、平均窗口或点数。',
    'Time plan exceeds the offline planning limit':'方案超出离线规划的时长或总读数上限。'
   })[message]||message;
  }
  // R-20261209-004: one plain sentence on how to fix the most common plan problems.
  function planAdvice(page,path,message){
   const text=String(message||'');
   const terminal=/^([DGSB])\./.exec(path||'')?.[1];
   const at=terminal?terminal+' ':'';
   if(/步进须朝向|SWEEP_DIRECTION|step toward/.test(text))
    return tr('改法：Step 的正负要和 Start→Stop 的方向一致（终止值比起始值小就填负数），或检查 Start、Stop 是否填反。',
     'Fix: give Step the sign of Stop − Start (negative when Stop is below Start), or check whether Start and Stop are swapped.');
   if(/起止值相同|SWEEP_STEP/.test(text))return tr('改法：只测一个点时 Step 填 0；要扫描就把 Stop 改成与 Start 不同的值。','Fix: use Step 0 for a single point, or give Stop a different value to sweep.');
   if(/起止值须不同/.test(text))return tr('改法：把 Stop 改成与 Start 不同，Points 至少 2；对数扫描的起止值不能为 0 且同号。','Fix: make Stop differ from Start with at least 2 points; log endpoints must be nonzero with the same sign.');
   if(/保护限值|positive.*limit/.test(text))return tr('改法：在「扫描」页下方 Limits 表填 '+at+'的限流，例如 0.001（1 mA）。','Fix: enter '+at+'Limit I in the Limits table on the Sweep tab, e.g. 0.001 (1 mA).');
   if(/SMU 的规划范围|planning envelope/.test(text))return tr('改法：超过 ±21 V 时限流不能大于 0.1 A，且电压不能超过 ±210 V；降低电压或限流。','Fix: above ±21 V the limit must be at most 0.1 A, and voltage at most ±210 V; lower the level or the limit.');
   if(/测量信号|Outputs/.test(text)||path==='outputs'){
    let list='';try{list=model.dcOutputs(page).join(', ');}catch{}
    return tr('改法：Outputs 只填已接 SMU 的信号，用逗号分隔，不要重复。可用：','Fix: list only signals on mapped SMUs, separated by commas, without repeats. Available: ')+list;
   }
   if(/一个 Xsweep|exactly one Xsweep/.test(text))return tr('改法：在某个 SMU 端子的扫描角色里选 Xsweep（只能一个），第二扫描选 Psweep。','Fix: set one SMU terminal\'s scan role to Xsweep (only one); use Psweep for a second sweep.');
   if(/同一方法|single method/.test(text))return tr('改法：在「方法」下拉框为该端子的所有扫描段选同一种方法。','Fix: choose one method for all segments of this terminal in the Method list.');
   if(/参考/.test(text)&&/GND|地/.test(text))return tr('改法：Ref Node 选 GND，或选一个参考为 GND 的电压恒定端子。','Fix: set Ref Node to GND or to a voltage Condition terminal whose Ref is GND.');
   if(/4096|点数|readings per run/.test(text))return tr('改法：加大步长、减少段数或循环次数。','Fix: use a larger step, fewer segments or fewer cycles.');
   return '';
  }
  // Show the tab that holds the field, scroll to it, put the cursor there and flash it.
  function editableParameter(path){
   // Port mapping belongs to the project toolbar, not to an editor tab. If it
   // is folded, focus the existing mapping button without opening a dialog.
   const terminal=/^port\.([DGSB])$/.exec(path)?.[1];
   if(terminal){
    const select=ws.terminalRegion?.querySelector?.('select[aria-label*="('+terminal+')"]');
    if(select&&!select.disabled&&select.getClientRects?.().length!==0)return select;
    return ws.terminalRegion?.querySelector?.('[data-dkts-port-mobile="true"]')||null;
   }
   const input=path==='autoLoad'?[...(ws.editorRegion?.querySelectorAll?.('[data-dkts-dc-field^="pmu-load-"]')||[])]
    .find(control=>control.value==='auto'):parameterInput(path);
   return input&&!input.disabled&&!input.readOnly?input:null;
  }
  function parameterSection(path){
   if(/^stress\./.test(path))return 'stress';
   if(path==='autoLoad'||/^[DGSB]\.(?:segments\.|mode$|role$|ref$|method$|limit[IV]$)/.test(path))return 'sweep';
   if(path==='pmu.rateHz')return 'sweep';
   if(/^(?:pmu\.)?(?:rateHz$|events\.|.*window(?:Start|Time)Us$)/.test(path))return 'target';
   if(/^(?:pmu\.)?(?:arb\.|biasSteps\.|pund\.|endurance\.|peLoop\.|edgePercent$|sequenceDrainBias\.|biasRelations\.|segments\.|(?:arbPartner\.|biasPartner\.)?currentRangeA$)/.test(path))return 'sweep';
   if(/^(?:markCompliance|onLimit|integrationPreset)$/.test(path))return 'strategy';
   return null;
  }
  function jumpToParameter(path){
   if(!path)return;
   const show=input=>{
    input.scrollIntoView?.({block:'center',behavior:'smooth'});
    input.focus?.({preventScroll:true});
    if(input.tagName==='INPUT'||input.tagName==='TEXTAREA')input.select?.();
    const target=input.closest?.('.dkts-native-field,.dkts-dc-dual-sweep')||input;
    target.classList?.remove('dkts-parameter-jump-flash');
    void target.offsetWidth;
    target.classList?.add('dkts-parameter-jump-flash');
    ctx.ui.dom?.timeout?.(()=>target.classList?.remove('dkts-parameter-jump-flash'),1800);
   };
   let input=editableParameter(path);
   if(input){show(input);return;}
   const original=ws.editorSection;
   const draft=ws.editorPlan?.draft;
   if(draft&&path==='pmu.rateHz')draft.sampleAsRate=true;
   const preferred=parameterSection(path);
   for(const section of new Set([preferred,'sweep','target','strategy'].filter(Boolean))){
    if(section===original&&path!=='pmu.rateHz')continue;
    ws.editorSection=section;
    render();
    input=editableParameter(path);
    if(input){show(input);return;}
   }
   ws.editorSection=original;
   render();
   ctx.status.set(tr('这一项不在参数面板上，请看提示文字修改。','This setting is not on the parameter panel; follow the hint.'));
  }
  function planFieldLabel(path){
   const pulseSegment=/^(xSegments|secondary\.segments|smu\.segments)\.(\d+)\.(.+)$/.exec(path);
   if(pulseSegment)return (pulseSegment[1]==='secondary.segments'?'Psweep':'Xsweep')+
    tr(' · 扫描段 ',' · Segment ')+(Number(pulseSegment[2])+2)+' · '+
    ({start:'Start',stop:'Stop',step:'Step',fixedV:tr('基线','Base'),basePeakV:tr('固定峰值','Fixed peak')}[pulseSegment[3]]||pulseSegment[3]);
   const [head,index,key,terminal]=path.split('.');
   if(head==='X'||head==='P')return head+'sweep'+tr(' · 扫描段 ',' · Segment ')+(Number(index)+1)+' · '+
    ({start:'Start',stop:'Stop',step:'Step',range:tr('量程','Range'),speed:tr('速度','Speed')}[key]||key);
   if(head==='segments')return tr('扫描 · 时段 ','Sweep · Time row ')+(Number(index)+1)+' · '+
    (terminal||(key==='listPoints'?tr('点数','Readings'):tr('持续时间','Duration')));
   if(head==='events')return tr('目标 · 事件 ','Target · Event ')+(Number(index)+1)+' · '+({
    startS:tr('起始时间','Start Time'),intervalS:tr('事件间隔','Interval Time'),
    averageS:tr('平均窗口','Average Time'),points:tr('点数','Points'),
    terminal:tr('端子','Terminal')
   }[key]||key);
   if(/^[DGSB]$/.test(head)&&!key){
    const name={limitI:tr('限流 I','Limit I'),limitV:tr('限压 V','Limit V'),minimumRangeA:tr('最低电流量程','Min. current range'),
     role:tr('扫描角色','Scan role'),method:tr('方法','Method'),mode:tr('模式','Mode'),ref:tr('参考','Ref')}[index];
    if(name)return head+' · '+name;
   }
   if(index==='segments')return head+tr(' · 扫描段 ',' · Segment ')+(Number(key)+1)+' · '+
    ({start:'Start',stop:'Stop',step:'Step',points:'Points',value:tr('设定值','Value'),
     formula:tr('表达式','Expression'),range:tr('量程','Range')}[terminal]||terminal);
   return ({reference:'Ref Node',referenceV:'Ref (V)',outputs:'Outputs',direction:tr('双向扫描','Dual sweep'),
    directionP:tr('Psweep 双向扫描','Psweep dual sweep'),markCompliance:tr('策略 · 限流点标记','Strategy · Compliance flag'),
    hold:tr('策略 · 首点保持','Strategy · Hold time'),delay:tr('策略 · 延迟时间','Strategy · Delay time'),onLimit:tr('策略 · 超限处理','Strategy · On limit'),
    rateHz:tr('采样率','Sample rate'),sampleStepS:tr('计划采样','Planned sampling'),listDelayS:tr('每点稳定等待','Settling delay per point'),switchStepS:tr('切换步长','Switching Step'),
    integrationPreset:tr('策略 · SMU 积分档','Strategy · SMU integration preset'),
    cycles:tr('循环次数','Cycles'),roles:tr('扫描角色','Scan role')}[path]||'');
  }
  function checkPmuRange(page,settings,rangeV,field){
   const port=pulsePort(page,settings);
   if(port.pmuVerified&&settings.currentRangeA&&!hardware.getPmuCurrentRanges(rangeV,port.withRpm).includes(Number(settings.currentRangeA)))
    throw Object.assign(Error(tr('该电流量程与实装 PMU/RPM 不匹配。','This range is incompatible with installed PMU/RPM.')),{field});
  }
  function checkedPlan(page,settings){
   const native=page.kind==='time'&&model.isLegacyNativeTime(page.timing);
   const legacy=model.legacyPlanIssue(native?{...page,timing:settings}:page);
   // The DC control marks an explicit operator choice as policy 3.
   if(legacy&&!(page.kind==='dc'&&settings?.strategy?.limitPolicy===3))
    throw Object.assign(Error(legacy.message),{field:legacy.field});

   if(page.kind==='dc'){
    if(page.dc.bodyResource!=='None'&&page.dc.bodyResource!==page.terminals.find(term=>term.logical==='B')?.resource)
     throw Error(tr('工程体端映射与旧 DC 方案不同，请在工程端口栏确认体端。','The project body mapping differs from this legacy DC test. Confirm it in the project toolbar.'));
    const body=model.dcBodyIssue(page);
    if(body)throw Object.assign(Error(tr('体端接在 ','Body is on ')+body.port+tr('，直流扫描不能使用 PMU。请在上方把体端改接 SMU 或 GNDU，或设为未分配。',
     '. A DC sweep cannot use a PMU. Above, map the body to an SMU or GNDU, or leave it unassigned.')),{field:body.field});
    return model.dcSummary(page,{...settings,bodyResource:page.dc.bodyResource,specIds:page.dc.specIds});
   }
   const pmuTime=page.kind==='time'&&settings.mode===model.TIME_PMU_MODE;
   if(pmuTime){
    const pmu={...settings.pmu,rangeV:'auto'},port=pulsePort(page,pmu);
    try{
     const result=model.timedSummary('pulse',pmu,{withRpm:port.pmuVerified&&port.withRpm});
     checkPmuRange(page,pmu,result.rangeV,'currentRangeA');
     if(pmu.biasPartner)checkPmuRange(page,{...pmu,...pmu.biasPartner},result.partner.rangeV,'biasPartner.currentRangeA');
     return result;
    }catch(error){
     if(error.field)error.field='pmu.'+error.field;
     throw error;
    }
   }
   if(page.kind==='time')settings=model.resolveTimeBias(settings,page.terminals.filter(isSmu).map(term=>term.logical));
   const result=model.timedSummary(page.kind,settings);
   if(page.kind==='time'){
    if(!model.timeGroundNodes(page).includes(model.timeReference(page,settings)))
     throw Object.assign(Error(tr('请选择 GND 或已接到 GNDU 的端子。','Select GND or a terminal mapped to GNDU.')),{field:'reference'});
    const connection=measurementRuntime.status().connection;
    if(connection.phase==='connected'&&!connection.inventoryError)
     for(const term of page.terminals.filter(isSmu)){
      const slot=connection.inventory?.slots?.find(item=>item.family==='SMU'&&item.channel===Number(term.resource.slice(3)));
      if(!slot?.physicalIdentityVerified||!slot.ratingsVerified)continue;
      const limits=hardware.getModuleCapability(slot.physicalType)?.electrical;
      if(!limits)continue;
      const current=settings.sourceModes[term.logical]==='current';
      const key=current?'currentBias':'bias',max=current?limits.overrangeMaxCurrentA:limits.maxSourceVoltageV;
      const index=settings.segments.findIndex(segment=>Math.abs(Number(segment[key][term.logical]))>max);
      if(index>=0)throw Object.assign(Error(tr(
       '已核验的 '+term.resource+' 输出上限为 ±'+max+(current?' A。':' V。'),
       'The verified '+term.resource+' source limit is ±'+max+(current?' A.':' V.'))),
       {field:'segments.'+index+'.'+key+'.'+term.logical});
     }
   }
   if(page.kind==='pulse'){
    if(settings.testMode==='smu-sweep')return result;
    if(settings.testMode!=='sweep'){
     checkPmuRange(page,settings,result.rangeV,'currentRangeA');
     if(settings.arbPartner&&!model.mixedSinglePmu(page))checkPmuRange(page,{...settings,...settings.arbPartner},result.partner.rangeV,'arbPartner.currentRangeA');
     return result;
    }
    const {x,p}=pulseCaptureChecks(result);
    const axes=[['Xsweep',settings,x]];
    if(settings.secondary)axes.push([settings.secondary.role==='condition'?tr('固定偏置','Fixed bias'):'Psweep',model.pulseSecondarySettings(settings),p]);
    for(const [axis,config,candidates] of axes){
     for(const [index,summary] of candidates.entries()){
      const issue=pulseCompatibility(config,summary);
      const prefix=candidates.length>1?tr('第 ','Segment ')+(index+1)+tr(' 段 · ',' · '):'';
      if(issue)throw Error(axis+' · '+prefix+issue);
     }
    }
    const port=pulsePort(page,settings);
    if(port.pmuVerified&&settings.currentRangeA&&
       !hardware.getPmuCurrentRanges(settings.rangeV,port.withRpm).includes(Number(settings.currentRangeA)))
     throw Object.assign(Error(tr('该电流量程与实装 PMU/RPM 不匹配。','This current range is incompatible with the installed PMU/RPM.')),
      {field:'currentRangeA'});
   }
   return result;
  }
  // A port change can move the pulse timing test to another form; a draft of the former one no longer counts.
  const openTimeDraft=page=>{const draft=timeDrafts.get(page.id);return draft&&(draft.turn||0)===(page.timeline?.turn||0)?draft:undefined;};
  function pageParameterIssue(page){
   const numeric=app.numericDraftIssue?.(page);
   if(numeric)return numeric;
   const field=[...(fieldIssues.get(page.id)?.values()||[])].find(row=>row.path!=='pRepeats'||page.sweep.pEnabled);
   if(field)return field;
   // R-20261212-010: the stress settings and the wiring they need.
   if(page.stress){
    try{model.stressCheck(page,app.stressDrafts?.get(page.id)||page.stress);}
    catch(error){return {path:'stress.'+(error.field||''),message:planMessage(error)};}
   }
   // Even plan-only C–V pages need field-level feedback for pending edits.
   if(['cv','iv','transfer','output'].includes(page.kind)){
    const segment=[...(segmentDrafts.get(page.id)?.values()||[])].find(row=>row.axis==='X'||page.sweep.pEnabled);
    if(segment)return {path:segment.axis+'.'+segment.index+'.'+segment.key,message:segment.message};
   }
   if(planOnlyKinds.has(page.kind))return {path:'',message:tr(
    '此测试可编辑和保存方案，尚未接入仪器指令。','This plan can be edited and saved. Instrument execution is unavailable.')};
   if(page.kind==='dc'||page.timing){
    const steps=model.stepIssue?.(page);
    if(steps)return {path:steps.field,message:planMessage(steps)};
    const draft=page.kind==='dc'?dcDrafts.get(page.id):page.kind==='time'?openTimeDraft(page):page.timing?.steps?null:timingDrafts.get(page.id);
    if(draft?.pmuTimingIssue&&(page.kind==='pulse'||draft.settings.mode===model.TIME_PMU_MODE))return draft.pmuTimingIssue;
    const stored=draft?.settings||page.dc||page.timing;
    const pulse=page.kind==='pulse'?measurementRuntime.pulseSweepPlan(page,stored):null;
    const settings=pulse?.settings||stored;
    try{checkedPlan(page,settings);}
    catch(error){
     let label;
     if(page.kind==='time'&&settings.mode==='native-fixed'){
      if(error.field==='events.0.startS')label=tr('首点前等待','Wait before first reading');
      if(error.field==='events.0.intervalS')label=tr('读数后等待','Wait after each reading');
     }
     return {path:error.field||draft?.issuePath||'',message:planMessage(error),label};
    }
    if(draft?.legacyPending)return {path:'',message:tr('旧时序尚未应用，请应用或取消后再运行。','Apply or cancel the legacy timing draft before running.')};
    if(pulse?.needsPort)return {path:'port.D',message:tr('请为漏极分配 SMU 或 PMU 端口。','Assign the drain to an SMU or PMU port.')};
    if(pulse?.requiresPmu){
     const reason={
      terminal:tr('当前 Xsweep 端子','the current Xsweep terminal'),
      companion:tr('当前伴随扫描或偏置端子','the current companion sweep or bias terminal'),
      shape:tr('当前脉冲波形、基线或重复设置','the current waveform, baseline or pulse repetition'),
      timing:tr('已设定的 PMU 脉宽或采样时序','the configured PMU pulse or sampling timing')
     }[pulse.requiresPmu];
     return {path:'',message:tr(
      reason+'需要 4225‑PMU。请选 PMU 端口或修改相应参数。',
      'A 4225-PMU is required by '+reason+'. Change the port or the relevant parameter.')};
    }
    if(pulse&&settings.testMode==='smu-sweep'){
     const {invalid,rpm}=measurementRuntime.smuPulseRouting(page,{gate:settings.smu.gateRole==='condition'});
     if(rpm.length)return {path:'port.'+rpm[0],message:tr(
      'SMU 脉冲需要 SMU 直连 DUT，不支持通过 RPM 输出（'+rpm.join('、')+'）。',
      'SMU pulse requires a direct SMU-to-DUT connection. RPM routing is not supported ('+rpm.join(', ')+').')};
     if(invalid.length)return {path:'port.'+invalid[0],message:tr(
      'SMU 脉冲端口待修正：','Check SMU pulse terminals: ')+invalid.join(', ')+tr(
      '。活动漏极和栅极使用独立 SMU，源极使用 GNDU。','. Active drain/gate require separate SMUs and source requires GNDU.')};
    }else if(page.kind==='pulse'||page.kind==='time'&&settings.mode===model.TIME_PMU_MODE){
     const {issues}=measurementRuntime.pulseRouting(page,page.kind==='pulse'?settings:settings.pmu);
     if(issues.length)return {path:'port.'+issues[0].logical,message:measurementRuntimeModule.pulseRouteMessage(issues,ws.language)};
     if(pulse&&settings.testMode==='sweep'){
      if(settings.loadOhms==='')return {path:'loadOhms',message:tr('请填写 PMU 脉冲端子的负载。','Enter the PMU sweep terminal load.')};
      if(settings.secondary?.loadOhms==='')return {path:'secondary.loadOhms',message:tr('请填写伴随 PMU 通道的负载。','Enter the companion PMU channel load.')};
     }
     const second=page.kind==='time'?settings.pmu.biasPartner:null;
     if(second&&second.loadOhms==='')return {path:'pmu.biasPartner.loadOhms',message:tr('请填写第二 PMU 通道的负载。','Enter the second PMU channel load.')};
     if(second&&settings.pmu.biasSteps.segments.some(row=>row.measure)&&second.currentRangeA==='')
      return {path:'pmu.biasPartner.currentRangeA',message:tr('请选择第二 PMU 通道的固定电流量程。','Select the fixed current range of the second PMU channel.')};
    }
     if(pulse?.settings.sequenceDrainBias&&(!/^SMU[1-8]$/.test(page.terminals.find(term=>term.logical==='D')?.resource||'')||
      page.terminals.find(term=>term.logical==='S')?.resource!=='GNDU'))
      return {path:'',message:tr('双栅同步需要 D 直连 SMU，S 接 GNDU。','Synchronous dual-gate scans require a direct drain SMU and GNDU at S.')};
    // An incomplete list plan is reported while offline too, not only after a connection.
    if(page.template==='smu-list-pulse'){
     try{measurementRuntimeModule.pageToBasicProgram({...page,timing:settings},model);}
     catch(error){return {path:error.field||'',message:planMessage(error)};}
    }
    if(page.kind==='time'&&settings.mode!==model.TIME_PMU_MODE){
     const unmapped=model.smuListTiming({...page,timing:settings}).events.findIndex(event=>!page.terminals.some(term=>term.logical===event.terminal&&isSmu(term)));
     if(unmapped>=0)return {path:'events.'+unmapped+'.terminal',message:tr(
      '测量端子未映射到 SMU，请在工程顶栏分配。','Assign an SMU to the measurement terminal in the project toolbar.')};
     if(settings.mode==='linear-step')return {path:'',message:tr(
      '线性步进仅用于规划。实机请选择「时间偏置 · SMU」或「分段脉冲 · PMU」。',
      'Linear Step is a plan only. For the instrument, select Time bias · SMU or Segmented pulse · PMU.')};
    }
    return null;
   }
   if(!['iv','transfer','output'].includes(page.kind))return null;
   const summary=model.summary(page);
   if(!summary.ready)return {path:'',message:summary.reason};
   try{measurementRuntimeModule.pageToSweepProgram(page);}
   catch(error){return {path:'',message:planMessage(error)};}
   const connection=measurementRuntime.status().connection;
   if(connection.phase==='connected'&&connection.inventory&&!connection.inventoryPending&&!connection.inventoryError){
    const prepared=measurementRuntime.prepare(page);
    if(!prepared.ready)return {path:'',message:prepared.reason};
   }
   return null;
  }
  // Read only the plan the runtime actually compiled. Outputs are not that plan:
  // a target plot may request extra signals, and a bias alone is not a reading.
  const terminalCode={drain:'D',gate:'G',source:'S',body:'B'};
  function planReadback(compiled){
   if(!compiled||compiled.stages)return [];
   const read=[],unread=[],probes=new Map(),parts=[];
   const {pulse,active=[],channels={},system,smuPulse}=compiled;
   if(pulse){
    const visit=p=>{
     if(p.retentionBursts){for(const burst of p.retentionBursts)visit(burst.pulse);return;}
     if(p.programs){for(const program of p.programs)visit(program);return;}
     for(const chan of p.channels||[p]){
      const label=[terminalCode[chan.role],chan.resource].filter(Boolean).join('/');
      const into=chan.skipRead?unread:read;
      if(label&&!into.includes(label))into.push(label);
      for(const probe of chan.autoLoads||[])probes.set(probe.resource,probe);
     }
     for(const probe of p.autoLoads||[])probes.set(probe.resource,probe);
    };
    visit(pulse);
    for(const bias of pulse.smuBias||[])unread.push(bias.logical+'/SMU'+bias.channel);
    if(read.length)parts.push(tr('计划采集 V/I：','Planned V/I: ')+read.join(', '));
    if(pulse.drainPreTriggerRead){
     const drain=pulse.smuBias.find(bias=>bias.logical==='D');
     if(drain)parts.push(tr('D 触发前快照：','D pre-trigger snapshot: ')+'D/SMU'+drain.channel+' Id/Vd · '+
      tr('不随 PMU 波形逐点采样','not sampled with the PMU waveform'));
    }
    for(const probe of probes.values()){
     const details=[probe.resource];
     if(Number.isFinite(probe.probeV))details.push(probe.probeV+' V');
     if(Number.isSafeInteger(probe.probe?.bursts))details.push('× '+probe.probe.bursts);
     parts.push(tr('计划额外负载探测：','Planned extra load probe: ')+details.join(' '));
    }
   }else if(system?.retentionSmu){
    parts.push(tr('计划采集：','Planned reads: ')+'D/SMU'+system.retentionSmu.channel+' I/V');
   }else{
    const signals=smuPulse?.timed?.signals||system?.signals;
    for(const role of active){
     const code=terminalCode[role];if(!code||!channels[role])continue;
     const label=code+'/SMU'+channels[role];
     const flags=compiled.userReads?.find(row=>row.role===role);
     // Untargeted User-mode runs read every active SMU. Smupulse returns D only.
     const reads=signals?signals.filter(row=>row.role===role).map(row=>row.quantity==='Current'?'I':row.quantity==='Voltage'?'V':row.quantity):
      smuPulse?(role==='drain'?['V','I']:[]):compiled.userReads?
       [flags?.current?'I':'',flags?.voltage?'V':''].filter(Boolean):['I','V'];
     if(reads.length)read.push(label+' '+reads.join('/'));
     else unread.push(label);
    }
    if(read.length)parts.push(tr('计划采集：','Planned reads: ')+read.join(', '));
   }
   if(unread.length)parts.push(tr('未逐点回读（仍可能施加偏置）：','No per-point readback (bias may still apply): ')+unread.join(', '));
   return parts;
  }
  function pulseTimingNote(page){
   if(page.kind!=='pulse')return '';
   const timing=measurementRuntime.pulseSweepPlan(page,page.timing).settings;
   const fmt=n=>Number(n.toPrecision(10));
   let rise,flat,fall,windows='';
   if(timing.pund){
    if(!model.pundMatches(timing))return tr('PUND：仅采集原始波形，不计算差分电荷','PUND: raw waveform only; no differential charge');
    const p=model.pundParams(timing.pund);
    rise=fall=p.riseUs;flat=p.widthUs;
    windows=tr(' · 计划积分窗 (µs)：',' · Planned windows (µs): ')+model.pundWindows(timing.pund)
     .map(w=>w.name+' '+fmt(w.startUs)+'–'+fmt(w.stopUs)).join(', ');
   }else if(timing.testMode==='sweep'){
    rise=Number(timing.riseUs);flat=Number(timing.widthUs);fall=Number(timing.fallUs);
   }else return '';
   if(![rise,flat,fall].every(n=>Number.isFinite(n)&&n>=0))return '';
   return tr('计划上升/平台/下降：','Planned rise/flat/fall: ')+[rise,flat,fall].map(fmt).join('/')+
    tr(' µs，合计 ',' µs, total ')+fmt(rise+flat+fall)+' µs'+windows;
  }
  function runBlock(status){
   if(status.shutdownUnknown)return tr('关断未确认，请先在仪器现场核对输出。','Shutdown unconfirmed. Check outputs at the instrument.');
   if(status.run.running)return tr('已有测试正在运行','A test is running');
   if(status.saving||status.closing)return tr('正在保存或关闭测量','Saving or closing a run');
   const c=status.connection;
   if(c?.phase!=='connected')return tr('离线，执行前请连接 4200A','Offline. Connect the 4200A before running.');
   if(c.verificationPending||c.inventoryPending)return tr('正在核验连接与模块','Verifying connection and modules');
   if(c.inventoryError||!c.inventory)return c.inventoryError||tr('请先扫描仪器模块','Scan installed modules first');
   return '';
  }
  // The editor needs routing and acquisition intent, not a command program.
  // The explicit Run path still compiles and verifies the complete program.
  function pulseEditorInfo(page,status=measurementRuntime.status({summary:true})){
   const cfg=page.kind==='pulse'?measurementRuntime.pulseSweepPlan(page,page.timing).settings:
    page.kind==='time'&&page.timing?.mode===model.TIME_PMU_MODE?page.timing.pmu:
    page.kind==='retention'&&page.timing?.readType!=='legacy'&&page.timing?.instrument==='pmu'?
     {...page.timing,terminal:'D',channel:page.timing.channel||'1'}:null;
   if(!cfg)return null;
   const c=status.connection,labels=[],parts=[];
   let warning=runBlock(status),path='';
   if(cfg.testMode==='smu-sweep'){
    const routing=measurementRuntime.smuPulseRouting(page,{gate:cfg.smu?.gateRole==='condition'});
    if(routing.drain)labels.push('D/'+routing.drain);
    if(labels.length)parts.push(tr('计划采集：','Planned reads: ')+labels.join(', ')+' I/V');
   }else{
    const route=measurementRuntime.pulseRouting(page,cfg),
     companion=cfg.testMode==='sweep'?cfg.secondary:cfg.testMode==='bias-steps'?cfg.biasPartner:model.mixedSinglePmu(page)?null:cfg.arbPartner;
    [cfg,companion].filter(Boolean).forEach((source,i)=>{
     const resource=route.resources?.[i];
     if(/^PMU[1-9]-[12]$/.test(resource||''))labels.push(source.terminal+'/'+resource);
    });
    if(labels.length)parts.push(tr('已配置的 PMU 通道：','Configured PMU channels: ')+labels.join(', '));
    if(!warning&&(cfg.loadOhms==='auto'||companion?.loadOhms==='auto')){
     warning=tr('PMU 自动负载探测当前不可执行，请填写已知负载（Ω）。',
      'PMU automatic load probing is not available for execution. Enter the known load (Ω).');
     path=cfg.loadOhms==='auto'?'autoLoad':cfg.testMode==='sweep'?'secondary.loadOhms':
      cfg.testMode==='bias-steps'?'pmu.biasPartner.loadOhms':'arbPartner.loadOhms';
    }
    if(!warning&&route.issues.length){warning=measurementRuntimeModule.pulseRouteMessage(route.issues,ws.language);path='port.'+route.issues[0].logical;}
    if(['pmu-smu-hybrid','pmu-smu-interleave'].includes(page.template))
     parts.push(tr('漏极 SMU 在 PMU 段后读取 Id/Vd。','Drain SMU reads Id/Vd after each PMU slot.'));
   }
   parts.push(tr('完整仪器指令在开始执行时生成。','Instrument commands are built when the test starts.'));
   return {canExecute:!warning,reason:warning,path,parts,deferredCompilation:true,
    signature:JSON.stringify([c?.route,c?.identity?.serial,labels,measurementRuntime.topologyReceipt?.(),
     c?.inventory?.slots?.map(row=>[row.family,row.channel,row.physicalType,row.physicalSerialNo,row.rpmChannels])])};
  }
  // Only light presentation is refreshed after edits. Non-pulse plans still
  // use their existing detailed readback path.
  let cancelBrief=null,briefNote=null,briefRevision=0;
  function refreshPlanBrief(page,issue){
   const revision=++briefRevision;
   if(typeof cancelBrief==='function')cancelBrief();
   cancelBrief=null;
   briefNote?.remove?.();briefNote=null;
   const host=ws.planSummary;
   if(!host||issue||ws.editorOpen===false||ws.editorPageId!==page.id)return;
   const show=()=>{
    if(revision!==briefRevision)return;
    cancelBrief=null;
    if(ws.planSummary!==host||host.isConnected===false||ws.editorPageId!==page.id||ws.editorOpen===false)return;
    const latest=state().pages.find(row=>row.id===page.id);
    if(!latest)return;
    const status=measurementRuntime.status({summary:true}),block=runBlock(status),parts=[];
    if(status.run.running)return;
    let warning=block,path='';
    try{
     const pulseInfo=pulseEditorInfo(latest,status);
     if(pulseInfo){warning=pulseInfo.reason;path=pulseInfo.path;parts.push(...pulseInfo.parts);}
     // prepareStress allocates run tokens; leave that to the explicit Run action.
     else if(!block&&!latest.stress){
      const prepared=measurementRuntime.prepare(latest);
      if(!prepared.canExecute)warning=prepared.compiled?.blockedReason||prepared.reason||tr('执行前检查未通过','Execution preflight failed');
      if(prepared.compiled?.blockedReason&&prepared.compiled.pulse)path='autoLoad';
      parts.push(...planReadback(prepared.compiled));
     }
     const timing=pulseTimingNote(latest);
     if(timing)parts.push(timing);
    }catch(error){warning=warning||planMessage(error);}
    if(warning)setPlanIssue(latest,{path,message:warning});
    if(parts.length){
     briefNote=units.note.create(host,{variant:'meta',text:parts.join(' · ')});
     briefNote?.setAttribute?.('data-dkts-run-brief','true');
    }
    const text=[warning,...parts].filter(Boolean).join(' · ');
    if(!text)return;
    const button=runButtons.get(page.id);
    if(button){
     if(status.connection?.phase==='connected')button.title=tr('执行测试','Run test')+' · '+text;
     button.setAttribute?.('aria-description',text);
    }
   };
   if(ctx.ui.dom?.timeout)cancelBrief=ctx.ui.dom.timeout(show,100);
   else show();
  }
  function syncRunButton(page,issue=pageParameterIssue(page)){
   const button=runButtons.get(page.id);
   const status=measurementRuntime.status(),{run:{running},activeProjectRun}=status;
   const stopping=running&&activeProjectRun&&ws.runPageId===page.id;
   if(!button)return;
   const label=stopping?tr('停止测试','Stop test'):tr('执行测试','Run test');
   button.disabled=!stopping&&(running||Boolean(issue));
   const field=issue&&(issue.label||planFieldLabel(issue.path||''));
   const detail=stopping?'':issue?[field,issue.message].filter(Boolean).join(' · '):runBlock(status);
   button.title=issue&&detail?label+' · '+detail:label;
   if(detail)button.setAttribute?.('aria-description',detail);
   else button.removeAttribute?.('aria-description');
  }
  function setPlanIssue(page,issue){
   const path=issue?.path||'';
   let fieldLabel=issue?.label||planFieldLabel(path);
   for(const field of ws.editorRegion?.querySelectorAll?.('[data-dkts-parameter-path]')||[]){
    if(path&&field.getAttribute('data-dkts-parameter-path')===path){
     field.setAttribute('aria-invalid','true');
     field.setAttribute('aria-describedby','dkts-parameter-issue');
     fieldLabel=fieldLabel||field.getAttribute('aria-label')||field.labels?.[0]?.textContent;
    }else if(field.getAttribute('aria-describedby')==='dkts-parameter-issue'){
     field.removeAttribute('aria-invalid');
     field.removeAttribute('aria-describedby');
    }
   }
   if(ws.parameterStatus){
    const advice=issue?planAdvice(page,path,issue.message):'';
    const message=issue?[fieldLabel,issue.message].filter(Boolean).join(' · ')+(advice?'\n'+advice:''):'';
    if(ws.parameterStatus.textContent!==message)ws.parameterStatus.textContent=message;
    ws.parameterStatus.hidden=!issue;
    ws.parameterIssuePath=path;
    if(ws.parameterIssueBox)ws.parameterIssueBox.hidden=!issue;
    if(ws.parameterJump)ws.parameterJump.hidden=!issue||!path||(!editableParameter(path)&&!parameterSection(path));
   }
  }
  function refreshParameterIssue(page){
   const issue=pageParameterIssue(page);
   syncRunButton(page,issue);
   if(ws.editorPageId!==page.id)return;
   setPlanIssue(page,issue);
   refreshPlanBrief(page,issue);
   // R-20261209-012: never overwrite what the user is typing into Outputs.
   if(ws.parameterOutputs?.control&&ws.parameterOutputs.control.ownerDocument?.activeElement!==ws.parameterOutputs.control){
    if(page.kind==='time'){
     const timing=openTimeDraft(page)?.settings||page.timing;
     ws.parameterOutputs.control.value=timePageOutputs(timing,page);
    }else if(page.timing?.steps)ws.parameterOutputs.control.value=model.stepSignals(page).join(', ');
    else if(!page.timing&&page.kind!=='cv')ws.parameterOutputs.control.value=page.targets.map(target=>target.name).join(', ');
   }
  }
  function updateEditorPlan(path=''){
   if(!ws.editorPlan)return;
   const s=state(),page=s.pages.find(row=>row.id===s.activeId);
   if(page.id!==ws.editorPlan.id)return;
   const {draft}=ws.editorPlan;
   if(page.kind==='time'&&model.isLegacyNativeTime(page.timing)){
    draft.legacyPending=Boolean(Object.keys(draft.legacyRanges||{}).length)||
     JSON.stringify(page.timing)!==JSON.stringify(draft.settings);
    refreshParameterIssue(page);
    return false;
   }
   if(path)draft.issuePath=path;
   try{
    checkedPlan(page,draft.settings);
    const previous=page.dc||page.timing;
    const nextSettings=page.dc?{...draft.settings,bodyResource:previous.bodyResource,specIds:previous.specIds}:draft.settings;
    if(JSON.stringify(previous)!==JSON.stringify(nextSettings)){
     const apply=page.dc?model.editDc:model.editTiming;
     saveProject(apply(s,nextSettings));
    }
   }catch{
    refreshParameterIssue(page);
    return false;
   }
   refreshParameterIssue(page);
   return true;
  }
  Object.assign(app,{dcLayout,dcPanel,checkedPlan});
 }
 window.DKDSPluginModules.define('com.dkts.keithley-4200','planCheckPanel',Object.freeze({attach}),{replace:true});
})();

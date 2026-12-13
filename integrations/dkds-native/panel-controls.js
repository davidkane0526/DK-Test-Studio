(()=>{
 'use strict';
 // 4200 standard control library: one label, set of choices and units for each 4200 setting.
 // Part of the 4200A workbench: see panel-context.js for "late", "app" and "ws".
 // R-20261212-007: a parameter that maps to one 4200 setting is drawn from here, so every test that has it
 // shows the same control. Panels pass the value and what to do on a change; they do not build their own options.
 //
 //  control            4200 setting                                   used by
 //  pmuVoltageRange    :PMU:SOURCE:RANGE (10 V / 40 V)                Pulse I–V, waveform, retention (PMU)
 //  pmuCurrentRange    :PMU:MEASURE:RANGE ch,2,range (fixed range)     waveform, retention (PMU)
 //  pmuLoad            :PMU:LOAD                                       Pulse I–V, waveform, retention (PMU)
 //  cycles (label)     SARB:WFM:SEQ:LIST loop count / repeat count     endurance, program/erase, time
 //  edgePercent        edge time as a share of the shortest pulse      every waveform with pulses
 //  rowActions         − / + at the end of a table row (Core row buttons)  every timing table, stages, sequences
 function attach({ctx,app,late}){
  const LABELS=Object.freeze({
   voltageRange:['电压量程','Voltage range'],currentRange:['电流量程','Current measurement range'],
   load:['估计负载','Estimated load'],cycles:['循环次数','Cycles'],edgePercent:['占最短脉宽 (%)','% of shortest pulse']
  });
  const label=key=>late.tr(...LABELS[key]);
  const PMU_VOLTAGE_RANGES=Object.freeze(['10','40']);
  function pmuVoltageRangeOptions(){
   return PMU_VOLTAGE_RANGES.map(value=>({value,label:value+' V'}));
  }
  // A waveform measures on one fixed range. Offline the instrument's ranges are unknown, so only the saved one
  // is listed (R-20261212-005); with a verified port the ranges it offers on this voltage range are listed.
  function pmuCurrentRangeOptions(config,port){
   const {tr,formatSi}=late,{hardware}=app;
   const range=Number(config?.rangeV),selected=config?.currentRangeA;
   const options=[{value:'',label:tr('选择量程','Select range')}];
   if(![10,40].includes(range))return options;
   const ranges=port?.pmuVerified?hardware.getPmuCurrentRanges(range,port.withRpm):[];
   for(const value of ranges)options.push({value:selected&&Number(selected)===value?String(selected):String(value),label:formatSi(value,'A')});
   if(selected&&!options.some(option=>option.value===String(selected)))options.push({value:String(selected),label:formatSi(selected,'A')});
   return options;
  }
  // One load chooser everywhere: the usual loads, or a custom value in ohms.
  function pmuLoad(host,value,onCommit,rerender,customField,key){
   return late.pmuLoadChooser(host,label('load'),value,onCommit,rerender,customField,key);
  }
  // Shown percentages keep four significant digits: 0.16666667 reads 0.1667.
  function percentText(value){
   const number=Number(value);
   if(value===''||value==null||!Number.isFinite(number))return String(value??'');
   return String(Number(number.toPrecision(4)));
  }
  // R-20261212-008: the − and + at the end of a table row are the DC segment's pair (Core row buttons):
  // − removes this row, + inserts a row after it. Tables have no "add" button under them.
  function rowActions(row,{id,removeTitle,addTitle,canRemove=true,canAdd=true,onRemove,onAdd}){
   const actions=late.dcLayout(row,'dkts-dc-segment-actions dkts-row-actions');
   // R-20261213-001 item 3: each button sits in its own cell, so a disabled one can be dimmed: Core draws the
   // row buttons at full opacity even when disabled.
   const button=(kind,title,enabled,onInvoke)=>{
    const cell=late.dcLayout(actions,'dkts-row-action-cell');
    const element=app.units.action.create(cell,{id:id+'-'+kind,label:'',title,variant:'secondary',direct:true,
     enabled:Boolean(enabled&&onInvoke),onInvoke}).element;
    ctx.ui.parts.markRowButton(element,kind);
    element?.setAttribute?.('data-dkts-segment-icon',kind==='add'?'plus':'minus');
    element?.setAttribute?.('aria-label',title);
    return element;
   };
   button('remove',removeTitle,canRemove,onRemove);
   button('add',addTitle,canAdd,onAdd);
   return actions;
  }
  // R-20261212-008: scientific notation is shown with a capital E (1E+7); input still accepts 1e7.
  function scientificText(value){
   return String(value??'').replace(/(\d)e([+-]?\d)/g,'$1E$2');
  }
  Object.assign(app,{controls4200:Object.freeze({LABELS,label,pmuVoltageRangeOptions,
   pmuCurrentRangeOptions,pmuLoad,percentText,rowActions,scientificText})});
 }
 window.DKDSPluginModules.define('com.dkts.keithley-4200','controlsPanel',Object.freeze({attach}),{replace:true});
})();

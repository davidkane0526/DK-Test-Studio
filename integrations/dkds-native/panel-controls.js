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
  // Shared −/+ geometry belongs to the Layout Unit. Keep identity rather than row: the latter
  // writes a fixed gap that would override the 4200 editor's 560 px container breakpoint.
  function segmentLayout(parent,className,geometry={}){
   const node=app.units.layout.create(parent,{variant:'identity',className,
    geometry:{display:'flex',alignItems:'center',...geometry}});
   // Older hosts with the same Unit version clear align-items with place-items.
   // Only opt those nodes into the compatibility rule, never override the Unit.
   if(node.style?.alignItems==='')node.dataset.dktsLegacySegmentAlign='';
   return node;
  }
  function segmentPair(row,{remove,add,cells=false}){
   const actions=segmentLayout(row,cells?'dkts-dc-segment-actions dkts-row-actions':'dkts-dc-segment-actions',
    {minWidth:'0',...(cells?{}:{justifyContent:'center'})});
   const button=(kind,{id,title,ariaLabel=title,enabled,onInvoke})=>{
    // R-20261213-001: timing rows dim each disabled button via its cell; sweeps have no cells.
    const host=cells?segmentLayout(actions,'dkts-row-action-cell'):actions;
    const element=app.units.action.create(host,{id,label:'',title,variant:'secondary',direct:true,enabled,onInvoke}).element;
    ctx.ui.parts.markRowButton(element,kind);
    // Unit stage 3: the −/+ glyph is centred by public Layout geometry, not by plugin CSS on the Core button.
    if(element)app.units.layout.apply(element,{variant:'identity',geometry:{placeItems:'center'}});
    element?.setAttribute?.('data-dkts-segment-icon',kind==='add'?'plus':'minus');
    element?.setAttribute?.('aria-label',ariaLabel);
   };
   button('remove',remove);
   button('add',add);
   return actions;
  }
  // R-20261212-008: − removes this row, + inserts one immediately after it.
  function rowActions(row,{id,removeTitle,addTitle,canRemove=true,canAdd=true,onRemove,onAdd}){
   return segmentPair(row,{cells:true,
    remove:{id:id+'-remove',title:removeTitle,enabled:Boolean(canRemove&&onRemove),onInvoke:onRemove},
    add:{id:id+'-add',title:addTitle,enabled:Boolean(canAdd&&onAdd),onInvoke:onAdd}});
  }
  // R-20261212-008: scientific notation is shown with a capital E (1E+7); input still accepts 1e7.
  function scientificText(value){
   return String(value??'').replace(/(\d)e([+-]?\d)/g,'$1E$2');
  }
  Object.assign(app,{controls4200:Object.freeze({LABELS,label,pmuVoltageRangeOptions,
   pmuCurrentRangeOptions,pmuLoad,percentText,segmentPair,rowActions,scientificText})});
 }
 window.DKDSPluginModules.define('com.dkts.keithley-4200','controlsPanel',Object.freeze({attach}),{replace:true});
})();

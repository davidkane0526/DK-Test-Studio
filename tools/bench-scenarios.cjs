'use strict';
// Bench scenarios for tools/bench-kxci.cjs. All levels stay at or below 1 V and
// 1 mA compliance so they are safe on an open fixture.
module.exports=function scenarios(model){
 const base=()=>model.validate(model.initial());
 const dcPage=edit=>()=>{const state=base(),page=state.pages.find(p=>p.kind==='dc');page.dc.terminals.D.limitI='0.001';page.dc.terminals.G.limitI='0.001';edit?.(page);return page;};
 const timePage=edit=>()=>{const state=model.add(base(),'time'),page=state.pages.at(-1);page.timing.reference='GND';edit?.(page);return page;};
 const seg=(page,key)=>page.dc.terminals[key].segments[0];
 return [
  {name:'dc-optimized-step',page:dcPage()},
  {name:'dc-pointbypoint-step',page:dcPage(p=>{p.dc.preset='point-by-point';})},
  {name:'dc-optimized-points',page:dcPage(p=>{Object.assign(seg(p,'D'),{method:'points',start:'0',stop:'1',points:'6'});})},
  {name:'dc-optimized-log',page:dcPage(p=>{Object.assign(seg(p,'D'),{method:'log',start:'0.01',stop:'1',points:'5'});})},
  {name:'dc-optimized-list',page:dcPage(p=>{Object.assign(seg(p,'D'),{method:'list',list:'0, 0.5, 0.2, 1'});})},
  {name:'dc-optimized-forward-reverse',page:dcPage(p=>{p.dc.strategy.direction='forward-reverse';})},
  {name:'dc-optimized-gate-constant-0.5',page:dcPage(p=>{Object.assign(seg(p,'G'),{method:'constant',value:'0.5'});})},
  {name:'dc-optimized-psweep-gate',page:dcPage(p=>{p.dc.terminals.G.role='P';Object.assign(seg(p,'G'),{method:'step',start:'0',stop:'1',step:'0.5'});})},
  {name:'dc-optimized-generator-gate',page:dcPage(p=>{Object.assign(seg(p,'G'),{method:'generator',formula:'getx()/2'});})},
  // Goes through model.editDc like the UI, which references current sources to GND.
  {name:'dc-optimized-current-source',page:()=>{let state=base();const page=state.pages.find(p=>p.kind==='dc');state.activeId=page.id;const dc=JSON.parse(JSON.stringify(page.dc));dc.terminals.D.mode='current';dc.terminals.D.limitV='1';dc.terminals.G.limitI='0.001';Object.assign(dc.terminals.D.segments[0],{method:'step',start:'0',stop:'1e-9',step:'2e-10'});state=model.editDc(state,dc);return state.pages.find(p=>p.id===page.id);}},
  {name:'dc-optimized-reverse-polarity',page:dcPage(p=>{Object.assign(seg(p,'D'),{method:'step',start:'0',stop:'-1',step:'-0.2'});})},
  {name:'time-fixed',page:timePage(p=>{p.timing.mode='native-fixed';p.timing.segments[0].durationS='1';p.timing.segments[0].bias.D='0.1';Object.assign(p.timing.events[0],{startS:'0.1',intervalS:'0.1',averageS:'0.02',points:'5'});})},
  {name:'time-fixed-gate-bias',page:timePage(p=>{p.timing.mode='native-fixed';p.timing.segments[0].bias.D='0.1';p.timing.segments[0].bias.G='0.5';Object.assign(p.timing.events[0],{points:'5'});})},
  {name:'time-list',page:timePage(p=>{p.timing.mode='native-list';p.timing.segments=[{durationS:'0.5',listPoints:'3',bias:{S:'0',D:'0.1',G:'0',B:'0'},currentBias:{S:'0',D:'0',G:'0',B:'0'}},{durationS:'0.5',listPoints:'3',bias:{S:'0',D:'0.3',G:'0',B:'0'},currentBias:{S:'0',D:'0',G:'0',B:'0'}}];})},
  {name:'time-fixed-current-source',page:timePage(p=>{p.timing.mode='native-fixed';p.timing.sourceModes.D='current';p.timing.voltageLimitsV.D='1';p.timing.segments[0].currentBias.D='1e-9';Object.assign(p.timing.events[0],{quantity:'Voltage',points:'5'});})},
  {name:'dc-pointbypoint-no-gate',page:dcPage(p=>{p.dc.preset='point-by-point';p.terminals.find(t=>t.logical==='G').resource='None';})},
  {name:'dc-optimized-current-source-refgnd',page:dcPage(p=>{p.dc.terminals.D.mode='current';p.dc.terminals.D.ref='GND';p.dc.terminals.D.limitV='1';Object.assign(seg(p,'D'),{method:'step',start:'0',stop:'1e-9',step:'2e-10'});})},
  {name:'time-fixed-current-zero',page:timePage(p=>{p.timing.mode='native-fixed';p.timing.sourceModes.D='current';p.timing.voltageLimitsV.D='1';p.timing.segments[0].currentBias.D='0';Object.assign(p.timing.events[0],{quantity:'Voltage',points:'5'});})},
  {name:'time-pmu-bias-steps-D',page:timePage(p=>{p.terminals.find(t=>t.logical==='D').resource='PMU1-1';p.timing.mode=model.TIME_PMU_MODE;p.timing.pmu=p.timing.pmu||model.defaultPmuTimeSettings?.()||null;p.timing.pmu.loadOhms='1e6';p.timing.pmu.currentRangeA='1e-5';})},
  {name:'retention',page:()=>{const state=model.add(base(),'retention'),page=state.pages.at(-1);Object.assign(page.timing,{readV:'0.1',firstS:'0.2',lastS:'2',points:'4',spacing:'log',complianceA:'0.001'});return page;}}
 ];
};

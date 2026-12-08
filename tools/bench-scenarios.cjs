'use strict';
// Bench scenarios for tools/bench-kxci.cjs. All levels stay at or below 1 V and
// 1 mA compliance so they are safe on an open fixture.
module.exports=function scenarios(model){
 const base=()=>model.validate(model.initial());
 const dcPage=edit=>()=>{const state=base(),page=state.pages.find(p=>p.kind==='dc');page.dc.terminals.D.limitI='0.001';page.dc.terminals.G.limitI='0.001';edit?.(page);return page;};
 const timePage=edit=>()=>{const state=model.add(base(),'time'),page=state.pages.at(-1);page.timing.reference='GND';edit?.(page);return page;};
 const seg=(page,key)=>page.dc.terminals[key].segments[0];
 // PMU Pulse I–V on D through RPM PMU1-1 (open fixture, 1 MΩ load estimate, fixed 10 µA).
 // Dual PMU: D on PMU1-2 (RPM1-2 on SMU2), G on PMU1-1 (RPM1-1 on SMU1); measured 2026-12-08.
 const dualPage=(role,edit)=>()=>{const state=model.add(base(),'pulse'),p=state.pages.at(-1);
  p.terminals.find(t=>t.logical==='D').resource='PMU1-2';p.terminals.find(t=>t.logical==='G').resource='PMU1-1';
  Object.assign(p.timing,{channel:'2',loadOhms:'1000000',currentRangeA:'1e-5',rangePolicy:'fixed',start:'0.1',stop:'0.5',step:'0.2'});
  const g=model.pulseCompanion(p.timing,'G',role);Object.assign(g,{channel:'1',currentRangeA:'1e-5'});
  if(role==='condition')g.conditionV='0.5';else Object.assign(g,{start:'0',stop:'0.5',step:'0.5'});
  p.timing.secondary=g;edit?.(p);return p;};
 const pulsePage=(type,edit)=>()=>{let state=model.add(base(),'pulse');const page=state.pages.at(-1);state.activeId=page.id;
  if(type!=='pulse')state=model.setIvType(state,type);
  const p=state.pages.find(x=>x.id===page.id);p.terminals.find(t=>t.logical==='D').resource='PMU1-1';
  Object.assign(p.timing,{loadOhms:'1000000',currentRangeA:'1e-5',rangePolicy:'fixed'});edit?.(p);return p;};
 // R-20261207-009 time bias by segment duration (DKTSsmu/Smutimed). Open fixture,
 // 1 mA compliance (fixed 1 mA range). segs: [durationS, D level, G level].
 const timedPage=(segs,edit)=>timePage(p=>{
  const t=p.timing;t.mode=model.SMU_TIMED_MODE;t.sampleStepS='0.01';t.cycles='1';t.integrationPreset='instrument';
  for(const term of p.terminals)if(term.logical!=='B')term.compliance='0.001';
  t.segments=segs.map(([durationS,D,G='0'])=>({durationS,bias:{S:'0',D,G,B:'0'},currentBias:{S:'0',D:'0',G:'0',B:'0'}}));
  t.events=[{terminal:'D',quantity:'Current',startS:'0',intervalS:'0.1',averageS:'0.02',points:'1'}];
  edit?.(p);});
 const signal=(terminal,quantity)=>({terminal,quantity,startS:'0',intervalS:'0.1',averageS:'0.02',points:'1'});
 const only=(p,...ports)=>{for(const term of p.terminals)if(!ports.includes(term.logical)&&term.logical!=='S'&&term.logical!=='B')term.resource='None';};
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
  // --- R-20261207-009 bench list: segment widths, readings and limits ---
  // 0.015 s needs the short settling delay (0.1); 0.02 s uses the normal one: compare read time and noise.
  ...['0.015','0.02','0.05','0.1'].map(w=>({name:'timed-pulse-'+w+'-D',page:timedPage([['0.1','0'],[w,'0.5'],['0.1','0']],p=>only(p,'D'))})),
  {name:'timed-pulse-0.02-D-smu3',page:timedPage([['0.1','0'],['0.02','0.5'],['0.1','0']],p=>{only(p,'D');p.terminals.find(t=>t.logical==='D').resource='SMU3';})},
  {name:'timed-pulse-0.05-D-gate-bias',page:timedPage([['0.1','0','0.5'],['0.05','0.5','0.5'],['0.1','0','0.5']],p=>{p.timing.events=[signal('D','Current'),signal('G','Current')];})},
  {name:'timed-cycles-5',page:timedPage([['0.03','0.5'],['0.03','0']],p=>{only(p,'D');p.timing.cycles='5';})},
  {name:'timed-current-and-voltage',page:timedPage([['0.05','0'],['0.05','0.3']],p=>{only(p,'D');p.timing.events=[signal('D','Current'),signal('D','Voltage')];})},
  {name:'timed-long-auto-plc',page:timedPage([['1','0.1'],['1','0.3']],p=>{only(p,'D');p.timing.sampleStepS='0.2';})},
  ...['short','medium'].map(preset=>({name:'timed-fixed-plc-'+preset,page:timedPage([['0.5','0.1'],['0.5','0.3']],p=>{only(p,'D');p.timing.integrationPreset=preset;p.timing.sampleStepS='0.1';})})),
  {name:'timed-current-source',page:timedPage([['0.1','0'],['0.1','0']],p=>{only(p,'D');const t=p.timing;t.sourceModes.D='current';t.voltageLimitsV.D='1';t.segments[1].currentBias.D='1e-9';t.events=[signal('D','Voltage')];})},
  {name:'timed-64-segments',page:timedPage(Array.from({length:64},(_,i)=>['0.025',i%2?'0.2':'0']),p=>only(p,'D'))},
  {name:'timed-4096-readings',page:timedPage([['0.02','0'],['0.02','0.2']],p=>{only(p,'D');p.timing.cycles='2048';})},
  // Reading time per fixed current range (compliance sets the range). The sampling interval picks the
  // integration: 12 ms → 0.01 PLC, 21 ms → 0.1 PLC, 100 ms → 1 PLC (auto setting).
  ...[['SMU1','1e-10'],['SMU1','1e-9'],['SMU1','1e-7'],['SMU1','1e-5'],['SMU3','1e-7']].flatMap(([smu,limit])=>
   [['0.012','0.01'],['0.021','0.1'],['0.1','1']].map(([step,plc])=>({name:'timed-range-'+smu+'-'+limit+'-plc'+plc,
    page:timedPage([['0.3','0'],['0.3','0.5'],['0.3','0']],p=>{only(p,'D');p.terminals.find(t=>t.logical==='D').resource=smu;
     p.terminals.find(t=>t.logical==='D').compliance=limit;p.timing.sampleStepS=step;})}))),
  // Second pass (2026-12-08): ranges not covered above, 0.01 and 1 PLC; long segments for the lowest ranges.
  ...[['SMU1','1e-12'],['SMU1','1e-11'],['SMU1','1e-8'],['SMU1','1e-6'],['SMU3','1e-6'],['SMU3','1e-5'],['SMU3','1e-3']].flatMap(([smu,limit])=>
   [['0.012','0.01'],['0.1','1']].map(([step,plc])=>({name:'timed-range2-'+smu+'-'+limit+'-plc'+plc,
    page:timedPage(Number(limit)<1e-10?[['2','0'],['2','0.5'],['2','0']]:[['0.3','0'],['0.3','0.5'],['0.3','0']],p=>{only(p,'D');p.terminals.find(t=>t.logical==='D').resource=smu;
     p.terminals.find(t=>t.logical==='D').compliance=limit;p.timing.sampleStepS=step;})}))),
  // Short settling (delay factor 0.1) on low ranges.
  ...['1e-10','1e-8'].map(limit=>({name:'timed-min2-0.012-'+limit,
   page:timedPage([['0.6','0'],['0.012','0.5'],['0.6','0']],p=>{only(p,'D');p.terminals.find(t=>t.logical==='D').compliance=limit;})})),
  // Calibrated minimum segments (D only): 16 ms normal settling, 12 ms short settling.
  ...[['0.016','1e-3'],['0.012','1e-3'],['0.016','1e-9'],['0.012','1e-9']].map(([w,limit])=>({name:'timed-min-'+w+'-'+limit,
   page:timedPage([['0.1','0'],[w,'0.5'],['0.1','0'],[w,'0.5'],['0.1','0']],p=>{only(p,'D');p.terminals.find(t=>t.logical==='D').compliance=limit;})})),
  {name:'stop-timed-midrun',stopAfterMs:4000,page:timedPage([['10','0.1']],p=>{only(p,'D');p.timing.sampleStepS='0.5';})},
  {name:'time-fixed-current-source',page:timePage(p=>{p.timing.mode='native-fixed';p.timing.sourceModes.D='current';p.timing.voltageLimitsV.D='1';p.timing.segments[0].currentBias.D='1e-9';Object.assign(p.timing.events[0],{quantity:'Voltage',points:'5'});})},
  {name:'dc-pointbypoint-no-gate',page:dcPage(p=>{p.dc.preset='point-by-point';p.terminals.find(t=>t.logical==='G').resource='None';})},
  {name:'dc-optimized-current-source-refgnd',page:dcPage(p=>{p.dc.terminals.D.mode='current';p.dc.terminals.D.ref='GND';p.dc.terminals.D.limitV='1';Object.assign(seg(p,'D'),{method:'step',start:'0',stop:'1e-9',step:'2e-10'});})},
  {name:'time-fixed-current-zero',page:timePage(p=>{p.timing.mode='native-fixed';p.timing.sourceModes.D='current';p.timing.voltageLimitsV.D='1';p.timing.segments[0].currentBias.D='0';Object.assign(p.timing.events[0],{quantity:'Voltage',points:'5'});})},
  {name:'time-pmu-bias-steps-D',page:timePage(p=>{p.terminals.find(t=>t.logical==='D').resource='PMU1-1';p.timing.mode=model.TIME_PMU_MODE;p.timing.pmu=p.timing.pmu||model.defaultPmuTimeSettings?.()||null;p.timing.pmu.loadOhms='1e6';p.timing.pmu.currentRangeA='1e-5';})},
  {name:'pulse-pmu-spot-amplitude',page:pulsePage('pulse',p=>Object.assign(p.timing,{start:'0.1',stop:'0.5',step:'0.1'}))},
  {name:'pulse-pmu-spot-base',page:pulsePage('pulse',p=>Object.assign(p.timing,{sweep:'base',basePeakV:'0.5',start:'0',stop:'0.2',step:'0.1'}))},
  {name:'pulse-pmu-waveform-single',page:pulsePage('pulse',p=>Object.assign(p.timing,{mode:'waveform',start:'0.5',stop:'0.5',step:'0'}))},
  {name:'pulse-pmu-sequence',page:pulsePage('pulse-sequence')},
  {name:'stop-pmu-spot-midrun',stopAfterMs:6000,page:pulsePage('pulse',p=>Object.assign(p.timing,{start:'0.1',stop:'0.5',step:'0.1',pulseCount:'200',rateHz:'200000',periodUs:'10000'}))},
  {name:'stop-pmu-then-dc',page:dcPage()},
  {name:'stop-time-fixed-midrun',stopAfterMs:7000,page:timePage(p=>{p.timing.mode='native-fixed';p.timing.segments[0].durationS='6';p.timing.segments[0].bias.D='0.1';Object.assign(p.timing.events[0],{startS:'0.1',intervalS:'0.1',averageS:'0.02',points:'50'});})},
  {name:'stop-time-then-dc',page:dcPage()},
  {name:'pulse-smu-sweep-D',page:()=>{let state=model.add(base(),'pulse');const page=state.pages.at(-1);state.activeId=page.id;state=model.setIvType(state,'pulse-smu');const p=state.pages.find(x=>x.id===page.id);p.timing.smu={...(p.timing.smu||model.SMU_PULSE_DEFAULTS),start:'0.1',stop:'0.5',step:'0.1',drainLimitA:'0.001'};return p;}},
  // KULT DKTSsmu on the 4200A: drain on SMU3 (no RPM), so the run goes through EX DKTSsmu, not the PMU.
  {name:'pulse-smu-kult-smu3',page:()=>{let state=model.add(base(),'pulse');const page=state.pages.at(-1);state.activeId=page.id;state=model.setIvType(state,'pulse-smu');const p=state.pages.find(x=>x.id===page.id);p.terminals.find(t=>t.logical==='D').resource='SMU3';p.terminals.find(t=>t.logical==='G').resource='None';p.timing.smu={...(p.timing.smu||model.SMU_PULSE_DEFAULTS),start:'0.1',stop:'0.5',step:'0.1',drainLimitA:'0.001'};return p;}},
  {name:'pulse-smu-kult-list-smu3',page:()=>{let state=model.add(base(),'pulse');const page=state.pages.at(-1);state.activeId=page.id;state=model.setIvType(state,'pulse-smu');const p=state.pages.find(x=>x.id===page.id);p.terminals.find(t=>t.logical==='D').resource='SMU3';p.terminals.find(t=>t.logical==='G').resource='None';p.timing.smu={...(p.timing.smu||model.SMU_PULSE_DEFAULTS),start:'0.1',stop:'0.3',step:'0.1',segments:[{start:'0.5',stop:'1',step:'0.25'}],drainLimitA:'0.001'};return p;}},
  {name:'pulse-smu-kult-gate-smu4',page:()=>{let state=model.add(base(),'pulse');const page=state.pages.at(-1);state.activeId=page.id;state=model.setIvType(state,'pulse-smu');const p=state.pages.find(x=>x.id===page.id);p.terminals.find(t=>t.logical==='D').resource='SMU3';p.terminals.find(t=>t.logical==='G').resource='SMU4';p.timing.smu={...(p.timing.smu||model.SMU_PULSE_DEFAULTS),start:'0.1',stop:'0.5',step:'0.2',gateRole:'condition',gateV:'0.5',gateLimitA:'0.001',drainLimitA:'0.001'};return p;}},
  {name:'dual-pmu-condition',page:dualPage('condition')},
  {name:'dual-pmu-psweep',page:dualPage('psweep')},
  {name:'dual-pmu-waveform-condition',page:dualPage('condition',p=>{Object.assign(p.timing,{mode:'waveform',start:'0.5',stop:'0.5',step:'0'});Object.assign(p.timing.secondary,{start:'0.5',stop:'0.5'});})},
  // Built-in templates exactly as created from the navigation library.
  {name:'template-transfer',page:()=>model.add(base(),'transfer').pages.at(-1)},
  {name:'template-output',page:()=>model.add(base(),'output').pages.at(-1)},
  {name:'template-time-default',page:()=>model.add(base(),'time').pages.at(-1)},
  {name:'template-retention-default',page:()=>model.add(base(),'retention').pages.at(-1)},
  // P1-01: preamp SMU1 (drain) limited auto down to the lowest documented ranges.
  {name:'dc-limited-auto-1pA',page:dcPage(p=>{p.dc.terminals.D.minimumRangeA='1e-12';})},
  {name:'dc-limited-auto-10pA',page:dcPage(p=>{p.dc.terminals.D.minimumRangeA='1e-11';})},
  {name:'dc-limited-auto-1uA',page:dcPage(p=>{p.dc.terminals.D.minimumRangeA='1e-6';})},
  // Point-by-point (KXCI user mode) on SMU3/SMU4, which have no RPM.
  {name:'dc-pointbypoint-smu34',page:dcPage(p=>{p.dc.preset='point-by-point';p.terminals.find(t=>t.logical==='D').resource='SMU3';p.terminals.find(t=>t.logical==='G').resource='SMU4';})},
  {name:'dc-pointbypoint-smu34-psweep',page:dcPage(p=>{p.dc.preset='point-by-point';p.terminals.find(t=>t.logical==='D').resource='SMU3';p.terminals.find(t=>t.logical==='G').resource='SMU4';p.dc.terminals.G.role='P';Object.assign(seg(p,'G'),{method:'step',start:'0',stop:'1',step:'0.5'});})},
  {name:'dc-pointbypoint-smu34-fixed-1uA',page:dcPage(p=>{p.dc.preset='point-by-point';p.terminals.find(t=>t.logical==='D').resource='SMU3';p.terminals.find(t=>t.logical==='G').resource='SMU4';seg(p,'D').range='1e-6';p.dc.terminals.D.limitI='1e-6';})},
  // Point-by-point through RPMs (SMU1/SMU2), stopped mid-run: RPMs must return to PMU.
  {name:'stop-pointbypoint-rpm-midrun',stopAfterMs:14000,page:dcPage(p=>{p.dc.preset='point-by-point';})},
  {name:'stop-pointbypoint-rpm-then-pmu',page:pulsePage('pulse',p=>Object.assign(p.timing,{start:'0.1',stop:'0.5',step:'0.1'}))},
  // P1-04: independent events (own start/interval/readings) on one hardware clock.
  {name:'time-events-independent',page:timePage(p=>{p.timing.mode='native-fixed';p.timing.segments[0].bias.D='0.1';p.timing.segments[0].bias.G='0.2';p.timing.events=[{terminal:'D',quantity:'Current',startS:'0.1',intervalS:'0.1',averageS:'0.02',points:'5'},{terminal:'G',quantity:'Current',startS:'0.2',intervalS:'0.3',averageS:'0.02',points:'3'},{terminal:'D',quantity:'Voltage',startS:'0.5',intervalS:'0.2',averageS:'0.02',points:'2'}];})},
  {name:'time-events-independent-cycles',page:timePage(p=>{p.timing.mode='native-fixed';p.timing.cycles='2';p.timing.segments[0].bias.D='0.1';p.timing.events=[{terminal:'D',quantity:'Current',startS:'0',intervalS:'0.05',averageS:'0.02',points:'6'},{terminal:'G',quantity:'Current',startS:'0.1',intervalS:'0.1',averageS:'0.02',points:'2'}];})},
  // P1-03: SMU3/SMU4 (no RPM) hold a fixed bias while the PMU pulses.
  {name:'mixed-pmu-smu34-bias',page:pulsePage('pulse',p=>{((p,map)=>{for(const [k,res,v] of map){const t=p.terminals.find(t=>t.logical===k);Object.assign(t,{resource:res,bias:v,compliance:'0.001'});}})(p,[['S','SMU3','0.5'],['B','SMU4','0.3']]);Object.assign(p.timing,{start:'0.1',stop:'0.5',step:'0.2'});})},
  {name:'mixed-pmu-waveform-smu3-bias',page:pulsePage('pulse',p=>{((p,map)=>{for(const [k,res,v] of map){const t=p.terminals.find(t=>t.logical===k);Object.assign(t,{resource:res,bias:v,compliance:'0.001'});}})(p,[['S','SMU3','-0.5']]);Object.assign(p.timing,{mode:'waveform',start:'0.5',stop:'0.5',step:'0'});})},
  {name:'mixed-dual-pmu-smu3-bias',page:dualPage('condition',p=>{((p,map)=>{for(const [k,res,v] of map){const t=p.terminals.find(t=>t.logical===k);Object.assign(t,{resource:res,bias:v,compliance:'0.001'});}})(p,[['S','SMU3','0.5']]);})},
  {name:'mixed-pmu-rpm-smu-bias-blocked',page:pulsePage('pulse',p=>{((p,map)=>{for(const [k,res,v] of map){const t=p.terminals.find(t=>t.logical===k);Object.assign(t,{resource:res,bias:v,compliance:'0.001'});}})(p,[['G','SMU1','0.5']]);})},
  {name:'mixed-then-dc',page:dcPage()},
  {name:'retention',page:()=>{const state=model.add(base(),'retention'),page=state.pages.at(-1);Object.assign(page.timing,{readV:'0.1',firstS:'0.2',lastS:'2',points:'4',spacing:'log',complianceA:'0.001'});return page;}}
 ];
};

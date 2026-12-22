'use strict';
// R-20261211-020: the segment table is one row per level, with edges added by themselves; routines can be deleted.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),path=require('path');
const dir=path.join(__dirname,'../integrations/dkds-native/');
const modules=new Map(),window={DKDSPluginModules:{define:(o,n,v)=>modules.set(n,v),require:(o,n)=>modules.get(n)}};
for(const f of ['hardware-capabilities.js','measurement-plan.js','model.js','measurement-runtime.js'])vm.runInNewContext(fs.readFileSync(dir+f,'utf8'),{window,console,globalThis:{}});
const m=modules.get('model');
const J=x=>JSON.parse(JSON.stringify(x));

test('a ramp and the hold after it read as one level row',()=>{
 const pund=m.pundArb({});
 const rows=m.arbLevelRows(pund);
 // wait, then P, U, N, D each as: up (edge+top), back to 0 (edge+wait)
 assert.equal(rows.length,9);
 assert.deepEqual(J(rows.map(r=>[r.level,r.edgeUs,r.holdUs,r.measure])).slice(0,3),[['0','','10','all'],['3','10','10','all'],['0','10','10','all']]);
 // Round trip keeps the segments.
 assert.equal(JSON.stringify(m.arbFromLevelRows(rows,'0')),JSON.stringify(pund.segments));
});

test('edges come and go with the level, and the flat top is measured by default',()=>{
 const rows=[{level:'0',holdUs:'10',measure:'off'},{level:'1',holdUs:'500',measure:'top'},{level:'1',holdUs:'20',measure:'top'}];
 const seg=J(m.arbFromLevelRows(rows,'0'));
 assert.deepEqual(seg.map(s=>[s.startV,s.stopV,s.durationUs,s.measure]),[['0','0','10',false],['0','1','0.5',false],['1','1','500',true],['1','1','20',true]]);
 assert.equal(seg[2].measureStopUs,'500');
 assert.equal(m.autoEdgeUs('10'),'1');
 assert.equal(m.autoEdgeUs('50000'),'100');
 // Setting a row back to the previous level drops its edge.
 const flat=J(m.arbFromLevelRows([{level:'0',holdUs:'10'},{level:'0',edgeUs:'5',holdUs:'10'}],'0'));
 assert.equal(flat.length,2);
 // A ramp-only row (triangle) measures the ramp.
 const tri=J(m.arbFromLevelRows([{level:'2',edgeUs:'100',holdUs:'',measure:'top'}],'0'));
 assert.deepEqual(tri.map(s=>[s.durationUs,s.measure]),[['100',true]]);
});

test('a routine can be deleted, but not the last one',()=>{
 let s=m.initial();
 s=m.addRoutine(s);
 const second=s.routines.at(-1).id;
 s=m.add(s,'transfer');
 const before=s.pages.length;
 const after=m.removeRoutine(s,second);
 assert.equal(after.routines.length,s.routines.length-1);
 assert.ok(after.pages.length<before);
 assert.ok(after.routines.some(r=>r.id===after.activeRoutineId));
 assert.throws(()=>m.removeRoutine(m.initial(),m.initial().routines[0].id));
});

test('either channel can introduce an edge, with the same timing on both outputs',()=>{
 const main={segments:m.arbFromLevelRows([{level:'0',holdUs:'10'},{level:'0',holdUs:'8'}],'0')};
 const paired=m.arbFromLevelRows([{level:'0',partnerLevel:'2',edgeUs:'10',holdUs:'8'}],'0','0');
 const other={segments:paired.map(segment=>({...segment,startV:segment.partnerStartV,stopV:segment.partnerStopV}))};
 const rows=m.arbLevelRows(main,other);
 assert.equal(rows.length,1);
 assert.equal(rows[0].partnerLevel,'2');
 assert.deepEqual(J(paired.map(row=>[row.startV,row.stopV,row.partnerStartV,row.partnerStopV,row.durationUs])),
  [['0','0','0','2','10'],['0','0','2','2','8']]);
});

test('a voltage formula resolves segment endpoints, retaining independent settings for switching back',()=>{
 const settings=m.pundTiming();
 const main=settings.arb;
 const partner={terminal:'G',rangeV:'10',voltageFormula:'0.5*getx()',arb:{blocks:[{loops:main.loops,
  segments:main.segments.map(segment=>({...segment,startV:'0',stopV:'0'}))}]}};
 const form={...settings,arbPartner:partner};
 const compiled=m.resolveTimingVoltages(form).arbPartner.arb.blocks[0].segments;
 assert.deepEqual(J(compiled.map(row=>[Number(row.startV),Number(row.stopV)])),
  J(main.segments.map(row=>[Number(row.startV)/2,Number(row.stopV)/2])));
 assert.equal(partner.arb.blocks[0].segments[1].stopV,'0');
 assert.equal(m.resolveTimingVoltages({...form,arbPartner:{...partner,voltageFormula:''}}).arbPartner.arb,partner.arb);
 assert.throws(()=>m.resolveTimingVoltages({...form,arbPartner:{...partner,voltageFormula:'getx()/0'}}),
  error=>error.field==='arbPartner.voltageFormula');
});

test('a time bias relation adjusts the companion hold voltage before expanding paired edges',()=>{
 const values=m.defaultPmuTimeSettings();
 const independent=values.biasSteps.segments.map(segment=>({...segment,partnerBiasV:'0.3'}));
 const settings={...values,biasSteps:{...values.biasSteps,segments:independent},
  biasPartner:{terminal:'G',rangeV:'auto',loadOhms:'1000000',currentRangeA:'',voltageFormula:'2*getx()'}};
 const resolved=m.resolveTimingVoltages(settings);
 assert.deepEqual(J(resolved.biasSteps.segments.map(segment=>segment.partnerBiasV)),['0','2','0']);
 assert.ok(independent.every(segment=>segment.partnerBiasV==='0.3'));
 const summary=m.timedSummary('pulse',settings);
 assert.equal(summary.partner.peakV,2);
 assert.equal(summary.durationTicksExact,summary.partner.durationTicksExact);
});

test('SMU time bias uses the same mixed-unit result for planning and execution',()=>{
 const state=m.add(m.initial(),'time');
 const page=state.pages.find(row=>row.id===state.activeId);
 page.timing.mode=m.SMU_TIMED_MODE;
 page.timing.sourceModes.G='current';
 page.timing.voltageLimitsV.G='5';
 page.timing.biasRelations={G:{source:'D',formula:'0.001*getx()'}};
 page.timing.segments[0].durationS='1';
 page.timing.segments[0].bias.D='1';
 page.timing.segments[0].currentBias.G='0.0007';
 const keys=['D','G'],resolved=m.resolveTimeBias(page.timing,keys);
 assert.equal(resolved.segments[0].currentBias.G,'0.001');
 assert.equal(page.timing.segments[0].currentBias.G,'0.0007');
 const program=modules.get('measurementRuntime').pageToBasicProgram(page,m);
 assert.deepEqual(J(program.smuTimed.channels.find(channel=>channel.role==='gate').levels),[0.001]);
 assert.throws(()=>m.resolveTimeBias({...page.timing,biasRelations:{
  G:{source:'D',formula:'getx()'},D:{source:'G',formula:'getx()'}
 }},keys),error=>error.field.endsWith('.source'));
});

test('companion memory voltages reuse the primary timing and sampling windows',()=>{
 const settings={purpose:'prog-erase',readType:'resistance',vPlus:'2',vMinus:'-2',vRead:'0.1'};
 const primary=m.enduranceProgram(settings),gate=m.enduranceProgram(settings,{vPlus:'-0.8',vMinus:'0.2',vRead:'0.5'});
 const samples=program=>J(program.arb.blocks.map(block=>block.segments.map(({durationUs,measureStartUs,measureStopUs})=>
  [durationUs,measureStartUs,measureStopUs])));
 assert.deepEqual(samples(gate),samples(primary));
 assert.ok(gate.arb.blocks[0].segments.some(row=>row.measure&&row.stopV==='0.5'));
 assert.ok(gate.arb.blocks[0].segments.some(row=>row.stopV==='-0.8'));
});

test('the arbitrary waveform template owns the sequence-derived tests and opens a runnable plan',()=>{
 const category=m.testCategories(m.KINDS).find(row=>row.id==='arb');
 assert.deepEqual(J(category.kinds.map(kind=>kind.id)),['pund','pe-loop','endurance','prog-erase','pmu-smu-hybrid','pmu-smu-interleave','pmu-smu-corun']);
 const state=m.add(m.initial(),'arb');
 const page=state.pages.find(row=>row.id===state.activeId);
 assert.equal(page.kind,'pulse');
 assert.equal(page.timing.testMode,'sequence');
 assert.ok(m.timedSummary('pulse',page.timing).segments.length>=3);
});

test('pulse edge ratios preserve flat tops and reject unsupported transitions',()=>{
 const cap=modules.get('dkts-capabilities');
 assert.equal(cap.pulseEdgeUs('10'),0.01);
 const timing=m.pundTiming();
 const raw={...timing.pund,edgePercent:'0.1'};
 const withEdges=params=>({...timing,pund:params,arb:m.pundArb(params),rateHz:m.pundRateHz(params)});
 assert.throws(()=>m.timedSummary('pulse',withEdges(raw)),error=>error.field==='edgePercent'&&/增大/.test(error.message));
 const accepted=withEdges({...raw,edgePercent:'0.2'});
 assert.equal(m.pundParams(accepted.pund).riseUs,0.02);
 assert.equal(m.timedSummary('pulse',accepted).segments[1].durationTicks,2);
 assert.equal(m.timedSummary('pulse',accepted).segments[2].durationTicks,1000);
 assert.ok(m.pundMatches(accepted));
 assert.equal(timing.arb.segments[1].durationUs,'10','saved fixed edges stay fixed without an explicit percentage');
});

test('endurance derives phase edges without multiplying cycles in the waveform definition',()=>{
 const raw={readMode:'continuous',readType:'pund',cycles:'1000',readCount:'2',widthUs:'80',widthMinusUs:'40',edgePercent:'0.1'};
 const program=m.enduranceProgram(raw),stress=program.arb.blocks.find(block=>Number(block.loops)>1);
 assert.equal(stress.loops,'998');
 assert.equal(stress.segments.length,8);
 assert.equal(stress.segments[0].durationUs,'0.08');
 assert.equal(stress.segments[4].durationUs,'0.04');
 const final=program.reads.at(-1);
 assert.equal(final.cycles,1000);
 assert.ok(Math.abs((final.windows[1].stopUs-final.windows[1].startUs)-40.08)<1e-8);
});

test('dual Pulse I–V timings are shared while channel voltage and measurement range remain separate',()=>{
 const state=m.add(m.initial(),'pulse'),values=state.pages.find(row=>row.id===state.activeId).timing;
 const primary={...values,widthUs:'90',delayUs:'3',windowTimeUs:'25',pulseCount:'2',currentRangeA:'0.01'};
 const secondary={...m.pulseCompanion(primary,'G','psweep'),widthUs:'500',delayUs:'80',windowTimeUs:'75',currentRangeA:'0.001',start:'2'};
 const settings=m.pulseSecondarySettings({...primary,secondary});
 assert.equal(settings.widthUs,'90');
 assert.equal(settings.delayUs,'3');
 assert.equal(settings.windowTimeUs,'25');
 assert.equal(settings.pulseCount,'2');
 assert.equal(settings.currentRangeA,'0.001');
 assert.equal(settings.start,'2');
});

test('automatic ARB edges use the shortest pulse and keep every entered total exactly',()=>{
 const seg=(startV,stopV,durationUs)=>({startV,stopV,durationUs,measure:false});
 const settings={...m.add(m.initial(),'arb').pages.at(-1).timing,arb:{
  loops:'1000',segments:[seg('0','1','1'),seg('1','1','8'),seg('1','0','1'),seg('0','0','3'),
   seg('0','-1','1'),seg('-1','-1','23'),seg('-1','0','1')]
 }};
 const original=J(settings.arb),fit=m.fitArbPulses(settings,'0.1');
 assert.equal(fit.percent,'0.2');
 assert.equal(fit.edgeUs,0.02);
 assert.deepEqual(J(fit.arb.blocks[0].segments.map(row=>Number(row.durationUs))),[0.02,9.96,0.02,3,0.02,24.96,0.02]);
 assert.deepEqual(J(settings.arb),original);
 const plan=m.timedSummary('pulse',{...settings,arb:fit.arb});
 assert.equal(plan.durationTicksExact,'3800000');
 assert.equal(plan.blocks[0].loops,1000);
 assert.throws(()=>m.fitArbPulses(settings,'60'),/总脉宽须容纳/);
});

test('automatic PUND and pulsed P–E keep total pulse widths and their original measurement semantics',()=>{
 const pund=m.add(m.initial(),'pund').pages.at(-1).timing;
 assert.equal(pund.pund.edgePercent,'0.2');
 assert.equal(pund.pund.widthUs,'10');
 const windows=m.pundWindows(pund.pund);
 assert.equal(windows[0].stopUs-windows[0].startUs,10);
 assert.ok(m.pundMatches(pund));
 assert.equal(m.timedSummary('pulse',pund).segments[2].durationTicks,996);
 const raw=m.pmuPresetEdges('peLoop',{...m.PE_PULSE_READ,writeUs:'125',readUs:'10'},pund,undefined,'0.1');
 const pe=m.peProgram(raw),rows=pe.arb.blocks[0].segments;
 const span=(from,to)=>rows.slice(from,to).reduce((time,row)=>time+Number(row.durationUs),0);
 assert.ok(Math.abs(span(1,4)-125)<1e-8);
 assert.ok(Math.abs(span(5,8)-10)<1e-8);
 assert.equal(rows[1].durationUs,rows[5].durationUs);
 assert.doesNotThrow(()=>m.timedSummary('pulse',{...pund,mode:'spot',rateHz:pe.rateHz,arb:pe.arb}));
});

test('automatic ARB sampling respects the intersection of channel and sequence budgets',()=>{
 const cap=modules.get('dkts-capabilities');
 const state=m.add(m.initial(),'arb'),settings=state.pages.at(-1).timing;
 const row=(durationUs,measure)=>({startV:'0',stopV:'0',durationUs,measure,measureStartUs:'0',measureStopUs:measure?durationUs:'0'});
 const main={loops:'2',segments:[row('1000',false),row('1000',true),row('1000',false)]};
 const peer={...main,segments:[row('1000',true),row('1000',true),row('1000',true)]};
 const paired={...settings,rateHz:'1e8',arb:{blocks:[main,main]},arbPartner:{
  terminal:'G',channel:'2',rangeV:'10',loadOhms:'1000000',currentRangeA:'0.01',mode:'waveform',arb:{blocks:[peer,peer]}
 }};
 assert.throws(()=>m.timedSummary('pulse',paired),error=>error.field==='rateHz');
 const rate=cap.suggestArbSampleRate(paired);
 assert.equal(rate,5405405);
 const checked=m.timedSummary('pulse',{...paired,rateHz:String(rate)});
 assert.ok(checked.partner.estimatedRecords<=65535);
 const impossible={...paired,arb:{blocks:[main,{...main,segments:[row('1000',false),
  {...row('1000',true),measureStopUs:'0.02'},row('1000',false)]}]}};
 assert.throws(()=>cap.suggestArbSampleRate(impossible),error=>error.field==='rateHz'&&/共同可用/.test(error.message));
});

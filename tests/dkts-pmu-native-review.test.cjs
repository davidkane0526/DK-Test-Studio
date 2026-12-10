'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),k=require('../integrations/dkds-native/kxci-measurement.js'),h=require('../integrations/dkds-native/hardware-capabilities.js');
const input={"executionMode":"pulse","settings":{"terminal":"G","channel":"1","rangeV":"10","loadOhms":"1000000","sweep":"amplitude","fixedV":"0.2","start":"0.1","stop":"0.3","step":"0.1","widthUs":"1","periodUs":"5","riseUs":"0.1","fallUs":"0.1","delayUs":"0","holdUs":"0","baseDelayUs":"0","windowStartUs":"0.2","windowTimeUs":"0.6","pulseCount":"50","mode":"spot","rateHz":"10000000","currentRangeA":"0.00001"},"summary":{"points":3,"pulseCount":50,"rateHz":10000000,"rangeV":10,"peakV":0.5,"windowS":6e-7,"loadOhms":1000000},"resource":"PMU1-2","wiringConfirmed":true},inventory={"physicalModelsVerified":true,"hardwareLimitsVerified":true,"slots":[{"family":"PMU","channel":1,"type":"PMURPM","rpmCount":2,"rpmChannels":[1,2],"physicalIdentityVerified":true,"ratingsVerified":true}]};
test('PMU relative amplitude and actual electrode provenance',()=>{const p=k.compilePulse(input,{inventory,capabilities:h}).pulse;assert.equal(p.pulseChannel,2);assert.equal(p.expected,150);const a=p.setup.find(s=>s.startsWith(':PMU:SWEEP:PULSE:AMPLITUDE ')).split(' ')[1].split(',').map(Number);assert.ok(Math.abs(a[1]-.3)<1e-7);assert.ok(Math.abs(a[2]-.5)<1e-7);const r=k.parsePulseBlock('0.3,1E-9,0,0',p,0)[0];assert.equal(r.gateCurrentA,1e-9);assert.equal(r.drainCurrentA,undefined);assert.throws(()=>k.parsePulseBlock('1,,0,0',p,0));});

test('pulse parser preserves status token and zero timestamp',()=>{const r=k.parsePulseBlock('0.3,1E-9,0,7',{resource:'PMU1-2',role:'gate',waveform:true},0)[0];assert.equal(r.timeS,0);assert.equal(r.pulseStatusRaw,'7');assert.equal(r.gateVoltageV,0.3);});

test('paired PMU rejects shared resource and uses one execute plan',()=>{const a={"executionMode":"pulse","settings":{"terminal":"D","channel":"1","rangeV":"10","loadOhms":"1000000","sweep":"amplitude","fixedV":"0.2","start":"0.1","stop":"0.3","step":"0.1","widthUs":"1","periodUs":"5","riseUs":"0.1","fallUs":"0.1","delayUs":"0","holdUs":"0","baseDelayUs":"0","windowStartUs":"0.2","windowTimeUs":"0.6","pulseCount":"2","mode":"spot","rateHz":"10000000","currentRangeA":"0.00001","secondary":{"channel":"1","rangeV":"10","loadOhms":"1000000","fixedV":"0.2","start":"0.5","stop":"1","step":"0.5","widthUs":"0.8","riseUs":"0.1","fallUs":"0.1","delayUs":"0","windowStartUs":"0.2","windowTimeUs":"0.4","currentRangeA":"0.00001","terminal":"G"}},"summary":{"points":3,"pulseCount":2,"rateHz":10000000,"rangeV":10,"peakV":0.5,"windowS":6e-7,"loadOhms":1000000,"secondary":{"points":2,"pulseCount":2,"rateHz":10000000,"rangeV":10,"peakV":1.2,"windowS":4e-7,"loadOhms":1000000},"totalSweepPoints":6},"resource":"PMU1-1","wiringConfirmed":true,"secondary":{"settings":{"terminal":"G","channel":"1","rangeV":"10","loadOhms":"1000000","sweep":"amplitude","fixedV":"0.2","start":"0.5","stop":"1","step":"0.5","widthUs":"0.8","periodUs":"5","riseUs":"0.1","fallUs":"0.1","delayUs":"0","holdUs":"0","baseDelayUs":"0","windowStartUs":"0.2","windowTimeUs":"0.4","pulseCount":"2","mode":"spot","rateHz":"10000000","currentRangeA":"0.00001","secondary":null},"summary":{"points":2,"pulseCount":2,"rateHz":10000000,"rangeV":10,"peakV":1.2,"windowS":4e-7,"loadOhms":1000000},"resource":"PMU1-2","wiringConfirmed":true}};const compiled=k.compilePulsePair(a,{inventory,capabilities:h});assert.equal(compiled.totalPoints,24);assert.equal(compiled.pulse.channels.length,2);assert.ok(compiled.pulse.setup.some(s=>s.startsWith(':PMU:STEP:PULSE:AMPLITUDE 2,')));assert.throws(()=>k.compilePulsePair({...a,secondary:{...a.secondary,resource:a.resource}},{inventory,capabilities:h}));});

test('dual PMU partial data and independent shutdown',async()=>{const a={"executionMode":"pulse","settings":{"terminal":"D","channel":"1","rangeV":"10","loadOhms":"1000000","sweep":"amplitude","fixedV":"0.2","start":"0.1","stop":"0.3","step":"0.1","widthUs":"1","periodUs":"5","riseUs":"0.1","fallUs":"0.1","delayUs":"0","holdUs":"0","baseDelayUs":"0","windowStartUs":"0.2","windowTimeUs":"0.6","pulseCount":"2","mode":"spot","rateHz":"10000000","currentRangeA":"0.00001","secondary":{"channel":"1","rangeV":"10","loadOhms":"1000000","fixedV":"0.2","start":"0.5","stop":"1","step":"0.5","widthUs":"0.8","riseUs":"0.1","fallUs":"0.1","delayUs":"0","windowStartUs":"0.2","windowTimeUs":"0.4","currentRangeA":"0.00001","terminal":"G"}},"summary":{"points":3,"pulseCount":2,"rateHz":10000000,"rangeV":10,"peakV":0.5,"windowS":6e-7,"loadOhms":1000000,"secondary":{"points":2,"pulseCount":2,"rateHz":10000000,"rangeV":10,"peakV":1.2,"windowS":4e-7,"loadOhms":1000000},"totalSweepPoints":6},"resource":"PMU1-1","wiringConfirmed":true,"secondary":{"settings":{"terminal":"G","channel":"1","rangeV":"10","loadOhms":"1000000","sweep":"amplitude","fixedV":"0.2","start":"0.5","stop":"1","step":"0.5","widthUs":"0.8","periodUs":"5","riseUs":"0.1","fallUs":"0.1","delayUs":"0","holdUs":"0","baseDelayUs":"0","windowStartUs":"0.2","windowTimeUs":"0.4","pulseCount":"2","mode":"spot","rateHz":"10000000","currentRangeA":"0.00001","secondary":null},"summary":{"points":2,"pulseCount":2,"rateHz":10000000,"rangeV":10,"peakV":1.2,"windowS":4e-7,"loadOhms":1000000},"resource":"PMU1-2","wiringConfirmed":true}};const p=k.compilePulsePair(a,{inventory,capabilities:h}).pulse,rows=[];const r=await k.executePulseTask(p,{command:async c=>{if(c.startsWith(':PMU:DATA:COUNT?'))return c.endsWith('1')?'10':'12';if(c.startsWith(':PMU:DATA:GET '))return Array.from({length:Number(c.split(',')[2])},()=> '0.3,1E-9,0,0').join(';');return c===':ERROR:LAST:GET'?'ACK':'0'},wait:async()=>{},cancelled:()=>false,onBatch:v=>rows.push(...v)});assert.equal(r.state,'failed');assert.equal(r.shutdown,'commands-sent');assert.equal(rows.length,22);assert.equal(rows.filter(x=>x.measurementCompleteness==='partial').length,10);});

// R-20261210-020: every spot record carries the level that was set; X never depends on reading V.
test('PMU spot records carry their set X level (amplitude sweep = base + amplitude)',()=>{
 const p=k.compilePulse(input,{inventory,capabilities:h}).pulse;
 assert.deepEqual(p.plannedSweep.x.levels,[0.3,0.4,0.5]);
 assert.equal(p.plannedSweep.x.stride,50);
 const block=Array.from({length:150},()=>'0.3,1E-9,0,0').join(';');
 const rows=k.parsePulseBlock(block,p,0);
 assert.deepEqual([rows[0],rows[49],rows[50],rows[149]].map(row=>row.plannedXVoltageV),[0.3,0.3,0.4,0.5]);
 assert.equal(k.parsePulseBlock('0.3,1E-9,0,0',p,120)[0].plannedXVoltageV,0.5,'an offset read keeps its position');
 const wave=k.compilePulse({...input,settings:{...input.settings,mode:'waveform'}},{inventory,capabilities:h}).pulse;
 assert.equal(wave.plannedSweep,null,'waveform samples are plotted against time');
});

// R-20261210-025: a time bias table drives two PMU channels with shared holds and aligned transitions.
test('time bias table with a second PMU channel compiles to one paired SARB',()=>{
 const settings={terminal:'D',channel:'1',rangeV:'auto',loadOhms:'1000000',currentRangeA:'0.00001',mode:'waveform',rateHz:'1000000',sampleStepUs:'',testMode:'bias-steps',
  biasSteps:{edgeUs:'',loops:'1',segments:[{biasV:'0',partnerBiasV:'0',durationUs:'10',measure:false},
   {biasV:'1',partnerBiasV:'3',durationUs:'10',measure:true,measureStartUs:'0',measureStopUs:''},{biasV:'1',partnerBiasV:'0',durationUs:'10',measure:false}]},
  biasPartner:{terminal:'G',channel:'2',loadOhms:'1000000',currentRangeA:'0.00001',mode:'waveform'}};
 const summary=h.normalizeArbPair(settings);
 assert.equal(summary.segments.length,summary.partner.segments.length,'one transition per change on both channels');
 assert.equal(summary.durationTicksExact,summary.partner.durationTicksExact);
 assert.deepEqual(summary.partner.segments.filter(s=>s.startV===s.stopV).map(s=>s.startV),[0,3,0,0],'the last flat piece is the shared return-to-0 transition');
 const compiled=k.compileSweep({executionMode:'pulse',settings,resource:'PMU1-1',wiringConfirmed:true,
  arbPartner:{settings:h.biasStepChannel(settings,1),resource:'PMU1-2',wiringConfirmed:true}},{inventory,capabilities:h});
 assert.deepEqual(compiled.pulse.channels.map(c=>c.pulseChannel),[1,2]);
 assert.deepEqual(compiled.active,['drain','gate']);
 assert.equal(compiled.pulse.setup.filter(c=>c.startsWith(':PMU:OUTPUT:STATE ')).length,2);
 assert.throws(()=>h.normalizeArbPair({...settings,biasPartner:{...settings.biasPartner,terminal:'D'}}),/不同/);
});

// R-20261210-027: two channels of one Segment Arb test must share a card (no KXCI cross-card start).
test('paired SARB on two different PMU cards is refused',()=>{
 const two={...inventory,slots:[...inventory.slots,{...inventory.slots[0],channel:2}]};
 const settings={terminal:'D',channel:'1',rangeV:'auto',loadOhms:'1000000',currentRangeA:'0.00001',mode:'waveform',rateHz:'1000000',sampleStepUs:'',testMode:'bias-steps',
  biasSteps:{edgeUs:'',loops:'1',segments:[{biasV:'1',partnerBiasV:'2',durationUs:'10',measure:true,measureStartUs:'0',measureStopUs:''}]},
  biasPartner:{terminal:'G',channel:'1',loadOhms:'1000000',currentRangeA:'0.00001',mode:'waveform'}};
 assert.throws(()=>k.compileSweep({executionMode:'pulse',settings,resource:'PMU1-1',wiringConfirmed:true,
  arbPartner:{settings:h.biasStepChannel(settings,1),resource:'PMU2-1',wiringConfirmed:true}},{inventory:two,capabilities:h}),/同一块 PMU 卡/);
});

'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),k=require('../integrations/dkds-native/kxci-measurement.js'),h=require('../integrations/dkds-native/hardware-capabilities.js');
const input={"executionMode":"pulse","settings":{"terminal":"G","channel":"1","rangeV":"10","loadOhms":"1000000","sweep":"amplitude","fixedV":"0.2","start":"0.1","stop":"0.3","step":"0.1","widthUs":"1","periodUs":"5","riseUs":"0.1","fallUs":"0.1","delayUs":"0","holdUs":"0","baseDelayUs":"0","windowStartUs":"0.2","windowTimeUs":"0.6","pulseCount":"50","mode":"spot","rateHz":"10000000","currentRangeA":"0.00001"},"summary":{"points":3,"pulseCount":50,"rateHz":10000000,"rangeV":10,"peakV":0.5,"windowS":6e-7,"loadOhms":1000000},"resource":"PMU1-2","wiringConfirmed":true},inventory={"physicalModelsVerified":true,"hardwareLimitsVerified":true,"slots":[{"family":"PMU","channel":1,"type":"PMURPM","rpmCount":2,"rpmChannels":[1,2],"physicalIdentityVerified":true,"ratingsVerified":true}]};

// R-20261211-006: PMU + SMU fixed-bias readback uses the Rev F TV trigger map
// (SMU5-8 -> 7-10) and the strict parser; a Normal status is required.
function biasPulse(channel,voltageV=0.5){
 const p=k.compilePulse(input,{inventory,capabilities:h}).pulse;
 return {...p,smuBias:[{channel,logical:'S',voltageV,complianceA:1e-3,on:'DV'+channel+',0,'+voltageV+',1E-3',off:'DV'+channel+',0,0,1E-3',release:'DV'+channel}]};
}
function fakeIo(tvReply,sent){
 return {command:async c=>{sent.push(c);
   if(c.startsWith('TV'))return tvReply(c);
   if(c.startsWith(':PMU:DATA:COUNT?'))return '150';
   if(c.startsWith(':PMU:DATA:GET '))return Array.from({length:Number(c.split(',')[2])},()=>'0.3,1E-9,0,0').join(';');
   return c===':ERROR:LAST:GET'?'ACK':'0';},
  wait:async()=>{},cancelled:()=>false,onBatch:()=>{}};
}
test('SMU5 bias readback queries TV7 and checks the reply channel',async()=>{
 const sent=[];
 const r=await k.executePulseTask(biasPulse(5),fakeIo(c=>c==='TV7'?'NGV+5.0000E-01':'NEV+5.0000E-01',sent));
 assert.ok(sent.includes('TV7'));assert.ok(!sent.includes('TV5'));
 assert.equal(r.smuBiasReadback[0].trigger,7);assert.equal(r.smuBiasReadback[0].status,'N');
 assert.equal(r.smuBiasReadback[0].rawResponse,'NGV+5.0000E-01');
 assert.ok(sent.includes(':PMU:EXECUTE'));
});
test('bias readback from the wrong channel stops before the pulse',async()=>{
 const sent=[];
 // A VM1 reply (letter E) with a plausible value must not pass for SMU5.
 const r=await k.executePulseTask(biasPulse(5),fakeIo(()=>'NEV+5.0000E-01',sent));
 assert.equal(r.state,'failed');assert.match(r.error,/通道无法确认/);
 assert.ok(!sent.includes(':PMU:EXECUTE'));assert.ok(sent.includes('DV5,0,0,1E-3'));
});
test('bias readback in compliance stops before the pulse',async()=>{
 const sent=[];
 const r=await k.executePulseTask(biasPulse(2),fakeIo(()=>'CBV+5.0000E-01',sent));
 assert.ok(sent.includes('TV2'));
 assert.equal(r.state,'failed');assert.match(r.error,/状态为 C/);
 assert.ok(!sent.includes(':PMU:EXECUTE'));assert.ok(sent.includes('DV2,0,0,1E-3'));
});
test('bias readback off by more than the tolerance stops before the pulse',async()=>{
 const sent=[];
 const r=await k.executePulseTask(biasPulse(8),fakeIo(c=>c==='TV10'?'NJV+1.0000E-01':'',sent));
 assert.equal(r.state,'failed');assert.match(r.error,/不符/);
 assert.ok(!sent.includes(':PMU:EXECUTE'));
});

'use strict';
// Offline only. Assert the transport program and per-record cursor, not just the final table shape.
const test=require('node:test'),assert=require('node:assert/strict');
const k=require('../integrations/dkds-native/kxci-measurement.js'),h=require('../integrations/dkds-native/hardware-capabilities.js');
const {compare}=require('../tools/pmu-status-reference.cjs');
const settings={terminal:'G',channel:'1',rangeV:'10',loadOhms:'1000000',sweep:'amplitude',fixedV:'0.2',start:'0.1',stop:'0.3',step:'0.1',
 widthUs:'1',periodUs:'5',riseUs:'0.1',fallUs:'0.1',delayUs:'0',holdUs:'0',baseDelayUs:'0',windowStartUs:'0.2',windowTimeUs:'0.6',pulseCount:'1',
 mode:'spot',rateHz:'10000000',currentRangeA:'0.00001'};
const inventory={physicalModelsVerified:true,hardwareLimitsVerified:true,slots:[{family:'PMU',channel:1,type:'PMURPM',rpmCount:2,rpmChannels:[1,2],physicalIdentityVerified:true,ratingsVerified:true}]};
const program=(opts={},capabilities=h)=>k.compilePulse({executionMode:'pulse',settings:{...settings,...opts},resource:'PMU1-2',wiringConfirmed:true,
 summary:{points:3,pulseCount:1,rateHz:10000000,rangeV:10,peakV:0.5,windowS:6e-7,loadOhms:1000000}},{inventory,capabilities}).pulse;
const high='VH,IH,TH,SH',dual=high+',VL,IL,TL,SL',wave='V,I,T,S';
const a='+.12345678901234567,+1.0000000000000003E-9,0,00007',b='-.000012345678901234,-1.0000000000000003E-9,.000002,0x0102';
test('standard spot dual-window is explicit; high-only and waveform retain their previous program',()=>{
 const old=program(),ex=program({spotWindows:'high'}),both=program({spotWindows:'both'}),w=program({mode:'waveform',spotWindows:'both'});
 assert.deepEqual(old,ex);assert.deepEqual([old.fields,both.fields,w.fields],[high,dual,wave]);
 assert.equal(old.expected,3);assert.equal(both.expected,3);assert.equal(w.expected,null);
 assert.deepEqual(both.setup,old.setup.map(x=>x===':PMU:MEASURE:PIV 2,1,0'?':PMU:MEASURE:PIV 2,1,1':x));
 assert.ok(old.setup.includes(':PMU:MEASURE:PIV 2,1,0'));assert.ok(!w.setup.some(x=>x.startsWith(':PMU:MEASURE:PIV')));
 assert.throws(()=>program({spotWindows:'guess'}),/采集电平/);
 let budget;program({spotWindows:'both'},{...h,getPmuCaptureBudget(...args){budget=args;return h.getPmuCaptureBudget(...args);}});
 // 0.6 µs on top + 0.6 x 3.8 µs flat base, three physical records, 0.6 µs shortest window.
 assert.ok(Math.abs(budget[0]-(.6+.6*3.8)*3e-6)<1e-16);assert.ok(Math.abs(budget[1]-.6e-6)<1e-16);
});
test('only the requested layout parses, with separate times, raw words and unchanged high channel mapping',()=>{
 const p=program({spotWindows:'both'}),r=k.parsePulseBlock(a+','+b+';'+a+','+b,p,1);
 assert.deepEqual(r.map(x=>[x.sequence,x.point,x.plannedXVoltageV]),[[2,2,.4],[3,3,.5]]);
 const q=r[0];assert.equal(q.measurementCompleteness,'complete');assert.equal(q.measurementStatus,'unknown');
 assert.equal(q.timeS,0);assert.equal(q.pulseLowTimeS,2e-6);assert.equal(q.pulseStatusRaw,'00007');assert.equal(q.pulseLowStatusRaw,'0x0102');
 assert.equal(q.gateCurrentA,1.0000000000000003e-9);assert.equal(q.pulseLowCurrentA,-1.0000000000000003e-9);
 assert.equal(q.rawKxciResponse,a+','+b);assert.equal(q.rawKxciResponses['PMU1-2'],a+','+b);
 for(const x of [program(),program({mode:'waveform'})]){assert.ok(!('pulseLowStatusRaw' in k.parsePulseBlock(a,x,0)[0]));assert.throws(()=>k.parsePulseBlock(a+','+b,x,0));}
 for(const bad of [a,a+',1,2,3',a+',1,2,3,4,5','1,,0,0,'+b,'1,1,-1,0,'+b,'9E37,1,0,0,'+b])assert.throws(()=>k.parsePulseBlock(bad,p,0));
});
test('invalid low samples remain missing rather than silently zero, wrong time, or copied high measurements',()=>{
 const p=program({spotWindows:'both'});
 for(const [tail,key] of [['9.9E37,-1,0,0008','pulseLowVoltageV'],['1,-9.9E37,0,0008','pulseLowCurrentA'],['1,-1,-.1,0008','pulseLowTimeS'],['1,not-a-number,0,0008','pulseLowCurrentA']]){
  const s=a+','+tail,q=k.parsePulseBlock(s,p,0)[0];
  assert.equal(q[key],null);assert.equal(q.measurementCompleteness,'partial');assert.equal(q.pulseLowStatusRaw,'0008');assert.equal(q.rawKxciResponse,s);
 }
 const q=k.parsePulseBlock(a+',1,-1,0,',p,0)[0];assert.equal(q.pulseLowStatusRaw,'');assert.equal(q.measurementCompleteness,'partial');assert.equal(q.pulseLowTimeS,0);
});
async function acquire(records,reported=records.length){
 const commands=[],batches=[];const result=await k.executePulseTask(program({spotWindows:'both'}),{
  command:async c=>{commands.push(c);if(c.startsWith(':PMU:DATA:COUNT?'))return String(reported);
   if(c.startsWith(':PMU:DATA:GET ')){const [,offset,,...fields]=c.split(',');assert.equal(fields.join(','),dual);return records[Number(offset)]??'';}
   return c===':ERROR:LAST:GET'?'ACK':'0';},wait:async()=>{},cancelled:()=>false,onBatch:rows=>batches.push(...rows)});
 return {result,commands,batches};
}
test('short reads advance by physical records; completed, short-count and partial-low are distinct and preserve usable data',async()=>{
 const s=a+','+b,good=await acquire([s,s,s]);
 assert.deepEqual([good.result.state,good.result.shutdown,good.batches.length],['completed','commands-sent',3]);
 assert.deepEqual(good.commands.filter(c=>c.startsWith(':PMU:DATA:GET ')).map(c=>c.split(',').slice(1,3)),[['0','3'],['1','2'],['2','1']]);
 assert.deepEqual(good.batches.map(x=>x.plannedXVoltageV),[.3,.4,.5]);
 const bad=await acquire([s,a+',1,9E37,0,07',s]);
 assert.equal(bad.result.state,'failed');assert.equal(bad.batches.length,3);assert.match(bad.result.error,/低电平回读不完整：1/);assert.equal(bad.batches[1].pulseLowCurrentA,null);
 const short=await acquire([s,s]);assert.equal(short.result.state,'failed');assert.match(short.result.error,/实测 2 点，计划 3 点/);assert.equal(short.batches.length,2);
});
test('separate LPT reference: normal nonzero words, reserved codes and KXCI numeric equality are not KXCI fault diagnoses',()=>{
 const normal=compare({lptWord:'0x00010001',kxciWord:'00065537'});assert.equal(normal.sameNumericWord,true);
 assert.equal(normal.kxci.literal,'00065537');assert.equal(normal.kxci.interpretation,'unverified');assert.equal(normal.lpt.channel.value,1);
 assert.equal(normal.lpt.type.value,'spot-mean');assert.equal(normal.lpt.thresholds.value,'none');assert.equal(normal.lpt.llecSuccess,null);
 const bits=compare({lptWord:'0xf0f035fd',kxciWord:'different'});assert.equal(bits.sameNumericWord,null);
 assert.equal(bits.lpt.skipped,true);assert.equal(bits.lpt.llecSuccess,true);assert.equal(bits.lpt.reserved31,1);assert.equal(bits.lpt.reserved23to20,15);
 assert.equal(bits.lpt.thresholds.code,3);assert.equal(bits.lpt.thresholds.value,null);assert.equal(bits.lpt.currentRangeA.value,null);
 assert.equal(compare({lptWord:'4',kxciWord:'5'}).sameNumericWord,false);assert.equal(compare({kxciWord:'0X00000000'}).kxci.unsigned,0);
 assert.equal(compare({kxciWord:'4294967296'}).kxci.unsigned,null);assert.throws(()=>compare({lptWord:'4294967296'}),/32-bit/);
 assert.throws(()=>compare({lptWord:'-1'}));assert.throws(()=>compare({}));assert.equal(compare({kxciWord:'999'}).lpt,null);
});

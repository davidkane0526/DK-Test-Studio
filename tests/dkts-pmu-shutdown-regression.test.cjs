'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {executePulseTask}=require('../integrations/dkds-native/kxci-measurement.js');
function fixture(opts={}){
 let off=false,released=false,reads=0,executed=false,aborted=false,spPoll=0,taskPoll=0;
 const trace=[],rows=[],shutdowns=[];
 const p={resource:'PMU1-1',pulseChannel:1,offCommand:'OFF 1',countQuery:'COUNT 1',statusQuery:'STATUS',setup:['SETUP'],count:1000,expected:1,fields:'V,I,T,S'};
 const io={cancelled:()=>false,wait:async()=>{},onBatch:x=>rows.push(...x),onShutdown:x=>shutdowns.push(x),command:async c=>{
  trace.push(c);
  if(c==='SP'){
   if(executed&&opts.latchSP&&!released)return reads?'16':'17';
   if(off&&opts.stuckSP)return (++spPoll%2)?'16':'17';
   if(off&&opts.transientSP&&++spPoll<=2)return '16';
   if(reads&&opts.finalSP)return '16';
   return '0';
  }
  if(c==='STATUS')return off&&opts.stuckTask?'1':executed&&!off&&!aborted&&opts.live&&++taskPoll===1?'1':'0';
  if(c===':PMU:EXECUTE'){if(opts.lostAck)throw Error('lost ACK');executed=true;return '';}
  if(c===':PMU:ABORT'){aborted=true;return '';}
  if(c==='OFF 1'){off=true;if(opts.offFail)throw Error('OFF failed');return '';}
  if(c===':ERROR:LAST:GET')return (off&&opts.offError)||(reads&&opts.finalError)?'KXCI command error. (-980)':'ACK';
  if(c==='COUNT 1')return '1';
  if(c.startsWith('EX SystemUtil')){if(opts.latchSP)released=true;return 'ACK';}
  if(c==='GN result')return 'serialno:1498377';
  if(c.startsWith(':PMU:DATA:GET')){reads++;if(opts.readError)throw Error('read failed');return '1.0007,4.74E-7,0,0';}
  return '';
 }};
 return {p,io,trace,rows,shutdowns};
}
async function run(opts){const f=fixture(opts);return {...f,result:await executePulseTask(f.p,f.io)};}
test('normal exit: checks both task and SP and last error after OFF and final read',async()=>{const f=await run({});assert.equal(f.result.state,'completed');assert.equal(f.result.shutdown,'commands-sent');assert.equal(f.rows.length,1);assert.equal(f.trace.filter(x=>x===':ERROR:LAST:GET').length,2);assert.equal(f.rows[0].rawKxciResponse,'1.0007,4.74E-7,0,0');});
test('transient SP 16 clears with existing bounded polling',async()=>{const f=await run({transientSP:true});assert.equal(f.result.state,'completed');assert.equal(f.result.shutdown,'commands-sent');});
test('TEST STATUS=0 and SP 16/17 that never clears stays unsafe but keeps the data',async()=>{const f=await run({stuckSP:true});assert.equal(f.result.state,'failed');assert.equal(f.result.shutdown,'unconfirmed');assert.equal(f.rows.length,1);assert(f.trace.some(x=>x.startsWith('EX SystemUtil')));assert.equal(f.trace.at(-1)==='DE'||f.trace.includes('DE'),true);});
// 4200A 1498377, 2026-12-01: SP latches 17 after :PMU:EXECUTE; only a completed KXCI task clears it.
test('SP latch after EXECUTE: read buffer first, release with SystemUtil, then confirm SP=0',async()=>{const f=await run({latchSP:true});assert.equal(f.result.state,'completed');assert.equal(f.result.shutdown,'commands-sent');assert.equal(f.rows.length,1);
 const get=f.trace.findIndex(x=>x.startsWith(':PMU:DATA:GET')),ul=f.trace.indexOf('UL'),de=f.trace.lastIndexOf('DE');assert(get>=0&&ul>get&&de>ul);assert.equal(f.trace.at(-2),'SP');assert.equal(f.trace.at(-1),':ERROR:LAST:GET');});
test('SP=0 alone cannot clear a PMU task that is still busy',async()=>{const f=await run({stuckTask:true});assert.equal(f.result.shutdown,'unconfirmed');assert.equal(f.result.state,'failed');});
test('OFF ACK with error -980 is not successful shutdown',async()=>{const f=await run({offError:true});assert.equal(f.result.shutdown,'unconfirmed');assert.match(f.result.error,/-980/);});
test('new KXCI error following data read preserves returned data and blocks restart',async()=>{const f=await run({finalError:true});assert.equal(f.result.shutdown,'unconfirmed');assert.equal(f.rows.length,1);assert.equal(f.shutdowns.at(-1),'unconfirmed');});
test('new SP busy following data read preserves returned data but fails shutdown',async()=>{const f=await run({finalSP:true});assert.equal(f.result.shutdown,'unconfirmed');assert.equal(f.rows.length,1);});
test('lost EXECUTE ACK never reads previous buffer',async()=>{const f=await run({lostAck:true});assert.equal(f.result.state,'failed');assert(f.trace.includes(':PMU:ABORT'));assert(!f.trace.includes('COUNT 1'));});
test('read failure with verified idle is still a failed measurement',async()=>{const f=await run({readError:true});assert.equal(f.result.state,'failed');assert.equal(f.result.shutdown,'commands-sent');assert.match(f.result.error,/read failed/);});
test('OFF failure does not claim successful shutdown',async()=>{const f=await run({offFail:true});assert.equal(f.result.shutdown,'unconfirmed');assert(!f.trace.includes('COUNT 1'));});

#!/usr/bin/env node
'use strict';
// Offline comparison aid. The labels below describe a genuine LPT pulse_fetch word,
// not an arbitrary KXCI status. No file, device, credentials or network access.
const REFERENCE='4200A-LPT-907-01 Rev. E (Aug 2026), pulse_fetch, §6 pp. 6-24–6-25';
function u32(raw){
 const s=String(raw).trim();if(!/^(?:[0-9]+|0x[0-9a-f]+)$/i.test(s))return null;
 const n=Number(s);return Number.isInteger(n)&&n>=0&&n<=0xffffffff?n:null;
}
function lpt(raw){
 const n=u32(raw);if(n==null)throw Error('LPT word must be an unsigned 32-bit decimal or 0x-prefixed hex literal.');
 const bits=(lo,len)=>Math.floor(n/2**lo)%(2**len);
 const en=(lo,len,table)=>{const code=bits(lo,len);return {code,value:table[code]??null};};
 const llec=!!bits(28,1),qualified=bits(12,4);
 return {source:'LPT-pulse_fetch',reference:REFERENCE,literal:String(raw),unsigned:n,hex:'0x'+n.toString(16).toUpperCase().padStart(8,'0'),
  skipped:!!bits(30,1),llecEnabled:llec,llecSuccess:llec?!!bits(29,1):null,
  rpm:en(24,4,['none','rpm','bypass-pmu','bypass-smu','bypass-cvu']),type:en(16,4,{1:'spot-mean',2:'waveform'}),
  // Combined patterns are not enumerated by this table. Expose the actual pattern instead of inventing a label.
  thresholds:{code:qualified,value:({0:'none',1:'source-compliance',2:'current-threshold',4:'voltage-threshold',8:'power-threshold'})[qualified]??null},
  currentOverflow:en(10,2,['none','negative','positive']),voltageOverflow:en(8,2,['none','negative','positive']),
  currentRangeA:en(4,4,[100e-9,1e-6,10e-6,100e-6,1e-3,10e-3,.2,.8]),voltageRangeV:en(2,2,[10,40]),
  channel:en(0,2,{1:1,2:2}),reserved31:bits(31,1),reserved23to20:bits(20,4)};
}
function compare({lptWord,kxciWord}){
 if(lptWord===undefined&&kxciWord===undefined)throw Error('Supply --lpt <word>, --kxci <literal>, or both.');
 const ref=lptWord===undefined?null:lpt(lptWord),wire=kxciWord===undefined?null:{literal:String(kxciWord),unsigned:u32(kxciWord),interpretation:'unverified'};
 return {lpt:ref,kxci:wire,sameNumericWord:!ref||wire?.unsigned==null?null:ref.unsigned===wire.unsigned,
  note:'One matching value is an observation, not firmware-wide KXCI proof.'};
}
module.exports={compare};
if(require.main===module){
 try{
  const args=process.argv.slice(2),input={};for(let i=0;i<args.length;i+=2){
   const key=({'--lpt':'lptWord','--kxci':'kxciWord'})[args[i]];
   if(!key||args[i+1]==null||input[key]!==undefined)throw Error('Usage: node tools/pmu-status-reference.cjs [--lpt <word>] [--kxci <raw>]');
   input[key]=args[i+1];
  }console.log(JSON.stringify(compare(input),null,2));
 }catch(e){console.error(e.message);process.exitCode=1;}
}

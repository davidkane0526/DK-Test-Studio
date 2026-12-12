'use strict';
// R-20261212-012 item 9: an automatic PMU load is measured with a 0.05 V probe pulse before the run.
const test=require('node:test'),assert=require('node:assert/strict'),k=require('../integrations/dkds-native/kxci-measurement.js'),h=require('../integrations/dkds-native/hardware-capabilities.js');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const m=(()=>{const modules=new Map(),window={DKDSPluginModules:{define:(o,n,a)=>modules.set(n,a),require:n=>modules.get(n)}};
 for(const n of ['hardware-capabilities.js','model.js'])vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../integrations/dkds-native',n),'utf8'),{window});
 return modules.get('model');})();
const inventory={physicalModelsVerified:true,hardwareLimitsVerified:true,slots:[{family:'PMU',channel:1,type:'PMU',rpmCount:0,rpmChannels:[],physicalIdentityVerified:true,ratingsVerified:true}]};
const base={terminal:'D',channel:'1',rangeV:'10',loadOhms:'auto',sweep:'amplitude',fixedV:'0',basePeakV:'',start:'0.5',stop:'1',step:'0.5',widthUs:'500',periodUs:'1000',riseUs:'10',fallUs:'10',delayUs:'0',holdUs:'0',baseDelayUs:'0',windowStartUs:'100',windowTimeUs:'300',pulseCount:'1',mode:'spot',rateHz:'1000000',currentRangeA:'',rangePolicy:'fixed',prePercent:'0',postPercent:'0',secondary:null,arb:null,arbPartner:null,testMode:'sweep'};
const compile=settings=>k.compilePulse({executionMode:'pulse',settings,summary:m.timedSummary('pulse',settings),resource:'PMU1-1',wiringConfirmed:true},{inventory,capabilities:h}).pulse;
// The probe reads 0.05 V and the given current; the run itself reads 1 V and 1 mA.
function fakeIo(probeCurrent,sent,extra={}){
 let probe=false;
 return {command:async c=>{sent.push(c);
   if(c==='SS')probe=false;
   if(c===':PMU:PULSE:TRAIN 1,0,0.05')probe=true;
   if(c.startsWith(':PMU:DATA:COUNT?'))return probe?'8':'2';
   if(c.startsWith(':PMU:DATA:GET '))return Array.from({length:Number(c.split(',')[2])},()=>probe?'0.05,'+probeCurrent+',0,0':'1,1E-3,0,0').join(';');
   return c===':ERROR:LAST:GET'?'ACK':'0';},
  wait:async()=>{},cancelled:()=>false,...extra};
}
test('the model takes 自动 and plans against 1 MΩ',()=>{
 const s=m.timedSummary('pulse',base);
 assert.equal(s.loadOhms,1000000);assert.equal(s.autoLoad,true);
 assert.throws(()=>m.timedSummary('pulse',{...base,loadOhms:'0.5'}),/Load must be/);
});
test('an automatic load compiles a 0.05 V spot probe on the same channel',()=>{
 const p=compile(base);
 assert.ok(p.setup.includes(':PMU:LOAD 1,1000000'));
 assert.equal(p.autoLoads.length,1);
 const probe=p.autoLoads[0].probe;
 assert.ok(probe.setup.includes(':PMU:PULSE:TRAIN 1,0,0.05'));
 assert.ok(probe.setup.includes(':PMU:LLEC:CONFIGURE 1,0'));
 assert.equal(probe.expected,8);
 assert.equal(compile({...base,loadOhms:'1000000'}).autoLoads,undefined);
});
test('the run uses the measured load and records it',async()=>{
 const sent=[],rows=[];let reported=null;
 const r=await k.executePulseTask(compile(base),fakeIo('5E-5',sent,{onBatch:v=>rows.push(...v),onAutoLoad:list=>{reported=list;}}));
 assert.equal(r.state,'completed');
 assert.equal(reported[0].loadOhms,1000);
 const loads=sent.filter(c=>c.startsWith(':PMU:LOAD '));
 assert.deepEqual(loads,[':PMU:LOAD 1,1000000',':PMU:LOAD 1,1000']);
 assert.equal(rows.length,2);
 assert.ok(rows.every(row=>row.pulseAutoLoadOhms===1000));
});
test('no current reads as 1 MΩ; a peak beyond the measured load line stops before the run',async()=>{
 assert.equal(k.autoLoadFromRows([{pulseVoltageV:0.05,pulseCurrentA:0}],0.05).loadOhms,1e6);
 assert.equal(k.autoLoadFromRows([{pulseVoltageV:0.05,pulseCurrentA:1}],0.05).loadOhms,1);
 const sent=[];
 // 10 Ω: 10 V × 10 / 60 ≈ 1.67 V at the DUT, below the 3 V peak.
 const r=await k.executePulseTask(compile({...base,start:'3',stop:'3',step:'0'}),fakeIo('5E-3',sent,{onBatch:()=>{}}));
 assert.equal(r.state,'failed');
 assert.match(r.error,/自动负载测得 10 Ω/);
 assert.equal(sent.filter(c=>c.startsWith(':PMU:LOAD ')).length,1);
});

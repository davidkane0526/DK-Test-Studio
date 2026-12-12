'use strict';
// R-20261211-018: SMU overvoltage limit (KXCI OV) is sent before each run and checked against the plan;
// PMU connection compensation is re-enabled after every :PMU:INIT.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const dir=path.join(__dirname,'../integrations/dkds-native/');
const modules=new Map(),window={DKDSPluginModules:{define:(o,n,v)=>modules.set(n,v),require:(o,n)=>modules.get(n)}};
for(const file of ['hardware-capabilities.js','measurement-plan.js','model.js','measurement-runtime.js','kxci-measurement.js'])
 vm.runInNewContext(fs.readFileSync(dir+file,'utf8'),{window,console,globalThis:{}});
const m=modules.get('model'),r=modules.get('measurementRuntime'),k=modules.get('dkts-kxci-measurement'),cap=modules.get('dkts-capabilities');
const slot=c=>({family:'SMU',channel:c,type:'SMU',physicalType:'SMU',physicalIdentityVerified:true,ratingsVerified:true,powerClass:'medium',preamplifier:false});
const hardware={inventory:{physicalModelsVerified:true,hardwareLimitsVerified:true,slots:[1,2,3,4].map(slot).concat(
 [{family:'PMU',channel:1,type:'PMURPM',rpmCount:2,rpmChannels:[1,2],physicalIdentityVerified:true,ratingsVerified:true}])},capabilities:cap};
// A two-terminal DC page with the drain swept 0–6 V.
const forming=()=>{const p=m.add(m.validate(m.initial()),'output').pages.at(-1);p.dc.terminals.D.segments[0].stop='6';p.dc.terminals.D.segments[0].step='0.5';return r.pageToBasicProgram(p,m)};
test('OV is sent first and a plan above it is stopped',()=>{
 const base=k.compileSweep(forming(),hardware);
 assert.equal(base.instrumentSettings,undefined);
 assert.throws(()=>k.compileSweep({...forming(),instrumentSettings:{smuOv:{SMU1:'5'}}},hardware),/SMU1 计划输出 6 V 超过设定的过压上限 5 V/);
 const c=k.compileSweep({...forming(),instrumentSettings:{smuOv:{SMU1:'10',SMU3:'',SMU2:'20'}}},hardware);
 const sent=c.system?c.system.setup.slice(0,2):Array.from(c.instrumentSetup);
 assert.deepEqual(Array.from(sent),['OV 1, 10','OV 2, 20']);
 assert.deepEqual(Array.from(c.instrumentSettings.overvoltage),['OV 1, 10','OV 2, 20']);
 assert.throws(()=>k.compileSweep({...forming(),instrumentSettings:{smuOv:{SMU1:'300'}}},hardware),/0 至 221 V/);
});
test('PMU compensation follows :PMU:INIT for the card in use',()=>{
 const p=m.add(m.validate(m.initial()),'prog-erase').pages.at(-1);
 const input={executionMode:'pulse',settings:p.timing,summary:m.timedSummary('pulse',p.timing),resource:'PMU1-1',wiringConfirmed:true};
 const plain=k.compileSweep(input,hardware).pulse.setup;
 assert.ok(!plain.some(c=>c.startsWith(':PMU:CONNECTION:COMP')));
 const setup=Array.from(k.compileSweep({...input,instrumentSettings:{smuOv:{SMU1:'3'},pmuComp:{short:true,offset:true}}},hardware).pulse.setup);
 const at=setup.findIndex(c=>c.startsWith(':PMU:INIT '));
 assert.deepEqual(setup.slice(at+1,at+3),[':PMU:CONNECTION:COMP 1, 1, 1',':PMU:CONNECTION:COMP 1, 3, 1']);
 assert.ok(!setup.includes('OV 1, 3'),'no SMU bias, no OV in a PMU-only program');
 assert.deepEqual(setup.filter(c=>!c.startsWith(':PMU:CONNECTION:COMP')),Array.from(plain));
});

test('PMU bias total times reach SARB TIME with uniform edges and per-row flat tops',()=>{
 const config=m.defaultPmuTimeSettings();
 const original=config.biasSteps.segments;
 const settings={...config,currentRangeA:'0.01',biasSteps:{...config.biasSteps,edgePercent:'0.1',segments:[
  {...original[0],durationUs:'3'},{...original[1],durationUs:'10',measure:false},{...original[0],durationUs:'3'},
  {...original[1],biasV:'-1',durationUs:'25',measure:false}
 ]}};
 const fit=cap.pmuBiasTiming(settings);
 assert.equal(fit.fit.percent,'0.2');
 const plan=m.timedSummary('pulse',settings);
 assert.equal(plan.durationTicksExact,'4100');
 const plain={...hardware,inventory:{...hardware.inventory,slots:hardware.inventory.slots.map(slot=>
  slot.family==='PMU'?{...slot,rpmChannels:[]}:slot)}};
 const compile=values=>k.compileSweep({executionMode:'pulse',settings:values,
  summary:m.timedSummary('pulse',values),resource:'PMU1-1',wiringConfirmed:true},plain).pulse.setup;
 assert.equal(compile(settings).find(cmd=>cmd.startsWith(':PMU:SARB:SEQ:TIME ')),
  ':PMU:SARB:SEQ:TIME 1,1,0.000003,0.00000002,0.00000996,0.00000002,0.000003,0.00000002,0.00002496,0.00000002');
 const manual={...settings,biasSteps:{...settings.biasSteps,edgeMode:'manual',returnEdgeUs:'0.12',
  segments:settings.biasSteps.segments.map((row,i)=>({...row,durationUs:String(fit.holds[i].durationUs),edgeUs:String(fit.edges[i]?.durationUs||'')}))}};
 assert.equal(m.timedSummary('pulse',manual).segments.at(-1).durationTicks,12);
});

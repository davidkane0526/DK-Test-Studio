'use strict';
// R-20261212-011: the LLEC switch reaches :PMU:LLEC:CONFIGURE; RPM ranges of 10 µA and below keep it off.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const load=()=>{const modules=new Map(),window={DKDSPluginModules:{define:(o,n,a)=>modules.set(n,a),require:n=>modules.get(n)}};
 for(const n of ['hardware-capabilities.js','model.js','kxci-measurement.js'])vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../integrations/dkds-native',n),'utf8'),{window});
 return modules;};
const inventory=rpm=>({physicalModelsVerified:true,hardwareLimitsVerified:true,slots:[{family:'PMU',channel:1,type:rpm?'PMURPM':'PMU',rpmCount:rpm?2:0,rpmChannels:rpm?[1,2]:[],physicalIdentityVerified:true,ratingsVerified:true}]});
const base={terminal:'D',channel:'1',rangeV:'10',loadOhms:'1000000',sweep:'amplitude',fixedV:'0',basePeakV:'',start:'0.1',stop:'1',step:'0.1',widthUs:'500',periodUs:'1000',riseUs:'10',fallUs:'10',delayUs:'0',holdUs:'0',baseDelayUs:'0',windowStartUs:'100',windowTimeUs:'300',pulseCount:'1',mode:'spot',rateHz:'1000000',currentRangeA:'',rangePolicy:'fixed',prePercent:'0',postPercent:'0',secondary:null,arb:null,arbPartner:null,testMode:'sweep'};
const compile=(settings,rpm=false)=>{const modules=load(),m=modules.get('model'),k=modules.get('dkts-kxci-measurement');
 return k.compileSweep({executionMode:'pulse',settings,summary:m.timedSummary('pulse',settings),resource:'PMU1-1',wiringConfirmed:true},{inventory:inventory(rpm),capabilities:modules.get('dkts-capabilities')}).pulse;};
test('LLEC is off by default and on when the switch is on',()=>{
 assert.ok(compile(base).setup.includes(':PMU:LLEC:CONFIGURE 1,0'));
 const on=compile({...base,llec:'on'});
 assert.ok(on.setup.includes(':PMU:LLEC:CONFIGURE 1,1'));
 assert.equal(on.llec,true);
});
test('an RPM range of 10 µA or below leaves LLEC off',()=>{
 assert.ok(compile({...base,llec:'on',currentRangeA:'1e-5'},true).setup.includes(':PMU:LLEC:CONFIGURE 1,0'));
});
test('the pulse model accepts only off or on',()=>{
 const m=load().get('model');
 assert.throws(()=>m.timedSummary('pulse',{...base,llec:'maybe'}),/load-line/);
 assert.equal(m.pulseCompanion({...base},'G','psweep').llec,'off');
});

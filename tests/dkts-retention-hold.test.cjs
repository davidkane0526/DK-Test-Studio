'use strict';
// R-20261211-019: retention 断电 (output off between reads) and 不断电 (read bias held, timed TI reads).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),path=require('path');
const dir=path.join(__dirname,'../integrations/dkds-native/');
const modules=new Map(),window={DKDSPluginModules:{define:(o,n,v)=>modules.set(n,v),require:(o,n)=>modules.get(n)}};
for(const f of ['hardware-capabilities.js','measurement-plan.js','model.js','measurement-runtime.js','kxci-measurement.js'])
 vm.runInNewContext(fs.readFileSync(dir+f,'utf8'),{window,console,globalThis:{}});
const model=modules.get('model'),runtime=modules.get('measurementRuntime'),kxci=modules.get('dkts-kxci-measurement'),cap=modules.get('dkts-capabilities');
const slot=c=>({family:'SMU',channel:c,type:'SMU',physicalType:'SMU',physicalIdentityVerified:true,ratingsVerified:true,powerClass:'medium',preamplifier:false});
const hardware={inventory:{physicalModelsVerified:true,hardwareLimitsVerified:true,slots:[1,2,3,4].map(slot)},capabilities:cap};
const page=hold=>{const s=model.add(model.validate(model.initial()),'retention');s.pages.at(-1).timing.hold=hold;s.pages.at(-1).timing.readV='0.2';return model.validate(s).pages.at(-1);};

test('power-off retention keeps one instrument test per read',()=>{
 const program=runtime.pageToSweepProgram(page('off'),model);
 assert.equal(program.retentionSchedule.length,10);
 assert.ok(kxci.compileSweep(program,hardware).system);
});

test('held retention is one timed user-mode run that reads at each scheduled time',async()=>{
 const program=runtime.pageToSweepProgram(page('on'),model);
 const compiled=kxci.compileSweep(program,hardware);
 assert.ok(!compiled.system);
 assert.equal(JSON.stringify(compiled.timeProgram.schedule),JSON.stringify(model.timedSummary('retention',page('on').timing).schedule));
 let now=1e6;const realNow=Date.now;Date.now=()=>now;
 const commands=[];
 try{
  const runner=kxci.createRunner({
   controller:{status:()=>({phase:'connected'}),measurementExchange:async(cmd)=>{
    commands.push(cmd);
    if(cmd==='SP')return '1';
    if(/^TI\d/.test(cmd))return 'NAI+1.000000E-06';
    if(/^TV\d/.test(cmd))return 'NAV+2.000000E-01';
    if(cmd===':ERROR:LAST:GET')return 'No error (0)';
    return '';
   }},
   execution:{begin:()=>({end(){},release(){}})},
   wait:async ms=>{now+=ms;}
  });
  runner.start(program,hardware,'CONFIRM_WIRING_AND_OUTPUT');
  await runner.waitForCompletion();
  const state=runner.status(0);
  assert.equal(state.state,'completed',state.error);
  assert.equal(state.rows.length,10);
  assert.equal(JSON.stringify(state.rows.map(r=>r.plannedTimeS)),JSON.stringify(compiled.timeProgram.schedule));
  assert.ok(state.rows.every(r=>Math.abs(r.retentionResistanceOhm-2e5)<1e-6&&r.retentionHold));
  // The bias goes on once; nothing turns it off until the run ends.
  const firstRead=commands.findIndex(c=>/^TI/.test(c)),lastRead=commands.findLastIndex(c=>/^TI/.test(c));
  assert.ok(commands.slice(firstRead,lastRead).every(c=>!/^DV\d$/.test(c)));
 }finally{Date.now=realNow;}
});

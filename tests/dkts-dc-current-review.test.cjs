'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
function load(){const modules=new Map(),window={DKDSPluginModules:{define:(o,n,a)=>modules.set(n,a),require:(_owner,name)=>modules.get(name)}};const dir=path.resolve(__dirname,'../integrations/dkds-native');const sandbox={window};for(const file of ['hardware-capabilities.js','measurement-plan.js','model.js','measurement-runtime.js','kxci-measurement.js'])vm.runInNewContext(fs.readFileSync(path.join(dir,file),'utf8'),sandbox,{filename:file});return modules;}
test('real DC page uses current sourcing, original units and measurement presets',()=>{const modules=load(),m=modules.get('model'),r=modules.get('measurementRuntime'),k=modules.get('dkts-kxci-measurement'),h=modules.get('dkts-capabilities'),inventory={"physicalModelsVerified":true,"hardwareLimitsVerified":true,"slots":[{"family":"SMU","channel":1,"type":"SMU","physicalType":"SMU","physicalIdentityVerified":true,"ratingsVerified":true,"powerClass":"medium","preamplifier":false},{"family":"SMU","channel":2,"type":"SMU","physicalType":"SMU","physicalIdentityVerified":true,"ratingsVerified":true,"powerClass":"medium","preamplifier":false}]};const page=m.validate(m.initial()).pages.find(p=>p.kind==='dc');page.dc.strategy.mode='local';page.dc.strategy.integrationPreset='quiet';page.dc.terminals.D.mode='current';page.dc.terminals.D.ref='GND';page.dc.outputs='Vd';Object.assign(page.dc.terminals.D.segments[0],{start:'0',stop:'0.000002',step:'0.000001'});const c=k.compileSweep(r.pageToBasicProgram(page,m),{inventory,capabilities:h});assert.ok(c.canExecute);assert.ok(c.system.setup.includes('IT3'));assert.ok(c.system.setup.includes('RS 7'));assert.ok(c.system.setup.some(x=>x.startsWith('IR1,')));assert.equal(c.plan.xSweep.segments[0].startA,0);assert.equal(c.plan.xSweep.segments[0].startV,undefined);});

// Current/voltage polarity belongs to the source sweep, not to the positive
// magnitude of its current range or the independent compliance setting.
test('SMU Auto current range compiles symmetric signed source values, never absolute-valued source commands',()=>{
 const modules=load(),m=modules.get('model'),r=modules.get('measurementRuntime'),k=modules.get('dkts-kxci-measurement'),h=modules.get('dkts-capabilities');
 const inventory={physicalModelsVerified:true,hardwareLimitsVerified:true,slots:[1,2].map(channel=>({family:'SMU',channel,type:'SMU',physicalType:'SMU',physicalIdentityVerified:true,ratingsVerified:true,powerClass:'medium',preamplifier:false}))};
 for(const sign of [-1,1]){
  const p=m.validate(m.initial()).pages.find(p=>p.kind==='dc');
  p.dc.strategy.mode='local';p.dc.terminals.D.mode='current';p.dc.terminals.D.ref='GND';p.dc.outputs='Vd';
  Object.assign(p.dc.terminals.D.segments[0],{start:'0',stop:String(sign*2e-6),step:String(sign*1e-6)});
  const compiled=k.compileSweep(r.pageToBasicProgram(p,m),{inventory,capabilities:h}),s=compiled.plan.xSweep.segments[0];
  assert.equal(s.rangeA,'auto');assert.equal(s.stopA,sign*2e-6);assert.equal(s.stepA,sign*1e-6);assert.equal(s.points,3);
  assert.ok(compiled.system.setup.includes('IR1,0,'+(sign*2e-6)+','+(sign*1e-6)+',1'));
 }
});

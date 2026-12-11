'use strict';
// R-20261211-019: a Generator terminal takes either k*getx()+b or a function of getx() such as a sine.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const dir=path.join(__dirname,'../integrations/dkds-native/');
const modules=new Map(),window={DKDSPluginModules:{define:(o,n,v)=>modules.set(n,v),require:(o,n)=>modules.get(n)}};
for(const file of ['hardware-capabilities.js','measurement-plan.js','model.js','measurement-runtime.js','kxci-measurement.js'])
 vm.runInNewContext(fs.readFileSync(dir+file,'utf8'),{window,console,globalThis:{}});
const m=modules.get('model'),r=modules.get('measurementRuntime'),k=modules.get('dkts-kxci-measurement'),cap=modules.get('dkts-capabilities');
const slot=c=>({family:'SMU',channel:c,type:'SMU',physicalType:'SMU',physicalIdentityVerified:true,ratingsVerified:true,powerClass:'medium',preamplifier:false});
const hardware={inventory:{physicalModelsVerified:true,hardwareLimitsVerified:true,slots:[1,2,3,4].map(slot)},capabilities:cap};
const sinePage=preset=>{
 let s=m.add(m.validate(m.initial()),'dualgate-sync');
 s=m.setIvType(s,preset);
 s.pages.find(row=>row.id===s.activeId).dc.terminals.B.segments[0].formula='0.5*sin(getx())';
 return r.pageToBasicProgram(m.validate(s).pages.find(row=>row.id===s.activeId),m);
};
test('optimized: a sine Generator becomes a list that follows X',()=>{
 const program=sinePage('optimized');
 const roles=Object.keys(program.sweepProgram.listFollowers);
 assert.ok(roles.length>=1);
 const follow=program.sweepProgram.listFollowers[roles.find(role=>program.sweepProgram.terminals?.[role]!==undefined)||roles[0]];
 assert.ok(Array.isArray(follow)&&follow.length===program.sweepProgram.xSweep.segments.length);
 assert.ok(k.compileSweep(program,hardware).system);
});
test('point by point: a sine Generator sets B = 0.5·sin(X) at every point',()=>{
 const program=sinePage('point-by-point');
 const g=Object.values(program.sweepProgram.generators)[0];
 assert.ok(Array.isArray(g.table)&&g.table.length>1);
 for(const [x,,v] of g.table)assert.ok(Math.abs(v-0.5*Math.sin(x))<1e-6);
 const compiled=k.compileSweep(program,hardware);
 assert.ok(compiled.plan.generators);
 const points=[...k.points(compiled.plan)];
 assert.ok(points.length>5);
 for(const point of points){
  const role=Object.keys(program.sweepProgram.generators)[0];
  assert.ok(Math.abs(point.voltages[role]-0.5*Math.sin(point.xVoltageV))<1e-6);
 }
});

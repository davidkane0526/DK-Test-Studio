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

function bipolarDualGate(){
 let s=m.add(m.validate(m.initial()),'dualgate-sync');
 const p=s.pages.find(row=>row.id===s.activeId);
 Object.assign(p.dc.terminals.G.segments[0],{start:'0',stop:'0.1',step:'0.05'});
 Object.assign(p.dc.terminals.B.segments[0],{formula:'-getx()'});
 p.dc.strategy.direction='bipolar';
 const input=r.pageToBasicProgram(p,m);
 input.requestedOutputs=['Id','Vg','Vb'];
 return input;
}
test('optimized bipolar dual-gate: aligned native master/follower lists, one trigger, signed readback and shutdown in a simulator',async()=>{
 const input=bipolarDualGate(),c=k.compileSweep(input,hardware),p=c.system;
 assert.equal(p.dcList.multiChannel,true);
 const x=[0,.05,.1,.05,0,-.05,-.1,-.05,0], b=x.map(x=>x===0?0:-x);
 assert.deepEqual([...p.xValues],x);
 const gate=p.channels.gate,body=p.channels.body,drain=p.channels.drain;
 const gateList=p.setup.find(cmd=>cmd.startsWith('VL'+gate+',1,'));
 const bodyList=p.setup.find(cmd=>cmd.startsWith('VL'+body+',0,'));
 assert.deepEqual(gateList.split(',').slice(3).map(Number),x);
 assert.deepEqual(bodyList.split(',').slice(3).map(Number),b);
 const commands=[],rows=[];let started=false;
 const reply=values=>values.map(v=>'N'+v).join(',');
 const result=await k.executeSystemTask(p,{command:async cmd=>{
  commands.push(cmd);
  if(cmd==='ME1')started=true;
  if(cmd==='SP')return started?'1':'0';
  if(cmd==="DO 'V"+gate+"'")return reply(x);
  if(cmd==="DO 'V"+body+"'")return reply(b);
  if(cmd==="DO 'I"+drain+"'")return reply(x.map(()=>1e-9));
  if(cmd==="DO '"+p.timestamp+"'")return x.map((_,i)=>i/10).join(',');
  if(cmd===':ERROR:LAST:GET')return 'No error (0)';
  return '';
 },wait:async()=>{},cancelled:()=>false,onBatch:batch=>rows.push(...batch),onPreview:()=>{}});
 assert.equal(result.state,'completed',result.error);
 assert.equal(result.shutdown,'commands-sent');
 assert.equal(commands.filter(cmd=>cmd==='ME1').length,1);
 assert.ok(commands.indexOf(gateList)<commands.indexOf(bodyList));
 assert.ok(commands.indexOf(bodyList)<commands.indexOf('ME1'));
 assert.ok(commands.lastIndexOf('ZE')>commands.indexOf('ME1'));
 assert.deepEqual(rows.map(row=>row.gateVoltageV),x);
 assert.deepEqual(rows.map(row=>row.bodyVoltageV),b);
});
test('normal runner starts a bipolar dual-gate list without prior bench records',async()=>{
 const input=bipolarDualGate(),program=k.compileSweep(input,hardware).system;
 const x=[0,.05,.1,.05,0,-.05,-.1,-.05,0], b=x.map(x=>x===0?0:-x);
 const reply=values=>values.map(v=>'N'+v).join(',');
 const commands=[];let begun=0,started=false;
 const controller={status:()=>({phase:'connected'}),beginSystemProgram(){},endSystemProgram(){},async measurementExchange(cmd){
  commands.push(cmd);
  if(cmd==='ME1')started=true;
  if(cmd==='SP')return started?'1':'0';
  if(cmd==="DO 'V"+program.channels.gate+"'")return reply(x);
  if(cmd==="DO 'V"+program.channels.body+"'")return reply(b);
  if(cmd==="DO 'I"+program.channels.drain+"'")return reply(x.map(()=>1e-9));
  if(cmd==="DO '"+program.timestamp+"'")return x.map((_,i)=>i/10).join(',');
  if(cmd===':ERROR:LAST:GET')return 'No error (0)';
  return 'ACK';
 }};
 const runner=k.createRunner({controller,execution:{begin(){begun++;return {end(){}};}},wait:async()=>{}});
 assert.throws(()=>runner.start(input,hardware,'UNKNOWN'),/接线/);
 assert.equal(begun,0);
 runner.start(input,hardware,'CONFIRM_WIRING_AND_OUTPUT');
 await runner.waitForCompletion();
 const outcome=runner.status(0);
 assert.equal(outcome.state,'completed',outcome.error);
 assert.equal(outcome.shutdown,'commands-sent');
 assert.equal(begun,1);
 assert.equal(commands.filter(cmd=>cmd==='ME1').length,1);
 assert.ok(commands.lastIndexOf('ZE')>commands.indexOf('ME1'));
});

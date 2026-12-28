'use strict';
// R-20261213-009. Exercise the actual compiler, runner and identity whitelist against
// an in-memory TCP adapter only. The frames below are synthetic, not bench data.
const test=require('node:test');
const assert=require('node:assert/strict');
const k=require('../integrations/dkds-native/kxci-measurement.js');
const h=require('../integrations/dkds-native/hardware-capabilities.js');
const protocol=require('../integrations/dkds-native/kxci-protocol.js');
const {createIdentityController}=require('../integrations/dkds-native/identity-core.js');
const slot=channel=>({family:'SMU',channel,type:'SMU',physicalType:'SMU',physicalIdentityVerified:true,
 ratingsVerified:true,powerClass:'medium',preamplifier:false});
const hardware={inventory:{physicalModelsVerified:true,hardwareLimitsVerified:true,slots:[slot(1),slot(2),
 {family:'PMU',channel:1,type:'PMU',rpmCount:0,rpmChannels:[],physicalIdentityVerified:true,ratingsVerified:true}]},capabilities:h};
const scope={pageId:'test',routineId:'r'};
const routine=(input,repeat=1)=>({executionMode:'routine',repeat,stages:[{scope,input}]});
const authorize='CONFIRM_WIRING_AND_OUTPUT';
const smuPulse={executionMode:'smu-pulse',drain:'SMU1',gate:'SMU2',settings:{start:-0.5,stop:1,points:2,
 onMs:5,offMs:20,drainLimitA:0.001,gate:true,gateV:-2,gateLimitA:0.001}};
const timed={executionMode:'smu-timed',smuTimed:{cycles:1,signals:[{terminal:'D',quantity:'Current'}],
 channels:[{role:'drain',resource:'SMU1',mode:'voltage',levels:[-0.5],limit:0.001}],
 plan:{channels:1,signals:1,segments:[{durationMs:20,firstReadMs:7,readings:1}],readsPerCycle:1,
  ranges:{D:{rangeA:0.001,preamp:false}},plc:0.01,readMs:11,stepMs:11}}};
const cap=(input,smuOv)=>({...input,instrumentSettings:{smuOv}});
const comp={pmuComp:{short:true,offset:true}};
const compensation=[':PMU:CONNECTION:COMP 1, 1, 1',':PMU:CONNECTION:COMP 1, 3, 1'];
const pulseSettings={terminal:'D',channel:'1',rangeV:'10',loadOhms:'1000000',sweep:'amplitude',fixedV:'0',
 start:'0.5',stop:'1',step:'0.5',widthUs:'500',periodUs:'1000',riseUs:'10',fallUs:'10',delayUs:'0',
 holdUs:'0',baseDelayUs:'0',windowStartUs:'100',windowTimeUs:'300',pulseCount:'1',mode:'spot',
 rateHz:'1000000',currentRangeA:'',rangePolicy:'fixed',prePercent:'0',postPercent:'0',testMode:'sweep'};
function pulse({automatic=false,segmented=false,compensate=true}={}){
 const settings={...pulseSettings,loadOhms:automatic?'auto':'1000000'};
 const summary=segmented?{segments:[{levels:{},summary:{points:2}},
  {levels:{start:'0.1',stop:'0.2',step:'0.1'},summary:{points:2}}]}:{points:2};
 return {executionMode:'pulse',settings,summary,resource:'PMU1-1',wiringConfirmed:true,
  ...(compensate?{instrumentSettings:comp}:{})};
}

async function setup(options={}){
 const sent=[];
 let init=0;
 const lease={begun:0,ended:0};
 const inventory=['SMU1','SMU2','PMU1'].map((name,i)=>'slotno:'+(i+1)+',name:'+name+',model:'+
  (i===2?'4225-PMU':'KISMU4200')+',serialno:TEST'+(i+1)+',hwver:1.0,fwver:1.0,caldate:Jan 01, 2025,caldue:Jan 01, 2026').join(',');
 const reply=value=>({base64:btoa(value+'\0')});
 const tcp={open:async()=>({sessionId:'mock-session'}),close:async()=>{},exchange:async payload=>{
  const frame=atob(payload.base64);
  assert.ok(frame.endsWith('\0'));
  const c=frame.slice(0,-1);sent.push(c);
  if(c.startsWith('GD DKTSsmu ')&&options.badKultSignature)return reply('wrong,double,input;');
  if(c==='*IDN?')return reply('KI4200A,TEST1,V1.14');
  if(c==='*OPT?')return reply('SMU1,SMU2,PMU1');
  if(c===protocol.INSTRUMENT_INFO_REQUEST.slice(0,-1))return reply(inventory);
  if(c===protocol.REMOTE_MODULE_INFO_REQUEST.slice(0,-1))return reply('ACK');
  if(c==='GN result')return reply('');
  if(c===protocol.SYSTEM_INFO_REQUEST.slice(0,-1))return reply('serialno:TEST1,swver:X,platformver:Y,clariusver:V1.14');
  if(c==='SP'||c===':PMU:TEST:STATUS?')return reply('0');
  if(c==='TI1')return reply('NAI+2.0000E-05');
  if(c.startsWith(':PMU:INIT '))init++;
  if(c.startsWith(':PMU:CONNECTION:COMP ')&&init===options.failCompOnInit)return reply('ERROR');
  if(c===':PMU:DATA:COUNT? 1')return reply(String(options.rowCount??2));
  if(c.startsWith(':PMU:DATA:GET 1,')){
   const row='1,1E-3,0.00001,0';
   return reply(Array(Number(c.split(',')[2])).fill(row).join(';'));
  }
  return reply('ACK');
 }};
 const controller=createIdentityController(tcp,protocol);
 await controller.connect({host:'mock.invalid'});
 const state=await controller.inspectModules();
 assert.equal(state.inventory?.physicalModelsVerified,true,state.inventoryError);
 assert.equal(state.inventory?.hardwareLimitsVerified,true,state.inventoryError);
 sent.length=0;
 const runner=k.createRunner({controller,execution:{begin(){lease.begun++;return {end(){lease.ended++;}};}},wait:async()=>{},
  onProgressSignal:options.onProgressSignal,onProgress:options.onProgress});
 const start=input=>runner.start(input,{capabilities:h,inventory:state.inventory},authorize);
 return {sent,controller,runner,lease,start,run:async input=>{start(input);return runner.waitForCompletion();}};
}
function verifyEveryInit(sent,count){
 const commands=sent.filter(c=>c!=='SP'),positions=commands.flatMap((c,i)=>c.startsWith(':PMU:INIT ')?[i]:[]);
 assert.equal(positions.length,count);
 for(const i of positions)assert.deepEqual(commands.slice(i+1,i+3),compensation);
 assert.equal(commands.filter(c=>c.startsWith(':PMU:CONNECTION:COMP ')).length,2*count);
}

test('every segment gets compensation after initialization, including repeated routines',async()=>{
 const c=k.compileSweep(pulse({segmented:true}),hardware);
 for(const child of c.pulse.programs)verifyEveryInit(child.setup,1);
 const f=await setup();
 const result=await f.run(routine(pulse({segmented:true}),2));
 assert.equal(result.state,'completed',result.error);
 verifyEveryInit(f.sent,4);
 assert.equal(result.totalRows,8);
 assert.equal(f.sent.filter(c=>c===':PMU:EXECUTE').length,4);
 const off=await setup(),uncompensated=await off.run(pulse({segmented:true,compensate:false}));
 assert.equal(uncompensated.state,'completed',uncompensated.error);
 assert.equal(off.sent.some(c=>c.startsWith(':PMU:CONNECTION:COMP ')),false);
});
test('a rejected compensation leaves the second segment untriggered and requests output off',async()=>{
 const f=await setup({failCompOnInit:2}),result=await f.run(pulse({segmented:true}));
 assert.equal(result.state,'failed');
 assert.match(result.error,/CONNECTION:COMP/);
 assert.equal(f.sent.filter(c=>c===':PMU:EXECUTE').length,1);
 assert.equal(f.sent.filter(c=>c===':PMU:OUTPUT:STATE 1,0').length,2);
 assert.equal(result.totalRows,2);
});
test('SMU pulse and timed KULT paths check assigned channels and reject an unverified OV before any command',async()=>{
 const f=await setup();
 for(const input of [smuPulse,timed,routine(timed)]){
  assert.doesNotThrow(()=>k.compileSweep(input,hardware));
  assert.throws(()=>f.start(cap(input,{SMU1:'0.2'})),/SMU1.*超过.*0\.2 V/);
  assert.throws(()=>f.start(cap(input,{SMU1:'3'})),/KULT.*SMU1.*过压/);
 }
 assert.throws(()=>f.start(cap(smuPulse,{SMU2:'1'})),/SMU2.*2 V.*超过.*1 V/);
 assert.throws(()=>f.start(routine(cap(timed,{SMU1:'0'}))),/SMU1.*超过.*0 V/);
 assert.throws(()=>f.start(routine(cap(timed,{SMU1:'5'}))),/KULT.*SMU1.*过压/);
 assert.deepEqual(f.sent,[]);
 const unused=k.compileSweep(cap(timed,{SMU2:'0.1'}),hardware);
 assert.equal(unused.smuPulse.setup.some(c=>c.startsWith('OV ')),false);
 assert.equal(unused.instrumentSettings?.overvoltage?.length||0,0);
});
test('duplicate logical terminals cannot hide the earlier KULT channel or its OV',async()=>{
 const f=await setup(),t=timed.smuTimed,first=t.channels[0];
 const duplicate={...timed,smuTimed:{...t,plan:{...t.plan,channels:2},channels:[first,{...first,resource:'SMU2'}]}};
 assert.throws(()=>f.start(cap(duplicate,{SMU1:'0.2'})),/端子重复.*过压/);
 for(const change of [{role:'unknown'},{mode:'unknown'}]){
  assert.throws(()=>f.start({...timed,smuTimed:{...t,channels:[{...first,...change}]}}),/端子或源模式无效/);
 }
 assert.deepEqual(f.sent,[]);
 assert.equal(f.lease.begun,0);
});
test('SMU timed current mode checks the voltage compliance, not the commanded current',()=>{
 const t={...timed,smuTimed:{...timed.smuTimed,channels:[{...timed.smuTimed.channels[0],mode:'current',limit:5,levels:[0.001]}]}};
 assert.throws(()=>k.compileSweep(cap(t,{SMU1:'1'}),hardware),/SMU1.*5 V.*超过.*1 V/);
});
test('an unverified automatic probe is previewable, never a live lease, including later stages and secondary channels',async()=>{
 const auto=pulse({automatic:true}),seg=pulse({automatic:true,segmented:true});
 assert.equal(k.compilePulse(auto,hardware).canExecute,false);
 const secondary={...auto,resource:'PMU1-2',settings:{...auto.settings,terminal:'G',channel:'2'}};
 const pair={...pulse(),secondary};
 const mixed={...routine(pulse()),stages:[{scope,input:pulse()},{scope:{...scope,pageId:'p2'},input:seg}]};
 const f=await setup();
 for(const input of [auto,seg,pair,mixed]){
  const c=k.compileSweep(input,hardware);
  assert.equal(c.canExecute,false);
  assert.match(c.blockedReason,/PMU 自动负载.*已阻止输出.*已知负载/);
  if(input===mixed)assert.match(c.blockedReason,/流程阶段 2/);
  if(input===auto){
   assert.equal(c.pulse.autoLoads[0].probeV,0.05);
   assert.equal(c.pulse.autoLoads[0].probe.bursts,8);
  }
  assert.throws(()=>f.start(input),/PMU 自动负载.*已阻止输出/);
 }
 assert.deepEqual(f.sent,[]);
 assert.deepEqual(f.lease,{begun:0,ended:0});
 assert.equal(f.runner.status().state,'idle');
 const fixed=await f.run(pulse());
 assert.equal(fixed.state,'completed',fixed.error);
 assert.deepEqual(f.lease,{begun:1,ended:1});
 assert.equal(f.sent.includes(':PMU:PULSE:TRAIN 1,0,0.05'),false);
 await assert.rejects(f.controller.measurementExchange(':PMU:LOAD 1,1000'),/白名单/);
});
test('global and stage protections combine without weakening either cap or duplicating compensation',()=>{
 const strict={SMU1:'0.2'},loose={SMU1:'5'};
 for(const [outer,inner] of [[strict,loose],[loose,strict]]){
  assert.throws(()=>k.compileSweep(cap(routine(cap(timed,inner)),outer),hardware),/SMU1.*超过.*0\.2 V/);
 }
 const split={...routine({...pulse({segmented:true}),instrumentSettings:{pmuComp:{offset:true}}}),
  instrumentSettings:{pmuComp:{short:true,offset:true}}};
 for(const child of k.compileSweep(split,hardware).stages[0].compiled.pulse.programs)verifyEveryInit(child.setup,1);
 const listed={...smuPulse,settings:{...smuPulse.settings,segments:[
  {start:0,stop:0,points:1,step:0},{start:-3,stop:-3,points:1,step:0}]}};
 assert.throws(()=>k.compileSweep(cap(listed,{SMU1:'2'}),hardware),/SMU1.*3 V.*超过.*2 V/);
});
test('paired channels on two cards choose each card’s lowest channel, once per initialization',()=>{
 const hw={...hardware,inventory:{...hardware.inventory,slots:[...hardware.inventory.slots,{...hardware.inventory.slots[2],channel:2}]}};
 const primary=pulse(),secondary={...pulse(),resource:'PMU2-2',settings:{...pulseSettings,terminal:'G',channel:'2'}};
 const paired=k.compileSweep({...primary,secondary},hw).pulse;
 const at=paired.setup.indexOf(':PMU:INIT 0');
 assert.ok(at>=0);
 assert.deepEqual(paired.setup.slice(at+1,at+5),[...compensation,':PMU:CONNECTION:COMP 3, 1, 1',':PMU:CONNECTION:COMP 3, 3, 1']);
});
test('routine rows retain only stage identity, while complete settings stay on the stage and live rows stay in the current cycle',async()=>{
 const signals=[],snapshots=[];
 const f=await setup({onProgressSignal:(...args)=>signals.push(args.length),onProgress:state=>snapshots.push(state)});
 const r=routine(pulse(),2),details={large:'x'.repeat(16384)};
 r.stages[0].scope={...scope,stageKey:'s1',settings:details,stageIndex:9,routineCycle:9,pageName:'P1'};
 const result=await f.run(r);
 assert.equal(result.state,'completed',result.error);
 assert.ok(signals.length>0&&signals.every(n=>n===0));
 assert.equal(signals.length,snapshots.length);
 const cycle2=snapshots.find(s=>s.currentStage?.routineCycle===2&&s.totalRows===2);
 assert.ok(cycle2);
 assert.deepEqual(cycle2.liveRows,[]);
 assert.equal(cycle2.currentStage.settings.large,details.large);
 assert.equal(result.stageResults.length,2);
 assert.ok(result.stageResults.every(s=>s.settings.large===details.large&&s.pageName==='P1'));
 assert.deepEqual(result.rows.map(r=>[r.sequence,r.stageSequence,r.routineCycle,r.stageIndex]),[[1,1,1,1],[2,2,1,1],[3,1,2,1],[4,2,2,1]]);
 assert.ok(result.rows.every(r=>r.pageId==='test'&&r.stageKey==='s1'&&r.routineId==='r'&&!('settings' in r)));
 const page=f.runner.status(1,{rowsOnly:true});
 assert.deepEqual(page.rows,result.rows.slice(1));
 assert.deepEqual(page.stageResults,[]);
 assert.equal(page.nextCursor,4);
 assert.equal(page.totalRows,4);
 assert.equal(page.state,'completed');
 assert.equal(page.shutdown,'commands-sent');
 assert.equal(page.finishedAt,result.finishedAt);
});
test('signal-only progress permits bounded cursor reads without a live snapshot or lost records',async()=>{
 const slices=[],windows=[];
 let f;
 f=await setup({rowCount:5000,onProgressSignal(){
  const page=f.runner.status(0,{rowsOnly:true});
  slices.push([page.rows.length,page.nextCursor,page.liveRows.length]);
  windows.push(f.runner.status(0).liveRows.length);
 }});
 const input=pulse();
 input.settings.pulseCount='2500';
 input.settings.rateHz='10000';
 const result=await f.run(input);
 assert.equal(result.state,'completed',result.error);
 assert.ok(slices.length>0&&slices.every(([count,next,live])=>count<=250&&count===next&&live===0));
 assert.equal(Math.max(...windows),4096);
 let cursor=0;
 while(cursor<result.totalRows){
  const page=f.runner.status(cursor,{rowsOnly:true});
  assert.ok(page.rows.length>0&&page.rows.length<=250);
  for(const row of page.rows)assert.equal(row.sequence,++cursor);
  assert.equal(page.nextCursor,cursor);
 }
 assert.equal(cursor,5000);
});

test('actual in-memory 4200A controller gates PMU TI by exact single planned query before EXECUTE',async()=>{
 const {controller,sent}=await setup();
 const program=k.compileSweep(pulse(),hardware).pulse;
 controller.beginSystemProgram(program);
 await assert.rejects(controller.measurementExchange('TI1',true),/只允许已规划/);
 controller.endSystemProgram();
 const opted={...program,drainPreTriggerRead:'TI1',reads:[...program.reads,'TI1']};
 controller.beginSystemProgram(opted);
 await assert.rejects(controller.measurementExchange('TI2',true),/只允许已规划/);
 assert.match(await controller.measurementExchange('TI1',true),/^NAI/);
 await assert.rejects(controller.measurementExchange('TI1',true),/只允许已规划/);
 controller.endSystemProgram();
 controller.beginSystemProgram(opted);
 await controller.measurementExchange(':PMU:EXECUTE');
 await assert.rejects(controller.measurementExchange('TI1',true),/只允许已规划/);
 controller.endSystemProgram();
 assert.deepEqual(sent,['TI1',':PMU:EXECUTE']);
});

test('PMU transport accepts only the exact planned range once and only before trigger',async()=>{
 const {controller,sent}=await setup();
 const program={...k.compileSweep(pulse(),hardware).pulse,drainRangeCommand:'RI 1,0.001,0.001'};
 controller.beginSystemProgram(program);
 await assert.rejects(controller.measurementExchange('RI 2,0.001,0.001'),/设定一次/);
 await assert.rejects(controller.measurementExchange('RG 1,1E-7'),/设定一次/);
 await controller.measurementExchange(program.drainRangeCommand);
 await assert.rejects(controller.measurementExchange(program.drainRangeCommand),/设定一次/);
 controller.endSystemProgram();
 controller.beginSystemProgram(program);
 await controller.measurementExchange(':PMU:EXECUTE');
 await assert.rejects(controller.measurementExchange(program.drainRangeCommand),/设定一次/);
 controller.endSystemProgram();
 assert.deepEqual(sent,[program.drainRangeCommand,':PMU:EXECUTE']);
});

test('SMU pulse and list-pulse wrong ABI report their own GD and never emit EX',async()=>{
 const listed={...smuPulse,settings:{...smuPulse.settings,segments:[{start:0,stop:0,points:1,step:0},{start:-0.3,stop:-0.3,points:1,step:0}]}};
 for(const [p,mod] of [[smuPulse,'Smupulse'],[listed,'Smupulselist']]){
  const f=await setup({badKultSignature:true}),r=await f.run(p);assert.equal(r.state,'failed');assert.ok(r.error.includes('GD DKTSsmu '+mod));assert.match(r.error,/接口不匹配/);assert.match(r.error,/插件管理器 → Keithley 4200A/);
  assert.ok(f.sent.includes('GD DKTSsmu '+mod));assert.equal(f.sent.filter(c=>c.startsWith('EX ')).length,0);
 }
});

'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
function load(){
 const modules=new Map(),window={DKDSPluginModules:{define:(_o,n,a)=>modules.set(n,a),require:(_o,n)=>modules.get(n)}};
 for(const name of ['hardware-capabilities','measurement-plan','model','measurement-runtime','kxci-measurement'])
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../integrations/dkds-native',name+'.js'),'utf8'),{window,console});
 return {m:modules.get('model'),r:modules.get('measurementRuntime'),planner:modules.get('dkts-plan'),
  k:modules.get('dkts-kxci-measurement'),capabilities:modules.get('dkts-capabilities')};
}
const event=(terminal,quantity='Current')=>({terminal,quantity});
const data=x=>JSON.parse(JSON.stringify(x));
function fixture({engine='native-list',drain=true}={}){
 const mods=load(),{m,capabilities}=mods;
 let state=m.add(m.validate(m.initial()),'smu-list-pulse');
 state=m.edit(state,'G',{resource:'SMU2'});
 state=m.edit(state,'B',{resource:'SMU3'});
 if(!drain)state=m.edit(state,'D',{resource:'None'});
 const page=state.pages.find(p=>p.id===state.activeId),t=page.timing;
 // A page saved before the timing table: chosen terminals, no ticks.
 delete t.listTable;t.sampleStepS='0.1';for(const row of t.segments)delete row.read;
 t.listEngine=engine;t.listFollowers=drain?['B','D']:['B'];t.listDelayMs='125';
 Object.assign(t.segments[0].bias,{G:'0.4',B:'-0.25',D:drain?'0.05':'0'});
 Object.assign(t.segments[1].bias,{G:'-0.2',B:'0.12',D:drain?'0.05':'0'});
 t.events=(drain?['G','B','D']:['G','B']).flatMap(role=>['Current','Voltage'].map(quantity=>event(role,quantity)));
 const hardware={inventory:{physicalModelsVerified:true,hardwareLimitsVerified:true,slots:[1,2,3].map(channel=>(
  {family:'SMU',channel,type:'SMU',physicalType:'SMU',physicalIdentityVerified:true,ratingsVerified:true,powerClass:'medium',preamplifier:false}))},capabilities};
 return {...mods,page,t,state,hardware,toInput:()=>mods.r.pageToBasicProgram(page,m)};
}
test('separate time template defaults to a safe editable two-step table',()=>{
 const {m,state,page}=fixture();
 const own=m.add(m.validate(m.initial()),'smu-list-pulse').pages.at(-1);
 assert.equal(own.kind,'time');
 assert.equal(m.parentOf(own),'time');
 assert.deepEqual(data(m.smuListPulseSelection(own.timing)),{master:'G',followers:['D'],terminals:['G','D'],engine:'timed',delayMs:null});
 assert.notStrictEqual(own.timing.segments[0],own.timing.segments[1]);
 assert.equal(Array.from(m.testCategories(m.KINDS).find(c=>c.id==='time').kinds).some(t=>t.id===m.displayTemplateOf(own)),true);
 assert.equal(m.templateSnapshot(state,'test',page.id).pages[0].timing.listEngine,'native-list');
 const changed=m.editTiming(state,{listDelayMs:'321'});
 assert.equal(changed.pages.at(-1).timing.listDelayMs,'321');
});
test('three distinct signed native lists, nonzero return and fixed follower, one indexed run',()=>{
 const {m,t,toInput,planner,hardware}=fixture();
 t.cycles='2';
 // Per-row software duration isn't a claim in native list mode.
 t.segments[0].durationS='not applicable';
 assert.equal(m.timedSummary('time',t).durationS,null);
 const input=toInput();
 assert.equal(input.executionMode,'system');
 assert.equal(input.smuListPulse.physicalSync,false);
 assert.deepEqual(data(input.timeList),{timestampRole:'gate',segmentIndices:[1,2,3,4]});
 const plan=planner.normalizeSweepProgram(input,hardware);
 assert.equal(plan.loops,1);
 assert.deepEqual(Array.from(plan.xSweep.segments,row=>[row.startV,row.delayMs]),[[.4,125],[-.2,125],[.4,125],[-.2,125]]);
 assert.deepEqual(data(plan.listFollowers.body.values),[-.25,.12,-.25,.12]);
 assert.deepEqual(data(plan.listFollowers.drain.values),[.05,.05,.05,.05]);
 assert.deepEqual(data(input.requestedOutputs),['Ig','Vg','Ib','Vb','Id','Vd']);
});
test('G/B pair is sufficient; unused role is never synthesized as a drain',()=>{
 const {page,toInput,planner,hardware}=fixture({drain:false});
 page.terminals.find(p=>p.logical==='D').resource='SMU1'; // globally mapped but not selected
 const input=toInput();
 assert.equal(input.sweepProgram.terminals.drain,'None');
 assert.equal(input.timeList.timestampRole,'gate');
 assert.doesNotThrow(()=>planner.normalizeSweepProgram(input,hardware));
 const implicit=data(input);delete implicit.smuListPulse;
 assert.throws(()=>planner.normalizeSweepProgram(implicit,hardware),/漏极/);
});
test('opt-in timed path shares exactly one existing Smutimed call with master first',()=>{
 const {k,hardware,toInput,t}=fixture({engine:'timed'});
 t.segments[0].durationS='0.701';
 t.segments[1].durationS='0.903';
 const input=toInput(),compiled=k.compileSweep(input,hardware);
 assert.equal(input.executionMode,'smu-timed');
 assert.equal(input.smuListPulse.timingMode,'instrument-timer-sequential');
 assert.deepEqual(Array.from(input.smuTimed.channels,x=>x.role),['gate','body','drain']);
 assert.deepEqual(Array.from(compiled.smuPulse.timed.plan.segments,x=>x.durationMs),[701,903]);
 assert.deepEqual(Array.from(compiled.smuPulse.timed.signals,x=>x.code),[0,1,2,3,4,5]);
 assert.equal(compiled.smuPulse.setup.filter(command=>command.startsWith('EX DKTSsmu Smutimed(')).length,1);
 assert.ok(compiled.smuPulse.cleanup.includes('ZE'));
});
test('follower formula uses selected master only and verifies matching source units',()=>{
 const {t,toInput}=fixture();
 t.biasRelations={B:{source:'G',formula:'-2*getx()+0.1'}};
 assert.deepEqual(data(toInput().sweepProgram.listFollowers.body),[-.7,.5]);
 t.biasRelations.B.source='D';
 assert.throws(toInput,/只能引用主通道/);
 t.biasRelations.B.source='G';t.sourceModes.B='current';
 assert.throws(toInput,/不能混用/);
});
test('bad selection, topology, duration, signal or A/V limit fail before output',()=>{
 for(const change of [
  ({t})=>{t.listFollowers=['B','B'];},
  ({t})=>{t.listFollowers=['G'];},
  ({t})=>{t.listFollowers=['S'];},
  ({t})=>{t.segments=[];},
  ({t})=>{t.listDelayMs='6554';},
  ({t})=>{t.listDelayMs='12.5';},
  ({t})=>{t.cycles='2049';},
  ({t})=>{t.segments[0].bias.D='300';},
  ({t})=>{t.events.push(event('S'));},
  ({t})=>{t.events.splice(0,1,event('G','Temperature'));},
  ({t})=>{t.segments[0].bias.S='0.5';},
  ({page})=>{page.terminals.find(p=>p.logical==='B').resource='PMU1-2';},
  ({page})=>{page.terminals.find(p=>p.logical==='B').resource='SMU2';},
  ({page})=>{page.terminals.find(p=>p.logical==='B').resource='SMU9';}
 ]){const f=fixture();change(f);assert.throws(f.toInput,undefined,change.toString());}
 const timed=fixture({engine:'timed'});timed.t.segments[0].durationS='0.001';assert.throws(timed.toInput,/at least/);
});
test('actual populated SMU ratings still gate the native and timed paths',()=>{
 const {hardware,t,toInput,planner}=fixture();
 t.segments[0].bias.B='200';
 t.sourceModes.B='current';t.voltageLimitsV.B='100';t.segments[0].currentBias.B='0.25';
 assert.throws(()=>planner.normalizeSweepProgram(toInput(),hardware));
 const timed=fixture({engine:'timed'});
 timed.hardware.inventory.slots.find(s=>s.channel===3).ratingsVerified=false;
 assert.throws(()=>timed.k.compileSweep(timed.toInput(),timed.hardware),/额定值/);
});

test('two repeated native pulse pairs reach one real executor start with the selected master and verified cleanup',async()=>{
 const {k,t,toInput,hardware}=fixture({drain:false});
 t.cycles='2';
 const run=k.compileSweep(toInput(),hardware);
 assert.equal(run.canExecute,true);
 assert.equal(run.measurementChannel,2);
 assert.equal(run.system.timestamp,'CH2T');
 assert.equal(run.system.count,4);
 assert.equal(run.system.cycles,1);
 const calls=[],rows=[];
 const liquid=new Map([["DO 'CH2T'",'0,0.23,0.52,0.78'],
  ["DO 'V2'",'N0.398,N-0.199,N0.397,N-0.198'],["DO 'I2'",'N2e-9,N-1e-9,N3e-9,N-2e-9'],
  ["DO 'V3'",'N-0.249,N0.119,N-0.247,N0.120'],["DO 'I3'",'N-4e-9,N5e-9,N-6e-9,N7e-9']]);
 const trace=await k.executeSystemTask(run.system,{command:async c=>{
  calls.push(c);
  if(c==='SP')return calls.includes('ME1')?'1':'0';
  if(c.startsWith('DO ')){assert.ok(liquid.has(c),c);return liquid.get(c);}
  return '';
 },wait:async()=>{},cancelled:()=>false,onBatch:p=>rows.push(...p),onPreview:()=>{}});
 assert.equal(trace.state,'completed',trace.error);
 assert.equal(trace.shutdown,'commands-sent');
 assert.equal(calls.filter(x=>x==='ME1').length,1);
 assert.ok(calls.includes('VL2,1,0.01,0.4,-0.2,0.4,-0.2'));
 assert.ok(calls.includes('VL3,0,0.01,-0.25,0.12,-0.25,0.12'));
 assert.ok(!calls.some(x=>/^(DV|TI|TV|EX)/.test(x)));
 assert.ok(calls.includes('ZE'));
 assert.deepEqual(rows.map(r=>r.timeSegment),[1,2,3,4]);
 assert.deepEqual(rows.map(r=>r.bodyCurrentA),[-4e-9,5e-9,-6e-9,7e-9]);
 assert.deepEqual(rows.map(r=>r.bodyVoltageV),[-.249,.119,-.247,.120]);
});

test('native cancel and command failure never silently switch to point or timed execution',async()=>{
 for(const cancel of [true,false]){
  const {k,toInput,hardware}=fixture();
  const run=k.compileSweep(toInput(),hardware),calls=[],rows=[];
  let requested=false;
  const result=await k.executeSystemTask(run.system,{command:async c=>{
   calls.push(c);
   if(c==='ME1'){if(cancel)requested=true;else throw Error('simulated device rejected start');}
   if(c==='SP')return '0';
   if(c.startsWith('DO ')||c.startsWith('RD '))throw Error('simulated unavailable partial read');
   return '';
  },wait:async()=>{},cancelled:()=>requested,onBatch:v=>rows.push(...v),onPreview:()=>{}});
  assert.equal(result.state,cancel?'stopped':'failed');
  assert.equal(calls.filter(x=>x==='ME1').length,1);
  assert.ok(calls.includes('ME4'));
  assert.ok(calls.includes('ZE'));
  assert.ok(!calls.some(c=>/^(DV|TI|TV|EX)/.test(c)));
  assert.equal(rows.length,0);
 }
});

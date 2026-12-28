'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),{execFileSync}=require('node:child_process');
function fixture(kind,preamp){
 const mods=new Map(),window={DKDSPluginModules:{define:(_o,n,a)=>mods.set(n,a),require:(_o,n)=>mods.get(n)}};
 for(const name of ['hardware-capabilities','measurement-plan','model','measurement-runtime','kxci-measurement'])
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../integrations/dkds-native',name+'.js'),'utf8'),{window,console});
 const m=mods.get('model'),k=mods.get('dkts-kxci-measurement'),r=mods.get('measurementRuntime'),type=preamp?'SMUPA':'SMU';
 let state=m.add(m.validate(m.initial()),kind);state=m.edit(state,'G',{resource:'SMU2'});state=m.edit(state,'B',{resource:'SMU3'});
 const page=state.pages.find(p=>p.id===state.activeId),t=page.timing;
 if(t.segments.length===1)t.segments.push(JSON.parse(JSON.stringify(t.segments[0])));
 t.cycles='2';t.sampleStepS='1';t.integrationPreset='medium';
 t.events=['D','G','B'].flatMap(terminal=>['Current','Voltage'].map(quantity=>({...t.events[0],terminal,quantity})));
 ['D','G','B'].forEach(role=>{page.terminals.find(x=>x.logical===role).compliance=preamp&&role==='D'?'1e-9':'1e-6';});
 t.segments.forEach((row,i)=>{row.durationS='2';row.bias.D=i?'0.1':'-0.1';row.bias.G=i?'-0.3':'0.3';row.bias.B='0';if(kind==='smu-list-pulse')row.read='Id,Vd,Ig,Vg,Ib,Vb';});
 t.biasRelations={B:{source:'G',formula:'-2*getx()+0.1'}};
 const hardware={capabilities:mods.get('dkts-capabilities'),inventory:{physicalModelsVerified:true,hardwareLimitsVerified:true,slots:[1,2,3].map(channel=>({family:'SMU',channel,type,physicalType:type,physicalIdentityVerified:true,ratingsVerified:true,powerClass:'medium',preamplifier:preamp}))}};
 return {m,r,k,page,t,hardware,input:()=>r.pageToBasicProgram(page,m,'medium',()=>preamp)};
}
function decoded(program){
 const fields=program.moduleExecute.slice('EX DKTSsmu Smutimed('.length,-1).split(',');
 const cfg=fields[0].split(';').map(Number),segs=fields[2].split(';').map(Number),signals=fields[4].split(';').map(Number),opts=fields[6].split(';').map(Number);
 assert.equal(cfg.length,Number(fields[1]));assert.equal(segs.length,Number(fields[3]));return {cfg,segs,signals,opts,token:Number(fields[8])};
}
function assertDeadline(program){
 // Exact UTM ABI-1 invariant in Smutimed.c, not a mere host-side duration assertion.
 const {segs,signals,opts}=decoded(program),width=3+opts[0];
 for(let i=0;i<segs.length;i+=width){
  const [dur,first,count]=segs.slice(i,i+3);
  if(count)assert.ok(first+(count-1)*opts[5]+opts[4]*signals.length<=dur+1e-9,
   'Host schedule is rejected by Smutimed: '+JSON.stringify({dur,first,count,step:opts[5],readest:opts[4],signals:signals.length}));
 }
}
const simulator=process.env.DKTS_SMU_UTM_SIMULATOR;
async function actualFixture(k,input,hardware,compiled){
 if(!simulator)return;
 const p=compiled.smuPulse;
 const wireResult=JSON.parse(execFileSync('python3',[simulator],{input:JSON.stringify(p.moduleExecute),encoding:'utf8'}));
 assert.equal(wireResult.rc,0,'actual production C ABI check failed');assert.equal(wireResult.receipt,p.token);
 assert.equal(wireResult.skipped,0);
 const commands=[];const sig=p.signature.split(';').map(v=>v.replaceAll(':',',')).join(';');
 const controller={status:()=>({phase:'connected'}),beginSystemProgram(){},endSystemProgram(){},async measurementExchange(cmd){
  commands.push(cmd);if(cmd==='SP')return '0';if(cmd===p.description)return sig;if(cmd===p.moduleExecute)return 'ACK';
  if(cmd==='GN receipt')return String(wireResult.receipt);if(cmd==='GN skipped')return String(wireResult.skipped);
  const g=/^GN (rv|rt|rd|et|ed) (\d+)$/.exec(cmd);if(g){const data=wireResult[g[1]].slice(0,Number(g[2]));return data.join(';');}
  return 'ACK';
 }};
 const runner=k.createRunner({controller,execution:{begin(){return{end(){}}}},wait:async()=>{}});
 runner.start(input,hardware,'CONFIRM_WIRING_AND_OUTPUT');const end=await runner.waitForCompletion();
 assert.equal(end.state,'completed',end.error);assert.equal(end.totalRows,p.count);assert.equal(end.shutdown,'commands-sent');
 const rows=runner.status(0).rows;assert.equal(rows.length,p.count);assert.equal(commands.filter(c=>c===p.moduleExecute).length,1);
 assert.deepEqual(Array.from(rows,x=>x.timeS),wireResult.rt.map(v=>v/1000));assert.ok(rows.every(x=>x.measurementCompleteness==='complete'));
 for(let i=0;i<rows.length;i++)for(let j=0;j<p.timed.signals.length;j++){
  const sig=p.timed.signals[j],key=sig.role+(sig.quantity==='Voltage'?'VoltageV':'CurrentA');
  assert.equal(rows[i][key],wireResult.rv[i*p.timed.signals.length+j]);
 }
}
for(const kind of ['time','smu-list-pulse']){
 test(kind+': different fixed range read estimates use the actual C ABI aggregate and preserve signed independent/formula levels',async()=>{
  const f=fixture(kind,true),input=f.input(),compiled=f.k.compileSweep(input,f.hardware),p=compiled.smuPulse;
  const {cfg,opts}=decoded(p);assert.equal(opts[1],2);assert.equal(cfg.length,18);
  const channels=p.timed.channels;assert.deepEqual(Array.from(channels.find(x=>x.role==='drain').levels),[-.1,.1]);
  assert.deepEqual(Array.from(channels.find(x=>x.role==='gate').levels),[.3,-.3]);
  assert.deepEqual(Array.from(channels.find(x=>x.role==='body').levels),[-.5,.7]);
  if(simulator){const c=JSON.parse(execFileSync('python3',[simulator],{input:JSON.stringify(p.moduleExecute),encoding:'utf8'}));assert.equal(c.rc,0,'production Smutimed rejected compiled wire');}
  assertDeadline(p);await actualFixture(f.k,input,f.hardware,compiled);
 });
 test(kind+': zero current is a valid bias on a plain SMU; fixed minimum range and voltage readback stay separate',async()=>{
  const f=fixture(kind,false),t=f.t;t.biasRelations={};t.sourceModes.G='current';t.voltageLimitsV.G='1';
  t.events=[{...t.events[0],terminal:'G',quantity:'Voltage'},{...t.events[0],terminal:'D',quantity:'Current'}];
  t.segments.forEach(row=>{row.currentBias.G='0';row.bias.G='0';if(kind==='smu-list-pulse')row.read='Vg, Id';});
  const input=f.input();assert.equal(input.smuTimed.plan.ranges.G.rangeA,1e-7);
  const compiled=f.k.compileSweep(input,f.hardware),p=compiled.smuPulse,{cfg}=decoded(p);
  const i=cfg.findIndex((v,i)=>i%6===0&&v===2);assert.equal(cfg[i+1],1);assert.equal(cfg[i+5],1e-7);
  assert.deepEqual(Array.from(p.timed.channels.find(x=>x.role==='gate').levels),[0,0]);
  assertDeadline(p);await actualFixture(f.k,input,f.hardware,compiled);
 });
}
for(const kind of ['time','smu-list-pulse']){
 test(kind+': Cycles honours the existing Smutimed 24-hour ABI limit before sending EX',()=>{
  const f=fixture(kind,false),t=f.t;t.biasRelations={};t.segments=t.segments.slice(0,1);
  t.segments[0].durationS='3600';t.segments[0].read='Id';t.events=[{...t.events[0],terminal:'D',quantity:'Current'}];t.sampleStepS='3600';t.cycles='24';
  const valid=f.input(),compiled=f.k.compileSweep(valid,f.hardware);assert.equal(compiled.smuPulse.timed.plan.cycleMs*valid.smuTimed.cycles,86400000);
  t.cycles='25';assert.throws(f.input,/24 小时/);
  assert.throws(()=>f.k.compileSweep({...valid,smuTimed:{...valid.smuTimed,cycles:25}},f.hardware),/24 小时/);
 });
}
test('native list uses signed current master and follower formula, independent V list and limited-auto, with true raw DO values',async()=>{
 const f=fixture('smu-list-pulse',false),t=f.t;t.listEngine='native-list';t.listDelayMs='125';
 t.sourceModes.G=t.sourceModes.B='current';t.voltageLimitsV.G=t.voltageLimitsV.B='1';t.biasRelations={B:{source:'G',formula:'-2*getx()+1e-6'}};
 t.segments.forEach((row,i)=>{row.currentBias.G=i?'-3e-6':'2e-6';row.bias.D=i?'0.15':'-0.1';});
 const drain=f.page.terminals.find(t=>t.logical==='D');Object.assign(drain,{compliance:'1e-5',rangeMode:'limited-auto',rangeValue:'1e-6',complianceMode:'custom'});
 const compiled=f.k.compileSweep(f.input(),f.hardware),p=compiled.system;
 assert.equal(p.count,4);assert.equal(p.cycles,1);assert.equal(p.timestamp,'CH2T');
 for(const cmd of ['IL2,1,1,0.000002,-0.000003,0.000002,-0.000003','IL3,0,1,-0.000003,0.000007,-0.000003,0.000007','VL1,0,0.00001,-0.1,0.15,-0.1,0.15','RG 1,0.000001'])assert.ok(p.setup.includes(cmd),cmd);
 const replies={"DO 'CH2T'":'0,0.2,0.5,0.7',"DO 'V1'":'N-0.099,N0.149,N-0.098,N0.148',"DO 'I1'":'N-1e-8,N2e-8,N-2e-8,N3e-8',"DO 'V2'":'N0.234,N-0.412,N0.235,N-0.413',"DO 'I2'":'N1.99e-6,N-2.98e-6,N1.98e-6,N-2.97e-6',"DO 'V3'":'N-0.132,N0.413,N-0.134,N0.414',"DO 'I3'":'N-2.99e-6,N6.99e-6,N-2.98e-6,N6.98e-6'};
 const calls=[],rows=[];const end=await f.k.executeSystemTask(p,{command:async c=>{calls.push(c);if(c==='SP')return calls.includes('ME1')?'1':'0';if(c.startsWith('DO ')){assert.ok(replies[c],c);return replies[c];}return'';},wait:async()=>{},cancelled:()=>false,onBatch:r=>rows.push(...r),onPreview:()=>{}});
 assert.equal(end.state,'completed',end.error);assert.equal(calls.filter(c=>c==='ME1').length,1);assert.ok(calls.includes('ZE'));
 assert.deepEqual(rows.map(r=>r.gateCurrentA),[1.99e-6,-2.98e-6,1.98e-6,-2.97e-6]);assert.deepEqual(rows.map(r=>r.bodyCurrentA),[-2.99e-6,6.99e-6,-2.98e-6,6.98e-6]);
 assert.deepEqual(rows.map(r=>r.drainVoltageV),[-.099,.149,-.098,.148]);assert.deepEqual(rows.map(r=>r.timeSegment),[1,2,3,4]);
 // The existing System Mode can't guarantee one fixed current range across a sweep.
 drain.rangeMode='fixed';assert.throws(()=>f.k.compileSweep(f.input(),f.hardware),/不能保证整个 sweep 固定档位/);
});

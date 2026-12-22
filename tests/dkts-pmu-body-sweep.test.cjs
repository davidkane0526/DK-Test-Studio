'use strict';
const test=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm'), path=require('node:path');
const dir=path.join(__dirname,'../integrations/dkds-native');
const k=require(path.join(dir,'kxci-measurement')),h=require(path.join(dir,'hardware-capabilities'));
const modules=new Map(),window={DKDSPluginModules:{define:(_o,n,a)=>modules.set(n,a),require:(_o,n)=>modules.get(n)}};
for(const f of ['hardware-capabilities','model','panel-dc'])vm.runInNewContext(fs.readFileSync(path.join(dir,f+'.js'),'utf8'),{window});
const model=modules.get('model'), {measuredPulsePartner,linkedPulseOutputs}=modules.get('dcPanel');
const hardware={inventory:{physicalModelsVerified:true,hardwareLimitsVerified:true,
 slots:[{family:'PMU',channel:1,type:'PMURPM',rpmCount:2,rpmChannels:[1,2],physicalIdentityVerified:true,ratingsVerified:true}]},capabilities:h};
const base={testMode:'sweep',terminal:'G',channel:'1',rangeV:'10',loadOhms:'1000000',
 sweep:'amplitude',fixedV:'0',start:'-0.3',stop:'0.3',step:'0.3',
 widthUs:'1',periodUs:'5',riseUs:'0.1',fallUs:'0.1',delayUs:'0',holdUs:'0',baseDelayUs:'0',
 windowStartUs:'0.2',windowTimeUs:'0.6',pulseCount:'1',mode:'waveform',rateHz:'10000000',
 currentRangeA:'0.00001',rangePolicy:'fixed',llec:'off',prePercent:'0',postPercent:'0',basePeakV:''};
const terminal={G:'PMU1-1',B:'PMU1-2',D:'SMU3'};
const make=role=>{
 const secondary={...model.pulseCompanion(base,'B',role),channel:'2',start:'0.6',stop:'-0.6',step:'-0.6',
  conditionV:'-0.2',currentRangeA:'0.00001',rangePolicy:'fixed',llec:'off',prePercent:'0',postPercent:'0',basePeakV:''};
 const settings={...base,secondary},other=model.pulseSecondarySettings(settings);
 return {executionMode:'pulse',settings,summary:model.timedSummary('pulse',settings),resource:terminal.G,wiringConfirmed:true,
  secondary:{settings:other,summary:model.timedSummary('pulse',other),resource:terminal.B,wiringConfirmed:true}};
};
test('ordinary G/B waveform pair compiles and keeps real signed V/I in the correct two roles',async()=>{
 const input=make('psweep'),p=k.compilePulsePair(input,hardware).pulse;
 assert.deepEqual(p.channels.map(c=>[c.resource,c.role]),[['PMU1-1','gate'],['PMU1-2','body']]);
 assert.deepEqual(p.reads.slice(1),p.channels.map(c=>c.countQuery));
 const resolve=t=>terminal[t.terminal],other=measuredPulsePartner(input.settings,resolve);
 assert.equal(linkedPulseOutputs('g',other).format(['I','V']),'Ig, Ib, Vg, Vb');
 assert.equal(measuredPulsePartner(input.settings,t=>t.terminal==='B'?'SMU3':resolve(t)),null);
 for(const bad of ['SMU3','PMU1-1'])assert.throws(()=>k.compilePulsePair({...input,secondary:{...input.secondary,resource:bad}},hardware));
 const rows=[],reads=[];
 const result=await k.executePulseTask(p,{command:async c=>{
  if(c.startsWith(':PMU:DATA:COUNT?'))return '2';
  if(c.startsWith(':PMU:DATA:GET ')){
   const ch=Number(c.split(' ')[1].split(',')[0]);reads.push(ch);
   return ch===1?'-0.3,-1E-9,0,0;0.3,1E-9,1E-7,0':'0.6,2E-9,0,0;-0.6,-2E-9,1E-7,0';
  }
  return c===':ERROR:LAST:GET'?'ACK':'0';
 },wait:async()=>{},cancelled:()=>false,onBatch:part=>rows.push(...part)});
 assert.equal(result.state,'completed');
 assert.deepEqual(reads,[1,2]);
 assert.deepEqual(rows.filter(r=>r.pulseResource===terminal.G).map(r=>[r.gateVoltageV,r.gateCurrentA]),[[-.3,-1e-9],[.3,1e-9]]);
 assert.deepEqual(rows.filter(r=>r.pulseResource===terminal.B).map(r=>[r.bodyVoltageV,r.bodyCurrentA]),[[.6,2e-9],[-.6,-2e-9]]);
 assert.ok(rows.every(r=>r.drainVoltageV===undefined&&r.drainCurrentA===undefined));
});
test('fixed B companion drives bias but does not advertise or request B samples',()=>{
 const input=make('condition'),p=k.compilePulsePair(input,hardware).pulse;
 assert.equal(p.channels[1].skipRead,true);
 assert.equal(measuredPulsePartner(input.settings,t=>terminal[t.terminal]),null);
 assert.deepEqual(p.reads.slice(1),[p.channels[0].countQuery]);
});

test('primary B emits and parses signed waveform readings only on a verified PMU route',async()=>{
 const runtimeSource=fs.readFileSync(path.join(dir,'measurement-runtime.js'),'utf8');
 const start=runtimeSource.indexOf('  function pulseSweepPlan('),end=runtimeSource.indexOf('  function smuPulseRouting',start);
 assert.ok(start>=0&&end>start);
 const settings={...base,terminal:'B',secondary:null,start:'-0.6',stop:'0.6',step:'0.6'};
 const select=resolvePulsePort=>new Function('resolvePulsePort','model',runtimeSource.slice(start,end)+';return pulseSweepPlan;')(resolvePulsePort,model);
 const page=resource=>({kind:'pulse',timing:settings,terminals:[{logical:'B',resource}]});
 for(const unmapped of ['None','GNDU','SMU3']){
  const route=select(resource=>resource)(page(unmapped));
  assert.equal(route.settings.testMode,'sweep');
  assert.equal(route.requiresPmu,'B');
  assert.equal(route.switched,false);
  assert.throws(()=>k.compilePulse({resource:unmapped,settings,summary:model.timedSummary('pulse',settings),wiringConfirmed:true},hardware));
 }
 const mapped=select(resource=>resource)(page(terminal.B));
 assert.equal(mapped.requiresPmu,'');
 const pulse=k.compilePulse({resource:mapped.resource,settings,summary:model.timedSummary('pulse',settings),wiringConfirmed:true},hardware).pulse;
 assert.equal(pulse.role,'body');
 const rows=[];
 const result=await k.executePulseTask(pulse,{command:async c=>{
  if(c.startsWith(':PMU:DATA:COUNT?')){assert.ok(c.endsWith('2'));return '2';}
  if(c.startsWith(':PMU:DATA:GET ')){assert.match(c,/GET 2,/);return '-0.6,-2E-9,0,0;0.6,2E-9,1E-7,0';}
  return c===':ERROR:LAST:GET'?'ACK':'0';
 },wait:async()=>{},cancelled:()=>false,onBatch:part=>rows.push(...part)});
 assert.equal(result.state,'completed');
 assert.deepEqual(rows.map(r=>[r.bodyVoltageV,r.bodyCurrentA]),[[-.6,-2e-9],[.6,2e-9]]);
 assert.ok(rows.every(r=>r.gateVoltageV===undefined&&r.drainVoltageV===undefined));
 assert.throws(()=>model.timedSummary('pulse',{...settings,testMode:'smu-sweep'}),/Body pulse requires a PMU port/);
 assert.throws(()=>model.timedSummary('retention',{...settings,readType:'legacy'}),/Select a valid pulse terminal/);
 const panel=fs.readFileSync(path.join(dir,'panel-pulse.js'),'utf8');
 assert.ok(panel.includes("if(logical==='B'&&!/^PMU[1-9]-[12]$/.test(port.resource))continue;"));
});

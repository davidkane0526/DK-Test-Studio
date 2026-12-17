'use strict';
// Exercise the plugin's registered planning entry point with no runtime,
// controller, worker, protocol, project or provider installed.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const dir=path.join(__dirname,'../integrations/dkds-native'),registry=new Map();
const window={DKDSPluginModules:{define:(id,key,value)=>registry.set(key,value),require:(id,key)=>registry.get(key)}};
for(const name of ['hardware-capabilities','measurement-plan','model','offline-parameters','offline-routine']){
 const file=path.join(dir,name+'.js');
 if(name==='offline-parameters'&&!fs.existsSync(file))continue;
 vm.runInNewContext(fs.readFileSync(file,'utf8'),{window},{filename:name});
}
const model=registry.get('model'),page=kind=>model.add(model.initial(),kind).pages.at(-1);
function run(p,left=65536){
 const result=registry.get('offlineRoutine').timingGrid(model,p,()=>assert.fail('unexpected runtime call'),left);
 if(!result.compiled)throw Object.assign(Error(result.issue.reason),{code:result.issue.code});
 assert.equal(result.synthetic,true);assert.equal(result.hardwareVerified,false);assert.equal(result.instrumentCompiled,false);
 assert.equal(result.canExecute,false);
 return JSON.parse(JSON.stringify(result));
}
const limit=err=>err.code==='FIXTURE_LIMIT';
const seg=(a,z,d,lo,hi)=>({startV:String(a),stopV:String(z),durationUs:String(d),measure:lo!=null,
 measureStartUs:String(lo??0),measureStopUs:String(hi??0)});
const block=(segments,n=1)=>({loops:String(n),segments});
const pair=(segments,n=1)=>({terminal:'G',channel:'2',mode:'waveform',arb:{blocks:[block(segments,n)]}});
test('programmed window grid is distinct from ADC estimates and exact duration, with no DUT data',()=>{
 for(const [kind,n,records,duration] of [['pund',17,18000,'9000'],['pe-loop',12,50000,'750000'],
   ['endurance',14,44784,'4000154000'],['prog-erase',2,31936,'224000'],['arb',1,100,'11000']]){
  const p=page(kind),before=JSON.stringify(p);
  const result=run(p,n),{x,samples,profile}=result;
  assert.equal(profile.projection,'window-midpoints');assert.equal(profile.phaseLabels,kind);
  assert.equal(profile.durationTicksExact,duration);assert.equal(result.programmedDurationS,Number(duration)/1e8);
  assert.equal(profile.channels[0].estimatedRecords,records);
  assert.deepEqual([profile.channels[0].windows,samples.length,x.points,x.unit,x.terminal],[n,n,n,'s','T']);
  for(const [i,row] of samples.entries()){
   assert.equal(row.plannedTimeS,Number(BigInt(row.windowStartTicks)+BigInt(row.windowStopTicks))/2e8);
   assert.ok(BigInt(row.windowStartTicks)>=BigInt(row.segmentStartTicks)&&BigInt(row.windowStopTicks)<=BigInt(row.segmentStopTicks));
   if(i)assert.ok(samples[i-1].plannedTimeS<row.plannedTimeS);
   for(const bad of ['rawKxciResponse','pulseCurrentA','pePolarizationUCcm2','pundChargeC'])assert.equal(Object.hasOwn(row,bad),false);
  }
  assert.throws(()=>run(p,n-1),limit);
  assert.equal(JSON.stringify(p),before);assert.deepEqual(run(p,n),result);
 }
});
test('PUND labels refer to the actual submitted table; hand-edited ramps do not inherit them',()=>{
 const p=page('pund'),rows=run(p).samples;
 assert.deepEqual(rows.filter(r=>r.phasePart==='plateau').map(r=>[r.phase,r.setDV]),[['P',3],['U',3],['N',-3],['D',-3]]);
 assert.deepEqual([rows[1].segmentStartV,rows[1].setDV,rows[1].segmentStopV],[0,1.5,3]);
 p.timing.pund.vp='7';
 const stale=run(p);assert.equal(stale.profile.phaseLabels,'arb');assert.equal(stale.samples[2].setDV,3);
 assert.ok(stale.samples.every(r=>r.phase==='segment'));
 p.timing=model.pundTiming({vp:'1.25',riseUs:'5',delayUs:'3',widthUs:'20'});
 const changed=run(p);assert.equal(changed.samples[2].setDV,1.25);assert.equal(changed.samples[1].windowStartTicks,'300');
 assert.equal(changed.profile.durationTicksExact,'13500');
});
test('P-E uses saved pre-pulse/wake timing and every write level, not invented polarization',()=>{
 const p=page('pe-loop');
 assert.deepEqual(run(p).samples.filter(r=>r.phasePart==='rise').map(r=>r.phase),['P','U','N','D']);
 p.timing=model.peTiming({method:'triangle',wakeCycles:'1000000'});
 const triangle=run(p,4);
 assert.deepEqual(triangle.samples.map(r=>r.phase),['+','+','-','-']);
 assert.equal(triangle.samples[0].windowStartTicks,'100000150000');
 assert.equal(triangle.profile.channels[0].silentRepeatsExact,'1000000');
 p.timing=model.peTiming({method:'pulse-read',vMax:'0.8',stepV:'0.4',direction:'negative'});
 const pulse=run(p);
 assert.deepEqual(pulse.samples.map(r=>r.writeV),[-0.4,-0.8,-0.4,0,0.4,0.8,0.4,0]);
 assert.equal(pulse.profile.channels[0].mode,'spot');assert.equal(pulse.profile.channels[0].estimatedRecords,8);
 assert.ok(pulse.profile.channels[0].estimatedSamples>8);
 assert.ok(pulse.samples.every(r=>r.setDV===-2&&r.phasePart==='read'));
});
test('all endurance modes: pristine checkpoint, stress loops, extra stages and saved write precision',()=>{
 for(const readMode of ['pulse','continuous'])for(const readType of ['pund','resistance']){
  const p=page('endurance'),pristine=readType==='pund'&&readMode==='pulse';
  const raw={readMode,readType,vPlus:'1.2345678901234567',vMinus:'-3.2',readSpacing:'log',readCount:'2',cycles:'10000000000'};
  p.timing=model.enduranceTiming(raw);
  const base=run(p);
  p.timing=model.enduranceTiming({...raw,extraStages:[{voltageV:'2',widthUs:'100',loops:'1000000000'}]});
  const result=run(p);
  assert.deepEqual(result.profile.checkpoints,pristine?[0,1,1e10]:[1,1e10]);
  assert.deepEqual(result.samples,base.samples);assert.equal(BigInt(result.profile.durationTicksExact)-BigInt(base.profile.durationTicksExact),10000000000000n);
  assert.equal(result.samples.at(-1).cycle,1e10);
  if(pristine)assert.equal(result.samples[0].cycle,0);
  if(readType==='resistance'){
   assert.deepEqual(result.samples.map(r=>r.phase),['after+','after-','after+','after-']);
   assert.deepEqual(result.samples.map(r=>r.writeV),[1.23456789012,-3.2,1.23456789012,-3.2]);
  }else assert.equal(result.samples.length,pristine?51:16);
 }
});
test('disjoint and coincident dual windows are joined exactly, including non-integer midpoint ticks',()=>{
 const p=page('arb');
 p.timing.arb={blocks:[block([seg(0,1,10,1,2.01),seg(1,1,10,0,10),seg(1,0,10)],2)]};
 p.timing.arbPartner=pair([seg(0,3,10,2,4),seg(3,3,10,0,10),seg(3,0,10)],2);
 p.timing.rateHz='2000000';
 const {samples:r}=run(p,6);
 assert.throws(()=>run(p,5),limit);
 assert.equal(r.length,6);assert.deepEqual(r.map(s=>s.signalTerminal),['D','G','D','D','G','D']);
 assert.deepEqual(r.map(s=>s.repeat),[1,1,1,2,2,2]);
 assert.deepEqual(r[2].observations,['Id','Vd','Ig','Vg']);
 assert.deepEqual([r[0].windowStartTicks,r[0].windowStopTicks,r[0].plannedTimeS],['100','201',0.000001505]);
 assert.equal(r[0].setDV,0.1505);assert.ok(Math.abs(r[0].setGV-0.4515)<1e-15);
 assert.deepEqual([r[2].setDV,r[2].setGV],[1,3]);
 p.timing.outputs='Vd';p.timing.arbPartner.voltageFormula='2*getx()';
 const projected=run(p);
 assert.deepEqual(projected.samples.at(-1).observations,['Vd','Vg']);assert.equal(projected.samples.at(-1).setGV,2);
 assert.equal(p.timing.arbPartner.arb.blocks[0].segments[1].startV,'3');
 p.timing.arbPartner.voltageFormula='getx()/0';
 assert.throws(()=>run(p),/finite/);
});
test('exact ticks survive a trillion silent repeats; no-measure is a compact trace only',()=>{
 const p=page('arb');
 const silent=block([seg(0,4,1000000),seg(4,4,1000000),seg(4,0,1000000)],1e12);
 p.timing.arb={blocks:[silent]};
 const a=run(p,3);assert.equal(a.profile.traceOnly,true);assert.equal(a.samples.length,3);
 assert.ok(a.samples.every(r=>r.nonAcquired&&r.observations.length===0&&r.blockRepeats===1e12));
 assert.equal(a.profile.durationTicksExact,'300000000000000000000');
 p.timing.arb.blocks.push(block([seg(0,2,1),seg(2,2,3,0,1.01),seg(2,0,1)]));
 const b=run(p,1);assert.equal(b.samples.length,1);assert.equal(b.samples[0].setDV,2);
 assert.equal(b.samples[0].windowStartTicks,'300000000000000000100');
 assert.equal(b.samples[0].windowStopTicks,'300000000000000000201');
 assert.equal(b.profile.traceOnly,false);
});
test('PMU bias steps resolve paired formulas, preserve dormant levels, and use active channels',()=>{
 const p=page('time');p.timing=model.switchTimeMode(p.timing,model.TIME_PMU_MODE);
 p.timing.pmu.biasPartner={terminal:'G',rangeV:'auto',loadOhms:'1000000',currentRangeA:'',voltageFormula:'2*getx()'};
 p.timing.pmu.biasSteps.loops='3';
 for(const s of p.timing.pmu.biasSteps.segments)s.partnerBiasV='0.3';
 const {profile,samples}=run(p,3);
 assert.equal(profile.mode,'pmu-bias-steps');
 assert.deepEqual(samples.map(r=>[r.setDV,r.setGV,r.cycle]),[[1,2,1],[1,2,2],[1,2,3]]);
 assert.deepEqual(samples[0].observations,['Id','Vd','Ig','Vg']);
 assert.equal(p.timing.pmu.biasSteps.segments[1].partnerBiasV,'0.3');
 const d=model.setIvType(model.add(model.initial(),'dualgate-sync'),'pulse-sequence').pages.at(-1);
 const both=run(d,2).samples;
 assert.ok(both.every(r=>r.setDV===0.1&&r.setBV===0&&r.setGV===0));
 assert.deepEqual(both[0].observations,['Ig','Vg','Ib','Vb']);
 assert.deepEqual(both.map(r=>[r.segmentStartV,r.segmentStopV]),[[-2,2],[2,-2]]);
});
test('window boundaries do not erase exact flat setpoints or accept invalid plans',()=>{
 const p=page('arb');
 const v=1.2345678901234567;
 p.timing.arb={blocks:[block([seg(0,v,1),seg(v,v,1,0,1),seg(v,0,1)],65536)]};
 assert.throws(()=>run(p,65535),limit);assert.throws(()=>run(p,Infinity),limit);
 p.timing.arb.blocks[0].loops='2';
 const grid=run(p);
 assert.equal(grid.samples[1].setDV,v);
 p.timing.arb.blocks[0].segments[1].measureStopUs='1.1';
 assert.throws(()=>run(p),/测量窗口/);
});

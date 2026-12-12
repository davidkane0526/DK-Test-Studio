'use strict';
// R-20261211-019: retention 断电 (output off between reads) and 不断电 (read bias held, timed TI reads).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),path=require('path');
const dir=path.join(__dirname,'../integrations/dkds-native/');
const modules=new Map(),window={DKDSPluginModules:{define:(o,n,v)=>modules.set(n,v),require:(o,n)=>modules.get(n)}};
for(const f of ['hardware-capabilities.js','measurement-plan.js','model.js','measurement-data.js','measurement-runtime.js','kxci-measurement.js'])
 vm.runInNewContext(fs.readFileSync(dir+f,'utf8'),{window,console,Date,globalThis:{}});
const model=modules.get('model'),runtime=modules.get('measurementRuntime'),kxci=modules.get('dkts-kxci-measurement'),cap=modules.get('dkts-capabilities');
const slot=c=>({family:'SMU',channel:c,type:'SMU',physicalType:'SMU',physicalIdentityVerified:true,ratingsVerified:true,powerClass:'medium',preamplifier:false});
const hardware={inventory:{physicalModelsVerified:true,hardwareLimitsVerified:true,slots:[1,2,3,4].map(slot)},capabilities:cap};
const retentionPage=(timing,port='SMU1')=>{
 const s=model.add(model.validate(model.initial()),'retention');
 const p=s.pages.at(-1);
 Object.assign(p.timing,{readV:'0.2'},timing);
 s.portMapping.D=port;
 return model.validate(s).pages.at(-1);
};
const page=hold=>retentionPage({hold,readType:'legacy'});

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


test('time-test SMU uses a current source and reads multiple original samples in each powered window',async()=>{
 const p=retentionPage({readType:'timeline',sourceMode:'current',rateHz:'10',readSettleS:'0.05',
  timeline:[{kind:'off',durationS:'1'},{kind:'bias',durationS:'0.1'},{kind:'read',durationS:'0.3'},
   {kind:'off',durationS:'1'},{kind:'read',durationS:'0.35'}],averageStartS:'0.1',averageEndS:'0.25'});
 const program=runtime.pageToSweepProgram(p,model);
 assert.deepEqual(Array.from(program.retentionPlan.windows,w=>w.count),[3,3]);
 const smu=kxci.compileSweep(program,hardware).system.retentionSmu;
 assert.match(smu.on,/^DI1,/);
 const commands=[];
 let now=1e6;
 const realNow=Date.now;
 Date.now=()=>now;
 try{
  const runner=kxci.createRunner({
   controller:{status:()=>({phase:'connected'}),beginSystemProgram(){},endSystemProgram(){},measurementExchange:async cmd=>{
    commands.push(cmd);
    if(cmd==='SP')return '1';
    if(cmd==='TI1')return 'NAI+1.000000E-06';
    if(cmd==='TV1')return 'NAV+2.000000E-01';
    if(cmd===':ERROR:LAST:GET')return 'No error (0)';
    return '';
   }},
   execution:{begin:()=>({end(){},release(){}})},
   wait:async ms=>{now+=ms;}
  });
  runner.start(program,hardware,'CONFIRM_WIRING_AND_OUTPUT');
  await runner.waitForCompletion();
  const result=runner.status(0);
  assert.equal(result.state,'completed',result.error);
  assert.deepEqual(Array.from(result.rows,r=>r.retentionRead),[1,1,1,2,2,2]);
  assert.equal(commands.filter(cmd=>cmd.startsWith('DI1,')).length,2);
  assert.ok(commands.slice(commands.indexOf('TI1')+1,commands.lastIndexOf('TI1')).includes('DI1'));
 }finally{Date.now=realNow;}
});

const pmuHardware={...hardware,inventory:{...hardware.inventory,slots:[{
 family:'PMU',channel:1,type:'PMU',physicalType:'PMU',physicalIdentityVerified:true,ratingsVerified:true,rpmCount:0,rpmChannels:[]
}]}};
test('continuous 1000 s PMU retention uses one waveform with KXCI holds up to one second',()=>{
 const p=retentionPage({instrument:'pmu',hold:'on',firstS:'1',lastS:'1000',points:'4',currentRangeA:'0.01'},'PMU1-1');
 const program=runtime.pageToSweepProgram(p,model);
 const compiled=kxci.compileSweep(program,pmuHardware);
 assert.equal(compiled.pulse.retentionBursts.length,1);
 const burst=compiled.pulse.retentionBursts[0];
 assert.equal(burst.windows.length,4);
 const durations=burst.pulse.setup.filter(cmd=>/^:PMU:SARB:SEQ:TIME(?::ADD)? /.test(cmd))
  .flatMap(cmd=>cmd.split(',').slice(2).map(Number));
 assert.ok(durations.length>1000&&durations.every(seconds=>seconds>0&&seconds<=1));
 assert.ok(durations.reduce((total,seconds)=>total+seconds,0)>1000);
});

test('a selected mean keeps all samples and plots only the within-window aggregate',()=>{
 const rows=[1,3,7,9].map((current,i)=>({source:'4200A-KXCI-TI',sequence:i+1,timeS:1+i/10,
  retentionRead:1,retentionOffsetS:i/10,measurementStatus:i===3?'C':'N',measurementCompleteness:'complete',
  rawKxciResponse:'raw-'+i,drainCurrentA:current,drainVoltageV:0.2}));
 let artifact;
 const ctx={data:{model:{createTable:record=>({...record,kind:'data.table',rowCount:rows.length})},
  artifacts:{publish:table=>{artifact=table;}}}};
 const save=(resultMode)=>modules.get('measurementData').publishRaw(ctx,{runId:'retention-test',serial:'123',
  rows,runState:'completed',scope:{pageKind:'retention',settings:{timing:{resultMode,averageStartS:'0.1',averageEndS:'0.4'}}}});
 save('mean');
 const values=key=>artifact.columns.find(col=>col.key===key).values;
 assert.deepEqual(Array.from(values('drainCurrentA')),[1,3,7,9]);
 assert.deepEqual(Array.from(values('retentionMeanA')),[NaN,NaN,5,NaN]);
 assert.deepEqual(Array.from(values('retentionMeanCount')),[NaN,NaN,2,NaN]);
 assert.deepEqual(Array.from(values('rawKxciResponse')),['raw-0','raw-1','raw-2','raw-3']);
 const store={columnMetadata:()=>artifact.columns.map(col=>({...col,length:rows.length})),
  readColumnRange:(_,key,{start,limit})=>({values:values(key).slice(start,start+limit)})};
 const curves=model.curvesFromArtifacts([{artifactId:artifact.id}],store,{axis:'it'});
 assert.deepEqual(Array.from(curves[0].points,p=>p.y),[5]);
 save('raw');
 assert.equal(artifact.columns.some(col=>col.key==='retentionMeanA'),false);
});


test('power-off PMU retention waits with output disabled and associates real samples with each window',async()=>{
 const p=retentionPage({instrument:'pmu',hold:'off',firstS:'1',lastS:'1000',points:'2',windowS:'0.002',
  currentRangeA:'0.01'},'PMU1-1');
 const program=runtime.pageToSweepProgram(p,model);
 let now=1e6;
 const origin=now,realNow=Date.now,commands=[];
 Date.now=()=>now;
 try{
  const runner=kxci.createRunner({
   controller:{status:()=>({phase:'connected'}),beginSystemProgram(){},endSystemProgram(){},measurementExchange:async cmd=>{
    commands.push([cmd,(now-origin)/1000]);
    if(cmd==='SP')return '1';
    if(cmd===':PMU:TEST:STATUS?')return '0';
    if(cmd===':PMU:DATA:COUNT? 1')return '2';
    if(cmd.startsWith(':PMU:DATA:GET '))return '0.2,1e-6,0.05,0;0.2,2e-6,0.051,0';
    if(cmd===':ERROR:LAST:GET')return 'No error (0)';
    return '';
   }},
   execution:{begin:()=>({end(){},release(){}})},
   wait:async ms=>{now+=ms;}
  });
  runner.start(program,pmuHardware,'CONFIRM_WIRING_AND_OUTPUT');
  await runner.waitForCompletion();
  const result=runner.status(0);
  assert.equal(result.state,'completed',result.error);
  assert.deepEqual(Array.from(result.rows,row=>row.retentionRead),[1,1,2,2]);
  assert.deepEqual(Array.from(result.rows,row=>row.retentionInstrumentTimeS),[0.05,0.051,0.05,0.051]);
  assert.deepEqual(commands.filter(([cmd])=>cmd===':PMU:OUTPUT:STATE 1,1').map(([,s])=>s),[1,1000]);
  assert.ok(commands.some(([cmd,s])=>cmd===':PMU:OUTPUT:STATE 1,0'&&s<2));
 }finally{Date.now=realNow;}
});

'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createInteractiveTcp}=require(require('../tools/dkds-source.cjs').file('src/plugins/connectivity-center/interactive-tcp.js'));
const dir=path.resolve(__dirname,'../integrations/dkds-native');
const OWNER='com.dkts.keithley-4200';
function loadModules(protocolVerified=false){
 const modules=new Map(),window={DKTSHardwareCapabilities:null};
 window.DKDSPluginModules={
  define:(id,name,value)=>{assert.equal(id,OWNER);modules.set(name,value);},
  require:(id,name)=>{assert.equal(id,OWNER);if(!modules.has(name))throw Error('missing module '+name);return modules.get(name);}
 };
 const sandbox={window,atob,btoa,console,setTimeout,clearTimeout,Date,Math,Promise,Object,Array,Number,String,RegExp,Error,RangeError,Map,Set,Symbol,TextEncoder};
 for(const file of ['hardware-capabilities.js','kxci-protocol.js','corun-wire.js','corun-task.js','identity-core.js',
  'measurement-plan.js','kxci-measurement.js','model.js','measurement-data.js','measurement-runtime.js','paired-smu-time-policy.js','ai-workflow.js','paired-routine-bridge.js'])
  vm.runInNewContext(fs.readFileSync(path.join(dir,file),'utf8'),sandbox,{filename:file});
 if(!protocolVerified){
  // User mode is enabled by policy since R-20261201-007; disable its scoped
  // permission here to keep exercising the gate itself.
  const original=modules.get('dkts-capabilities'),database=JSON.parse(JSON.stringify(original.DATABASE));
  database.safetyPolicies.kxci.smuUserModeManualVerified=false;
  database.safetyPolicies.kxci.allowUserModeOutput=false;
  modules.set('dkts-capabilities',{...original,DATABASE:database});
 }
 if(protocolVerified){
  const original=modules.get('dkts-capabilities'),database=JSON.parse(JSON.stringify(original.DATABASE));
  database.safetyPolicies.kxci.latestOfficialContentVerified=true;
  database.safetyPolicies.kxci.allowInstrumentOutput=true;
  database.safetyPolicies.pulse.latestKxciRevisionContentVerified=true;
  modules.set('dkts-capabilities',{...original,DATABASE:database});
 }
 return {modules,window};
}
function configuredPage(model){
 let state=model.editPage(model.initial(),{kind:'iv'});
 state=model.edit(state,'D',{resource:'SMU1'});
 const page=state.pages[0];
 page.sweep.xSegments=[{start:'0',stop:'0.1',step:'0.1',delayMs:'5',range:'auto'}];
 return page;
}
function makeInstrumentContext(modules,options={}){
 const commands=[],published=[],status=[];let closed=false;
 let lastQuery='',measurementStarted=false,syntaxPending=false,firstOutput=true,systemRun=false,pulseBusy=false,pulseReadCount=0;
 let kultBusy=false,kultToken=0,kultList=[],nativeCount=2,corunBusy=false,corunToken=0;const ex={};
 const instrumentInfo=[
  'slotno:1,name:SMU1,model:KISMU4200,serialno:SMU001,hwver:1.0,fwver:1.0,caldate:Jan 01, 2025,caldue:Jan 01, 2026',
  'slotno:2,name:SMU2,model:KISMU4200,serialno:SMU002,hwver:1.0,fwver:1.0,caldate:Jan 01, 2025,caldue:Jan 01, 2026',
  ...(options.pmu?['slotno:3,name:PMU1,model:'+(options.pmuModel||'4225-PMU')+',serialno:PMU001,hwver:1.0,fwver:1.0,caldate:Jan 01, 2025,caldue:Jan 01, 2026']:[])
 ].join(',');
 const remoteInfo=options.rpm?'slotno:3,name:RPM1-1,model:KIRPM4225,serialno:RPM001,hwver:1.0,fwver:1.0,caldate:Jan 01, 2025,caldue:Jan 01, 2026':'';
 const reply=value=>({base64:Buffer.from(value,'ascii').toString('base64')});
 const timerState={scheduled:0,cancelled:0,fired:0};
 const ctx={
  ui:{dom:{timeout(fn,ms){timerState.scheduled++;const id=setTimeout(()=>{timerState.fired++;fn();},ms);return()=>{timerState.cancelled++;clearTimeout(id);};}}},
  modules:{require:name=>modules.get(name)},
  capabilities:{
   get:id=>id==='network.tcp'?{id,kind:'network.transport',methods:['open','exchange','close']}:null,
   async invoke(id,method,payload={}){
    assert.equal(id,'network.tcp');
    if(method==='open')return {sessionId:'mock-4200-session',localAddress:'169.254.111.115',
     remoteAddress:'169.254.111.118',remotePort:1225,interfaceName:'USB Ethernet',routeStrategy:'local-address-bound'};
    if(method==='close'){closed=true;return true;}
    assert.equal(method,'exchange');
    const command=Buffer.from(payload.base64||'','base64').toString('ascii');
    commands.push({command,noReply:payload.noReply===true});
    if(command==='*IDN?\0')return reply('KI4200A,1498377,V1.14\0');
    if(command==='*OPT?\0')return reply(options.rpm?'SMU1,SMU2,PMU1RPM1\0':options.pmu?'SMU1,SMU2,PMU1\0':'SMU1,SMU2\0');
    if(options.pmu){
     if((options.failPmuOffAck&&command===':PMU:OUTPUT:STATE 1,0\0')||
        (options.failPmuSecondOffAck&&command===':PMU:OUTPUT:STATE 2,0\0'))return reply('');
     if(command===':PMU:EXECUTE\0'){pulseBusy=true;return reply('ACK\0');}
     if(command===':PMU:TEST:STATUS?\0'){
      if(pulseBusy){pulseBusy=false;return reply('1\0');}
      return reply('0\0');
     }
     if(command===':PMU:DATA:COUNT? 1\0'){
      options.onPmuCount?.();
      return reply('2\0');
     }
     if(command===':PMU:DATA:GET 1,0,2,VH,IH,TH,SH\0'){
      return reply(pulseReadCount++===0&&!options.immediatePmuData?'\0':'0.75,1E-6,0.00003,0;0.76,1.1E-6,0.000061,0\0');
     }
     if(command===':PMU:DATA:COUNT? 2\0'&&options.pmuPair)return reply('2\0');
     if(command===':PMU:DATA:GET 2,0,2,VH,IH,TH,SH\0'&&options.pmuPair)
      return reply('1.01,2E-9,0.00003,0;1.02,2.1E-9,0.000061,0\0');
     if(/^:PMU:(?:INIT |LOAD |LLEC:CONFIGURE |SOURCE:RANGE |MEASURE:(?:RANGE|MODE|PIV) |SAMPLE:RATE |PULSE:(?:BURST:COUNT|TIMES|TRAIN) |SWEEP:PULSE:AMPLITUDE |TIMES:PIV |SARB:|OUTPUT:STATE |ABORT\0)/.test(command))return reply('ACK\0');
    }
    if(options.corun){
     if(command==='GD DKTSCoRunCompile PmusmuCorun\0')return reply(modules.get('dkts-corun-task').signature.split(';').map(x=>x.split(':').join(',')+',,,').join(';')+'\0');
     if(command.startsWith('EX DKTSCoRunCompile PmusmuCorun(')){const args=command.slice(command.indexOf('(')+1,-2).split(',');assert.equal(args.length,18);corunToken=Number(args[8]);corunBusy=true;return reply('ACK\0')}
     if(command==='SP\0'&&corunBusy){corunBusy=false;return reply('16\0')}
     if(command==='GP 16 32\0'){const m=Array(32).fill(1e22);Object.assign(m,{0:0,2:10,3:2,4:2,5:1,6:1,7:1,8:1,14:0,15:0,16:0,17:0,23:0,24:0,25:0,26:1,27:1,28:0,30:0,31:0});return reply(m.join(';')+'\0')}
     if(command==='GP 18\0')return reply(String(corunToken)+'\0');
     if(command==='GP 10 18\0')return reply('0;0;0.05;0.055;1;1;0;-2e-6;1;0;1;0.056;0.06;1;1;0;0.1;1\0');
     if(command==='GP 12 4\0')return reply('0.5;-1e-9;0.0001;2147483648\0');
     if(command==='GP 14 4\0')return reply('-0.5;2e-9;0.0002;0\0');
    }
    if(options.smuPulse){
     // GD replies as captured from a real 4200A (Clarius V1.14) after install-DKTSsmu.cmd: the parameter list.
     const io='onms, long, input, 5, 5, 20000;offms, long, input, 5, 5, 20000;gatev, double, input, 0, -21, 21;dlim, double, input, 1e-3, 0, 1;dvr, double, input, 20, 0, 20;dir, double, input, 1e-3, 0, 1;glim, double, input, 0, 0, 1;gvr, double, input, 0, 0, 20;gir, double, input, 0, 0, 1;token, long, input, 1, 1, 2147483647;vd, double array, output, , , ;vdsize, int, input, 1, 1, 256;id, double array, output, , , ;idsize, int, input, 1, 1, 256;elapsed, double array, output, , , ;elapsedsize, int, input, 1, 1, 256;receipt, long *, output, , , ';
     const single='drain, long, input, 1, 1, 8;gate, long, input, 0, 0, 8;start, double, input, 0, -21, 21;stop, double, input, 0, -21, 21;points, long, input, 1, 1, 256;'+io;
     const list='drain, long, input, 1, 1, 8;gate, long, input, 0, 0, 8;levels, double array, input, , , ;points, int, input, 1, 1, 256;'+io;
     if(command==='GD DKTSsmu Smupulse\0')return reply((options.missingKult?'ACK':single)+'\0');
     if(command==='GD DKTSsmu Smupulselist\0')return reply((options.kultList?list:single)+'\0');
     if(command.startsWith('EX DKTSsmu Smupulselist(')){
      const args=command.slice(command.indexOf('(')+1,-2).split(',');
      assert.equal(args.length,21);
      kultList=args[2].split(';').map(Number);
      assert.equal(Number(args[3]),kultList.length);
      kultToken=Number(args[13]);kultBusy=true;
      return reply('ACK\0');
     }
     if(command.startsWith('EX DKTSsmu Smupulse(')){
      const args=command.slice(command.indexOf('(')+1,-2).split(',');
      assert.equal(args.length,22);
      kultToken=Number(args[14]);
      kultBusy=true;
      return reply((options.kultNumericReply?'0':'ACK')+'\0');
     }
     if(command==='GD DKTSsmu Smutimed\0'){
      if(!options.smuTimed)return reply('ACK\0');
      const arrays=(names,io)=>names.map(name=>name+', double array, '+io+', , , ;n'+name+', int, input, 1, 1, 65536').join(';');
      return reply(arrays(['chcfg','segs','sense','opts'],'input')+';token, long, input, 1, 1, 2147483647;'+
       arrays(['rv','rt','rd','et','ed'],'output')+';skipped, long *, output, , , ;receipt, long *, output, , , \0');
     }
     if(command.startsWith('EX DKTSsmu Smutimed(')){
      const args=command.slice(command.indexOf('(')+1,-2).split(',');
      assert.equal(args.length,21);
      const nums=text=>text.split(';').map(Number),opts=nums(args[6]),segs=nums(args[2]),width=3+opts[0],nseg=segs.length/width;
      kultToken=Number(args[8]);kultBusy=true;
      const rows=[],edges=[];let at=0;
      for(let c=0;c<opts[1];c++)for(let s=0;s<nseg;s++){
       const [dur,first,count]=segs.slice(s*width,s*width+3);edges.push(at+0.004);
       for(let k=0;k<count;k++)rows.push(at+first+k*opts[5]+0.003);
       at+=dur;
      }
      edges.push(at+0.004);
      if(options.smuTimedSkip!==undefined)rows[options.smuTimedSkip]=-1;
      const fmt=list=>list.map(v=>String(Number(v.toFixed(4)))).join(';');
      ex.timed={rt:fmt(rows),rd:fmt(rows.map(v=>v<0?0:9.7)),rv:rows.map((v,i)=>v<0?'0':(i+1)+'E-12').join(';'),et:fmt(edges),ed:fmt(edges.map(v=>v+3.3)),
       skipped:String(rows.filter(v=>v<0).length)};
      if(options.smuTimedFail){ex.timed.et=options.smuTimedFail.code;ex.timed.ed=options.smuTimedFail.lpt;ex.timed.failed=true;}
      return reply('ACK\0');
     }
     if(ex.timed){
      const m=/^GN (rv|rt|rd|et|ed|skipped)(?: \d+)?\0$/.exec(command);
      if(m)return reply(ex.timed[m[1]]+'\0');
     }
     if(command==='AB\0'){kultBusy=false;return reply('ACK\0');}
     if(command==='SP\0'&&kultBusy){if(!options.kultPersistentBusy)kultBusy=false;return reply('16\0');}
     if(command==='GN receipt\0')return reply(String(ex.timed?.failed?0:options.staleKult?kultToken-1:kultToken)+'\0');
     if(kultList.length){
      if(command===`GN vd ${kultList.length}\0`)return reply(kultList.map(v=>(v+0.001).toFixed(3)).join(';')+'\0');
      if(command===`GN id ${kultList.length}\0`)return reply(kultList.map((_,i)=>(i+1)+'E-6').join(';')+'\0');
      if(command===`GN elapsed ${kultList.length}\0`)return reply(kultList.map((_,i)=>((i+1)*0.025).toFixed(3)).join(';')+'\0');
     }
     if(command==='GN vd 2\0')return reply('0.101;0.197\0');
     if(command==='GN id 2\0')return reply('1.2E-6;1E22\0');
     if(command==='GN elapsed 2\0')return reply('0.011;0.045\0');
     if(command==='ZE\0'&&options.kultShutdownFails&&commands.some(row=>row.command.startsWith('EX DKTSsmu')))
      return reply('ERROR\0');
    }
    if(command==='US\0')measurementStarted=true;
    if(/^NR \d+\0$/.test(command))nativeCount=Number(command.slice(3,-1));
    if(command==='ME1\0'){systemRun=true;measurementStarted=true;return reply('ACK\0');}
    if(command==='ME4\0'){systemRun=false;return reply('ACK\0');}
    // Exact finite synthetic fixed-time fixture. RD returns one real-shaped
    // acquired prefix, then the test owns a barrier before a second read.
    if(options.pairedTime?.partial){
     if(command==="RD 'CH1T',1\0")return reply('0.05\0');
     if(command==="RD 'V1',1\0")return reply('N0.1\0');
     if(command==="RD 'I1',1\0")return reply('N1E-9\0');
     if(command==="RD 'V2',1\0"||command==="RD 'I2',1\0")return reply('N0\0');
     if(command==="RD 'CH1T',2\0"){await options.pairedTime.beforeSecondRead();return reply('0.17\0');}
    }
    if(command.startsWith("RD 'CH1T',")&&options.systemPreview){
     await options.systemPreview();
     return reply('0.12\0');
    }
    if(/^(?:CH[1-9](?:,.*)?|SS|ZE|SM|MD|DM2|RS 7|VC[1-9],.*|ST .+|EC [01]|WT .+|IN .+|NR .+|LI .+|VR1,.+|VL[1-9],.+|DT .+|HT .+|VP .+)\0$/.test(command))return reply('ACK\0');
    if(command==="DO 'V1'\0")return reply(nativeCount===1?'N0.1\0':'N0.1,N0.1\0');
    if(command==="DO 'I1'\0")return reply(nativeCount===1?'N1E-9\0':'N1E-9,N2E-9\0');
    if(command==="DO 'V2'\0")return reply(options.gateTimeSignals?'N0.5,N0.5\0':'N0,N0\0');
    if(command==="DO 'I2'\0")return reply(options.gateTimeSignals?'N3E-9,N4E-9\0':'N0,N0\0');
    if(command==="DO 'CH1T'\0")return reply(options.pairedTime?'0.05,0.17\0':nativeCount===1?'0\0':'0,0.12\0');
    if(measurementStarted&&options.syntaxOnFirstDv&&firstOutput&&/^DV[1-8],/.test(command)){firstOutput=false;syntaxPending=true;}
    if(options.failDvAck&&/^DV[1-8]/.test(command))return reply('');
    if(command==='UL\0'||command==='DE\0'||command==='US\0'||
       command===':ERROR:LAST:CLEAR\0'||command==='EM 1,0\0'||command==='BC\0'||/^IT[123]\0$/.test(command)||/^DV[1-8](?:,0,[^,]+,[^,]+)?\0$/.test(command)||
       /^RI [1-8],[^,]+,[^,]+\0$/.test(command)||/^RG [1-8],[^,]+\0$/.test(command))
      return reply('ACK\0');
    if(command==='EX SystemUtil instrumentinfo(,4096,)\0'){lastQuery='instrument';return reply('OK\0');}
    if(command==='EX SystemUtil remotemoduleinfo(,4096,)\0'){lastQuery='remote';return reply('OK\0');}
    if(command==='EX SystemUtil systeminfo(,2048,)\0'){lastQuery='system';return reply('OK\0');}
    if(command==='GN result\0')return reply(lastQuery==='instrument'?instrumentInfo+'\0':lastQuery==='system'?'serialno:1498377,swver:4200A-852-1.0,platformver:4200A-300-1,clariusver:V1.14\0':remoteInfo+'\0');
    if(command==='TI1\0'){
     const hit=options.tiComplianceAt>0&&commands.filter(row=>row.command==='TI1\0').length===options.tiComplianceAt;
     return reply(options.tiCompliance||hit?'CAI+1.0000E-03\0':'NAI+1.0000E-09\0');
    }
    if(command==='TI2\0')return reply('NBI+0.0000E+00\0');
    if(/^TV[12]\0$/.test(command)){const ch=Number(command[2]);const last=commands.filter(r=>r.command.startsWith('DV'+ch+',')).at(-1);const v=last?Number(last.command.split(',')[2]):0;return reply('N'+(ch===1?'A':'B')+'V'+v.toExponential(4)+'\0');}
    if(command==='SP\0'){
      if(systemRun){if(options.systemPreview||options.pairedTime?.partial)return reply('16\0');systemRun=false;return reply('1\0');}
      if(options.busyAtStart&&!measurementStarted)return reply('16\0');
      if(syntaxPending){syntaxPending=false;return reply('2\0');}
      return reply('0\0');
    }
    if(command===':ERROR:LAST:GET\0')return reply(options.syntaxOnFirstDv&&measurementStarted?'KXCI command error. (-992)\0':'No error (0)\0');
    if(payload.noReply===true)throw Error('KXCI Ethernet command must drain its ACK');
    throw Error('Unexpected mock KXCI command: '+JSON.stringify(command));
   }
  },
  status:{set:value=>status.push(String(value))},
  project:{capture:()=>{}},
  data:{
   model:{createTable:spec=>({kind:'data.table',rowCount:spec.columns[0]?.values?.length||0,...spec})},
   artifacts:{get:id=>published.findLast(a=>a.id===id)||null,publish:(artifact,opts={})=>{
    if(opts.appendOnly&&published.some(a=>a.id===artifact.id))throw Error('Append-only collision');
    published.push(artifact);return {changed:true};
   }}
  }
 };
 return {ctx,commands,published,status,timerState,get closed(){return closed;}};
}

test('port scan accepts wrapped and direct SystemUtil results, with positional fallback and a fail-closed refresh',async()=>{
 const {modules}=loadModules(),protocol=modules.get('dkts-kxci');
 const controllerModule=modules.get('dkts-identity-core');
 const sent=[];
 let badRefresh=false;
 const card='slotno:1,name:SMU1,model:KI4201,serialno:SMU0001,caldate:Jan 01, 2025,caldue:Jan 01, 2026,';
 const pmu='slotno:3,name:PMU1,model:KIPMU4225,serialno:PMU0001,';
 const accessory='slotno:1,name:PA1,model:KI4200,serialno:PA0001';
 const rpm='slotno:3,name:RPM1-1,model:KIRPM4225,serialno:RPM0001';
 const responses=new Map([
  [protocol.IDN_REQUEST,'KI4200A,1498377,V1.14'],
  [protocol.OPTIONS_REQUEST,'SMUPA1,"",PMU1RPM1'],
  [protocol.UL_REQUEST,'ACK'],
  [protocol.INSTRUMENT_INFO_REQUEST,'0'],
  [protocol.GN_RESULT_REQUEST,'ACK'],
  [protocol.GP_RESULT_REQUEST,'result: "'+card+'\r\n'+pmu+'"'],
  [protocol.REMOTE_MODULE_INFO_REQUEST,accessory+',\r\n'+rpm],
  [protocol.SYSTEM_INFO_REQUEST,'serialno:1498377,swver:4200A-852-1.0,platformver:4200A-300-1,clariusver:V1.14'],
  [protocol.DE_REQUEST,'ACK'],
  [protocol.SP_REQUEST,'0'],
  [':ERROR:LAST:GET\0','ACK']
 ]);
 const controller=controllerModule.createIdentityController({
  open:async()=>({sessionId:'modules'}),close:async()=>true,
  async exchange({base64,responseTerminator}){
   const command=Buffer.from(base64,'base64').toString('ascii');
   assert.equal(responseTerminator,'nul');
   sent.push(command);
   assert.ok(responses.has(command),command);
   const reply=badRefresh&&command===protocol.GP_RESULT_REQUEST?'slotno:1,name:SMU1,model:':responses.get(command);
   return {base64:Buffer.from(reply+'\0','ascii').toString('base64')};
  }
 },protocol);
 try{
  await controller.connect({host:'fixture',expectedSerial:'1498377'});
  const first=controller.inspectModules({refresh:true}),second=controller.inspectModules({refresh:true});
  for(const result of await Promise.all([first,second])){
   assert.equal(result.inventoryPending,false);
   assert.equal(result.inventoryError,'');
   assert.equal(result.inventory.physicalModelsVerified,true);
   assert.equal(result.inventory.slots[1].family,'empty');
   assert.equal(result.inventory.instrumentInfoRecords[0].calibrationDueDate,'Jan 01, 2026');
   assert.equal(result.inventory.ports.find(port=>port.id==='PMU1-1').hasRpm,true);
   assert.equal(result.inventory.ports.find(port=>port.id==='PMU1-2').hasRpm,false);
   assert.ok(modules.get('dkts-capabilities').verifiedCurrentRanges(result,'SMU1',[1]).includes(1e-12));
  }
  assert.equal(sent.filter(command=>command===protocol.OPTIONS_REQUEST).length,1);
  assert.equal(sent.filter(command=>command===protocol.GP_RESULT_REQUEST).length,1);
  assert.deepEqual(sent.slice(-3),[protocol.DE_REQUEST,protocol.SP_REQUEST,':ERROR:LAST:GET\0']);
  badRefresh=true;
  const failed=await controller.inspectModules({refresh:true});
  assert.equal(failed.phase,'connected');
  assert.equal(failed.inventory.physicalModelsVerified,false);
  assert.match(failed.inventoryError,/GN result、GP 1/);
  assert.equal(failed.inventoryTrace.find(entry=>entry.command==='GP 1').response,'slotno:1,name:SMU1,model:');
  assert.equal(modules.get('dkts-capabilities').verifiedCurrentRanges(failed,'SMU1',[1]),null);
  assert.deepEqual(sent.slice(-3),[protocol.DE_REQUEST,protocol.SP_REQUEST,':ERROR:LAST:GET\0']);
 }finally{await controller.disconnect();}
});

function asyncSystemUtilController(protocol,controllerModule,{busyPolls,sent,deLastError='ACK'}){
 // Real 4200A: EX answers 0 at once, the module keeps running, and GN/GP/DE
 // sent while SP reports busy (16) are rejected with -980.
 const card='slotno:1,name:SMU1,model:KI4201,serialno:SMU0001,';
 const outputs={instrument:card,remote:'',system:'serialno:1498377,swver:4200A-852-1.0,platformver:4200A-300-1,clariusver:V1.14'};
 let busyLeft=0,last='';
 return controllerModule.createIdentityController({
  open:async()=>({sessionId:'async-systemutil'}),close:async()=>true,
  async exchange({base64}){
   const command=Buffer.from(base64,'base64').toString('ascii');
   sent.push(command);
   let reply;
   if(command===protocol.IDN_REQUEST)reply='KI4200A,1498377,V1.14';
   else if(command===protocol.OPTIONS_REQUEST)reply='SMU1';
   else if(command===protocol.UL_REQUEST)reply='ACK';
   else if(command===protocol.SP_REQUEST){reply=busyLeft>0?'16':'0';if(busyLeft>0&&busyLeft!==Infinity)busyLeft--;}
   else if([protocol.INSTRUMENT_INFO_REQUEST,protocol.REMOTE_MODULE_INFO_REQUEST,protocol.SYSTEM_INFO_REQUEST].includes(command)){
    last=command===protocol.INSTRUMENT_INFO_REQUEST?'instrument':command===protocol.REMOTE_MODULE_INFO_REQUEST?'remote':'system';
    busyLeft=busyPolls;reply='0';
   }else if([protocol.GN_RESULT_REQUEST,protocol.GP_RESULT_REQUEST,protocol.DE_REQUEST].includes(command)){
    if(busyLeft>0)reply='ERROR -980 Command not valid during test execution.';
    else reply=command===protocol.DE_REQUEST?'ACK':outputs[last];
   }else if(command===':ERROR:LAST:GET\0')reply=deLastError;
   else assert.fail('Unexpected command '+JSON.stringify(command));
   return {base64:Buffer.from(reply+'\0','ascii').toString('base64')};
  }
 },protocol,{delay:async()=>{}});
}

test('port scan waits for SP to leave busy before GN/GP and DE after an asynchronous EX SystemUtil',async()=>{
 const {modules}=loadModules(),protocol=modules.get('dkts-kxci'),controllerModule=modules.get('dkts-identity-core');
 const sent=[],controller=asyncSystemUtilController(protocol,controllerModule,{busyPolls:3,sent});
 try{
  await controller.connect({host:'fixture',expectedSerial:'1498377'});
  const result=await controller.inspectModules({refresh:true});
  assert.equal(result.inventoryError,'');
  assert.equal(result.phase,'connected');
  assert.equal(result.inventory.instrumentInfoRecords[0].model,'KI4201');
  assert.equal(result.inventory.systemInfo.serial,'1498377');
  // Every EX status is followed by SP polls before GN; GP fallback is never needed.
  const ex=sent.indexOf(protocol.INSTRUMENT_INFO_REQUEST);
  assert.deepEqual(sent.slice(ex+1,ex+5),[protocol.SP_REQUEST,protocol.SP_REQUEST,protocol.SP_REQUEST,protocol.SP_REQUEST]);
  assert.equal(sent[ex+5],protocol.GN_RESULT_REQUEST);
  assert.equal(sent.includes(protocol.GP_RESULT_REQUEST),false);
  assert.deepEqual(sent.slice(-4),[protocol.SP_REQUEST,protocol.DE_REQUEST,protocol.SP_REQUEST,':ERROR:LAST:GET\0']);
  // One idle check before UL, then SP polls collapsed into one trace entry per wait.
  const polls=result.inventoryTrace.filter(entry=>entry.command==='SP').map(entry=>entry.response);
  assert.equal(polls.join(' | '),'0 | 16 → 0 | 16 → 0 | 16 → 0 | 0 | 0');
 }finally{await controller.disconnect();}
});

test('port scan fails closed when a SystemUtil module never leaves busy',async()=>{
 const {modules}=loadModules(),protocol=modules.get('dkts-kxci'),controllerModule=modules.get('dkts-identity-core');
 const sent=[],controller=asyncSystemUtilController(protocol,controllerModule,{busyPolls:Infinity,sent});
 try{
  await controller.connect({host:'fixture',expectedSerial:'1498377'});
  const result=await controller.inspectModules({refresh:true});
  assert.match(result.inventoryError,/SP 持续 Busy/);
  assert.match(result.inventoryError,/恢复 KXCI 系统模式失败/);
  // DE could not be sent while busy, so the session is closed instead of left in UL mode.
  assert.equal(result.phase,'error');
  assert.equal(sent.includes(protocol.GN_RESULT_REQUEST),false);
  assert.equal(sent.includes(protocol.DE_REQUEST),false);
  // 1 idle check + 150 polls for EX + 150 polls before the abandoned DE.
  assert.equal(sent.filter(command=>command===protocol.SP_REQUEST).length,301);
 }finally{await controller.disconnect();}
});

test('port scan fails closed on DE ACK followed by -980 without replaying DE',async()=>{
 const {modules}=loadModules(),protocol=modules.get('dkts-kxci'),controllerModule=modules.get('dkts-identity-core');
 const sent=[],controller=asyncSystemUtilController(protocol,controllerModule,{busyPolls:0,sent,deLastError:'KXCI command error. (-980)'});
 try{
  await controller.connect({host:'fixture',expectedSerial:'1498377'});
  const result=await controller.inspectModules({refresh:true});
  assert.equal(result.phase,'error');
  assert.notEqual(result.inventory?.physicalModelsVerified,true);
  assert.match(result.inventoryError,/-980/);
  assert.equal(sent.filter(command=>command===protocol.DE_REQUEST).length,1);
  assert.equal(result.inventoryTrace.find(entry=>entry.command===':ERROR:LAST:GET').response,'KXCI command error. (-980)');
 }finally{await controller.disconnect();}
});

test('native Page maps to the same guarded Xsweep/Psweep KXCI domain contract',()=>{
 const {modules}=loadModules(),model=modules.get('model');
 let state=model.editPage(model.initial(),{kind:'iv'});
 state=model.edit(state,'D',{resource:'SMU1'});
 state=model.edit(state,'G',{resource:'SMU2',role:'P'});
 state=model.editSweep(state,{pEnabled:true,xRepeats:'2',pRepeats:'3',loops:'4'});
 const mapped=modules.get('measurementRuntime').pageToSweepProgram(state.pages[0]);
 assert.equal(mapped.kind,'iv');
 assert.deepEqual({...mapped.sweepProgram.terminals},{source:'GNDU',drain:'SMU1',gate:'SMU2'});
 assert.equal(mapped.sweepProgram.xSweep.terminal,'drain');
 assert.equal(mapped.sweepProgram.pSweep.terminal,'gate');
 assert.equal(mapped.sweepProgram.xSweep.repeats,2);
 assert.equal(mapped.sweepProgram.pSweep.repeats,3);
 assert.equal(mapped.sweepProgram.loops,4);
 assert.equal(mapped.sweepProgram.portSettings.drain.complianceMode,'follow-range');
 const bad=JSON.parse(JSON.stringify(state.pages[0]));
 bad.terminals.find(x=>x.logical==='B').resource='SMU3';
 assert.throws(()=>modules.get('measurementRuntime').pageToSweepProgram(bad),/衬底 B 端输出/);
 const current=JSON.parse(JSON.stringify(state.pages[0]));
 current.terminals.find(x=>x.logical==='D').sourceMode='current';
 assert.throws(()=>modules.get('measurementRuntime').pageToSweepProgram(current),/只支持电压源输出/);
 const wrongTarget=JSON.parse(JSON.stringify(state.pages[0]));
 wrongTarget.target={logical:'G',quantity:'Voltage'};
 assert.throws(()=>modules.get('measurementRuntime').pageToSweepProgram(wrongTarget),/漏极 SMU 电流/);
});

test('native runtime blocks legacy User Mode when its scoped execution permission is not enabled',async()=>{
 const {modules}=loadModules(false),{ctx,commands}=makeInstrumentContext(modules);
 const runtime=modules.get('measurementRuntime').createRuntime(ctx);
 try{
  const connected=await runtime.connectAndInspect({host:'169.254.111.118',port:1225,expectedSerial:'1498377'});
  assert.equal(connected.inventory.physicalModelsVerified,true);
  assert.equal(runtime.status().protocolVerified,false);
  const prepared=runtime.prepare(configuredPage(modules.get('model')));
  assert.equal(prepared.canExecute,false);
  assert.match(prepared.reason,/逐点模式（KXCI 用户模式）尚未开放实机输出/);
  assert.throws(()=>runtime.start(configuredPage(modules.get('model')),true),/逐点模式（KXCI 用户模式）尚未开放实机输出/);
  assert.equal(commands.some(row=>/^DV/.test(row.command)),false);
 }finally{await runtime.dispose();}
});

test('native runtime claims the communication console socket and automatically verifies identity and hardware',async()=>{
 const {modules}=loadModules(),fake=makeInstrumentContext(modules);
 const {capabilities}=fake.ctx;
 const nativeInvoke=capabilities.invoke,events=[];
 let opens=0,loseConnection=false;
 const consoleTcp=createInteractiveTcp({
  open:params=>{opens++;return nativeInvoke('network.tcp','open',params);},
  close:params=>nativeInvoke('network.tcp','close',params),
  exchange:params=>loseConnection?Promise.reject(Error('TCP session is unavailable or closed')):
   nativeInvoke('network.tcp','exchange',params)
 },event=>events.push(event));
 const methods={
  current:()=>consoleTcp.current(),claim:value=>consoleTcp.claim(value),
  open:({settings,owner})=>consoleTcp.open(settings,owner),
  exchange:value=>consoleTcp.exchange(value),close:value=>consoleTcp.close(value),release:value=>consoleTcp.release(value)
 };
 capabilities.get=id=>id==='network.tcp.interactive'?{id}:null;
 capabilities.invoke=(id,method,params)=>{
  assert.equal(id,'network.tcp.interactive');
  return methods[method](params);
 };
 const runtime=modules.get('measurementRuntime').createRuntime(fake.ctx,{onChange:value=>events.push(value.event)});
 const settings={host:'192.0.2.10',port:1225};
 try{
  const opened=await consoleTcp.open(settings);
  assert.equal(runtime.currentTcp().sessionId,opened.sessionId);
  await assert.rejects(runtime.connectAndInspect({...settings,expectedSerial:'different'},opened.sessionId),/序列号不匹配/);
  assert.equal(consoleTcp.current().owner,'','identity mismatch returns an existing raw session to the console');
  assert.equal(runtime.status().connection.identity,null);

  const verified=await runtime.connectAndInspect(settings,opened.sessionId);
  assert.equal(opens,1,'no second TCP socket is opened');
  assert.equal(verified.identity.serial,'1498377');
  assert.equal(verified.inventory.physicalModelsVerified,true);
  assert.equal(consoleTcp.current().owner,OWNER);
  await assert.rejects(consoleTcp.exchange({sessionId:opened.sessionId,base64:''}),/无法传输/);
  await assert.rejects(consoleTcp.close({sessionId:opened.sessionId}),/由设备工作区管理/);
  assert.equal(runtime.prepare(configuredPage(modules.get('model'))).canExecute,false);
  assert.ok(!fake.commands.some(row=>/^DV/.test(row.command)));

  loseConnection=true;
  await runtime.checkConnection();
  assert.equal(runtime.status().connection.phase,'error');
  assert.equal(runtime.status().connection.inventory,null);
  assert.equal(consoleTcp.current(),null);
  assert.ok(events.includes('connection-lost'));
 }finally{await runtime.dispose();}
});

test('an interactive TCP claim waits until the generic console exchange ends',async()=>{
 let finish;
 const consoleTcp=createInteractiveTcp({
  open:async()=>({sessionId:'1'}),
  close:async()=>true,
  exchange:()=>new Promise(resolve=>{finish=resolve;})
 },()=>{});
 const settings={host:'192.0.2.10',port:5000};
 await consoleTcp.open(settings);
 const pending=consoleTcp.exchange({sessionId:'1',base64:'AA=='});
 assert.throws(()=>consoleTcp.claim({sessionId:'1',owner:OWNER}),/正在传输/);
 await assert.rejects(consoleTcp.open(settings,OWNER),/已有 TCP 会话/);
 finish({base64:'AA=='});
 await pending;
 assert.equal(consoleTcp.claim({sessionId:'1',owner:OWNER}).owner,OWNER);
 await consoleTcp.close({sessionId:'1',owner:OWNER});
});

test('native runtime blocks timed execution when the DKDS lifecycle timer is unavailable',async()=>{
 const {modules}=loadModules(true),{ctx,commands}=makeInstrumentContext(modules);
 delete ctx.ui.dom;
 const runtime=modules.get('measurementRuntime').createRuntime(ctx);
 try{
  await runtime.connectAndInspect({host:'169.254.111.118',port:1225,expectedSerial:'1498377'});
  const prepared=runtime.prepare(configuredPage(modules.get('model')));
  assert.equal(prepared.protocolVerified,true);
  assert.equal(prepared.executionAdapterAvailable,false);
  assert.equal(prepared.canExecute,false);
  assert.match(prepared.reason,/生命周期管理的查询\/停止调度器/);
  assert.throws(()=>runtime.start(configuredPage(modules.get('model')),true),/生命周期管理/);
  assert.equal(commands.some(row=>/^DV/.test(row.command)),false);
 }finally{await runtime.dispose();}
});


test('native stop cancels the DKDS-owned point timer before shutting down SMUs',async()=>{
 const {modules}=loadModules(true),fake=makeInstrumentContext(modules);
 const runtime=modules.get('measurementRuntime').createRuntime(fake.ctx);
 try{
  await runtime.connectAndInspect({host:'169.254.111.118',port:1225,expectedSerial:'1498377'});
  const page=configuredPage(modules.get('model'));
  runtime.start(page,true);
  for(let i=0;i<30&&fake.timerState.scheduled===0;i++)
   await new Promise(resolve=>setTimeout(resolve,1));
  assert.equal(fake.timerState.scheduled,1,'the first point delay is owned by DKDS DOM runtime');
  runtime.stop();
  const final=await runtime.waitForCompletion();
  assert.equal(final.run.state,'stopped');
  assert.equal(final.run.shutdown,'commands-sent');
  assert.equal(fake.timerState.cancelled,1,'stop cancels the outstanding lifecycle timer');
  assert.equal(fake.timerState.fired,0,'a cancelled settling timer must not fire after stop');
  assert.equal(fake.commands.some(row=>row.command==='TI1\0'),false,'stop during settling does not trigger a measurement');
  assert.equal(fake.commands.filter(row=>/^DV[1-9]\0$/.test(row.command)).at(-1).command,'DV1\0','all active SMUs are commanded off before the run ends');
 }finally{await runtime.dispose();}
});

test('native System Mode stops before the next preview read and waits before approving close',async()=>{
 const {modules}=loadModules(),model=modules.get('model');
 let reading,release;
 const readingStarted=new Promise(resolve=>{reading=resolve;});
 const fake=makeInstrumentContext(modules,{systemPreview:()=>new Promise(resolve=>{release=resolve;reading();})});
 let marker,activeProject={id:'project-a',title:'原始工程'};
 fake.ctx.project.current=()=>activeProject;
 const changes=[];
 const runtime=modules.get('measurementRuntime').createRuntime(fake.ctx,
  {writeSafetyMarker:value=>{marker=value;},onChange:update=>changes.push(update)});
 const page=model.validate(model.initial()).pages.find(page=>page.kind==='dc');
 try{
  await runtime.connectAndInspect({host:'169.254.111.118',port:1225,expectedSerial:'1498377'});
  runtime.start(page,true);
  await readingStarted;
  assert.equal(marker.name,page.name);
  activeProject={id:'project-b',title:'另一工程'};
  const markerBefore=marker,runIdBefore=runtime.status().runId,commandCount=fake.commands.length;
  assert.throws(()=>runtime.start(page,true),/已有测量/);
  assert.equal(marker,markerBefore,'rejected start must not erase the safety marker');
  assert.equal(runtime.status().runId,runIdBefore,'rejected start must not change run ownership');
  assert.equal(fake.commands.length,commandCount,'rejected start must not send an instrument command');
  const close=runtime.prepareToClose();
  runtime.stop();
  assert.equal(runtime.status().activeProjectRun,false);
  assert.equal(runtime.status().runInfo.projectName,'原始工程');
  assert.equal(runtime.status().run.state,'stopping');
  assert.equal(fake.commands.at(-1).command,"RD 'CH1T',1\0");
  release();
  assert.equal(await close,true);
  assert.equal(marker,null);
  const commands=fake.commands.map(row=>row.command);
  const read=commands.lastIndexOf("RD 'CH1T',1\0");
  assert.equal(commands[read+1],'ME4\0');
  assert.ok(commands.indexOf('ZE\0',read+1)>read);
  assert.equal(changes.filter(update=>update.event==='measurement-stopping').length,1);
  assert.equal((await runtime.waitForCompletion()).run.shutdown,'commands-sent');
 }finally{release?.();await runtime.dispose();}
});

test('a timed-out read and closed transport cannot produce a shutdown confirmation',async()=>{
 const {modules}=loadModules(),model=modules.get('model');
 let lost=false;
 const attempts=[];
 const fake=makeInstrumentContext(modules,{systemPreview:()=>{lost=true;throw Error('TCP read timeout; session closed');}});
 const invoke=fake.ctx.capabilities.invoke;
 fake.ctx.capabilities.invoke=(id,method,payload)=>{
  if(lost&&method==='exchange'){
   attempts.push(Buffer.from(payload.base64,'base64').toString('ascii'));
   throw Error('TCP session is unavailable');
  }
  return invoke(id,method,payload);
 };
 const runtime=modules.get('measurementRuntime').createRuntime(fake.ctx);
 await runtime.connectAndInspect({host:'169.254.111.118',port:1225,expectedSerial:'1498377'});
 runtime.start(model.validate(model.initial()).pages[0],true);
 const result=await runtime.waitForCompletion();
 assert.equal(result.run.state,'failed');
 assert.equal(runtime.status().shutdownUnknown,true);
 assert.ok(attempts.includes('ME4\0')&&attempts.includes('ZE\0'));
 assert.equal(await runtime.prepareToClose(),false);
 assert.equal(await runtime.dispose(),false);
 assert.equal(fake.closed,false);
});

test('native runtime refuses disconnect when a final SMU-off ACK is unconfirmed',async()=>{
 const {modules}=loadModules(true),fake=makeInstrumentContext(modules,{failDvAck:true});
 let marker=null;
 const runtimeOptions={wait:async()=>{},readSafetyMarker:()=>marker,writeSafetyMarker:value=>{marker=value;}};
 const runtime=modules.get('measurementRuntime').createRuntime(fake.ctx,runtimeOptions);
 try{
  await runtime.connectAndInspect({host:'169.254.111.118',port:1225,expectedSerial:'1498377'});
  const page=configuredPage(modules.get('model'));
  assert.equal(runtime.prepare(page).canExecute,true);
  runtime.start(page,true);
  const final=await runtime.waitForCompletion();
  assert.equal(final.run.state,'failed');
  assert.equal(final.run.shutdown,'unconfirmed');
  await assert.rejects(()=>runtime.disconnect(),/仪器输出关闭未获确认/);
  assert.equal(runtime.status().connection.phase,'connected');
  assert.equal(fake.closed,false,'the controller must not close a session after an unconfirmed SMU-off ACK');
  assert.equal(runtime.prepare(page).canExecute,false);
  assert.equal(await runtime.dispose(),false);
  assert.equal(fake.closed,false,'deactivation must retain an unconfirmed live session');
  assert.equal(marker.serial,'1498377');
  const reloaded=modules.get('measurementRuntime').createRuntime(fake.ctx,runtimeOptions);
  assert.equal(reloaded.status().shutdownUnknown,true);
  assert.equal(await reloaded.prepareToClose(),false);
  await assert.rejects(()=>reloaded.connect({}),/关闭未获确认/);
  assert.equal(reloaded.acknowledgeShutdown(false),false);
  assert.equal(reloaded.acknowledgeShutdown(true),true);
  assert.equal(reloaded.status().shutdownUnknown,false);
  assert.equal(marker,null);
  assert.equal(runtime.acknowledgeShutdown(true),true);
 }finally{await runtime.dispose();}
});

test('native runtime verifies compact KI4200A identity, physical modules, gates output and publishes real TI rows',async()=>{
 const {modules}=loadModules(true),{ctx,commands,published,timerState}=makeInstrumentContext(modules);
 const runtime=modules.get('measurementRuntime').createRuntime(ctx);
 try{
  const connected=await runtime.connectAndInspect({host:'169.254.111.118',port:1225,
   expectedSerial:'1498377',networkMode:'ethernet'});
  assert.equal(connected.phase,'connected');
  assert.equal(connected.identity.model,'KI4200A');
  assert.equal(connected.identity.format,'compact');
  assert.equal(connected.inventory.physicalModelsVerified,true);
  assert.equal(connected.inventory.hardwareLimitsVerified,true);
  assert.equal(runtime.status().protocolVerified,true);
  assert.ok(commands.filter(row=>['UL\0','DE\0'].includes(row.command)).every(row=>row.noReply===false),
   'module-mode transitions must consume their Ethernet ACK responses');
  const page=configuredPage(modules.get('model'));
  const prepared=runtime.prepare(page);
  assert.equal(prepared.canExecute,true);
  assert.equal(prepared.pointCount,2);
  assert.throws(()=>runtime.start(page,false),/必须经过用户确认/);
  assert.equal(commands.some(row=>/^DV/.test(row.command)),false,
   'no source-output command is sent before the explicit confirmation argument');
  const initial=runtime.start(page,true);
  assert.equal(initial.running,true);
  const final=await runtime.waitForCompletion();
  assert.equal(final.run.state,'completed');
  assert.equal(final.run.shutdown,'commands-sent');
  assert.equal(final.rows,2);
  assert.equal(timerState.scheduled,2,'the supported DKDS DOM timer schedules each configured point delay');
  assert.equal(timerState.fired,2,'completed point timers fire through the DKDS DOM runtime');
  assert.equal(timerState.cancelled,0,'naturally completed timers are not redundantly cancelled');
  assert.equal(final.published.canonical,true);
  assert.equal(published.length,1);
  const artifact=published[0];
  assert.equal(artifact.id,'dkts:kxci:'+initial.runId);
  assert.equal(artifact.metadata.instrumentSerial,'1498377');
  const column=key=>artifact.columns.find(row=>row.key===key);
  assert.deepEqual(Array.from(column('drainVoltageV').values),[0,.1]);
  assert.deepEqual(Array.from(column('drainCurrentA').values),[1e-9,1e-9]);
  assert.deepEqual(Array.from(column('xVoltageV').values),[0,.1]);
  assert.deepEqual(Array.from(column('rawKxciResponse').values),['NAI+1.0000E-09','NAI+1.0000E-09']);
  assert.equal(commands.filter(row=>/^DV[1-9]\0$/.test(row.command)).at(-1).command,'DV1\0');
  assert.equal(commands.at(-1).command,'SP\0','confirm last off command status');
  assert.ok(commands.filter(row=>/^DV/.test(row.command)||row.command==='US\0'||
   row.command===':ERROR:LAST:CLEAR\0').every(row=>row.noReply===false),
   'every write-only KXCI command must consume and validate ACK before the next query');
  await runtime.disconnect();
  assert.equal(runtime.status().connection.phase,'disconnected');
 }finally{await runtime.dispose();}
});


test('busy instrument preflight does not clear buffers or drive or disable other tests',async()=>{
 const {modules}=loadModules(true),fake=makeInstrumentContext(modules,{busyAtStart:true});
 const runtime=modules.get('measurementRuntime').createRuntime(fake.ctx,{wait:async()=>{}});
 try{
  const scanned=await runtime.connectAndInspect({host:'169.254.111.118',port:1225,expectedSerial:'1498377'});
  // The port scan now checks SP first and refuses to enter UL while another test runs,
  // so the run is blocked at preflight instead of at the executor's own busy check.
  assert.match(scanned.inventoryError,/已有测量/);
  let error='';
  try{
   runtime.start(configuredPage(modules.get('model')),true);
   const final=await runtime.waitForCompletion();
   assert.equal(final.run.state,'failed');
   assert.equal(final.run.shutdown,'not-started');
   error=final.run.error;
  }catch(e){error=String(e.message||e);}
  assert.match(error,/已有测量/);
  assert.ok(!fake.commands.some(row=>/^DV/.test(row.command)||row.command==='BC\0'||row.command==='US\0'||row.command==='UL\0'));
 }finally{await runtime.dispose();}
});
test('SP detects syntax error after first output before further source settings',async()=>{
 const {modules}=loadModules(true),fake=makeInstrumentContext(modules,{syntaxOnFirstDv:true});
 const runtime=modules.get('measurementRuntime').createRuntime(fake.ctx,{wait:async()=>{}});
 try{
  await runtime.connectAndInspect({host:'169.254.111.118',port:1225,expectedSerial:'1498377'});
  runtime.start(configuredPage(modules.get('model')),true);
  const final=await runtime.waitForCompletion();
  assert.equal(final.run.state,'failed');
  assert.match(final.run.error,/-992/);
  assert.equal(final.run.shutdown,'commands-sent');
  assert.equal(fake.commands.filter(row=>/^DV[1-9],/.test(row.command)).length,1);
  assert.ok(!fake.commands.some(row=>/^TI/.test(row.command)));
 }finally{await runtime.dispose();}
});
test('real DC model reaches guarded SMU runner in point-by-point mode',async()=>{
 const {modules}=loadModules(true),fake=makeInstrumentContext(modules);
 const model=modules.get('model'),runtime=modules.get('measurementRuntime').createRuntime(fake.ctx);
 try{
  const state=model.validate(model.initial());
  const page=state.pages.find(row=>row.kind==='dc');
  page.dc.preset='point-by-point';
  page.dc.terminals.D.segments[0].stop='0.1';
  page.dc.terminals.D.segments[0].step='0.1';
  await runtime.connectAndInspect({host:'169.254.111.118',port:1225,expectedSerial:'1498377'});
  assert.equal(runtime.prepare(page).canExecute,true);
  runtime.start(page,true);
  const result=await runtime.waitForCompletion();
  assert.equal(result.run.state,'completed');
  assert.equal(result.rows,2);
  assert.equal(fake.commands.filter(row=>row.command==='TI1\0').length,2);
  // R-20261209-011: Auto restores the instrument default floor (100 nA without a preamplifier) each run.
  const rg=fake.commands.findIndex(row=>/^RG 1,/.test(row.command)),ti=fake.commands.findIndex(row=>row.command==='TI1\0');
  assert.ok(rg>=0&&rg<ti,'RG default floor is sent before the first reading');
  assert.equal(Number(fake.commands[rg].command.slice(5,-1)),1e-7);
 }finally{await runtime.dispose();}
});
test('R-20261209-025: Point By Point switches the measurement range at each sweep segment',async()=>{
 const {modules}=loadModules(true),fake=makeInstrumentContext(modules);
 const model=modules.get('model'),runtime=modules.get('measurementRuntime').createRuntime(fake.ctx);
 try{
  const page=model.validate(model.initial()).pages.find(row=>row.kind==='dc');
  page.dc.preset='point-by-point';
  const first=page.dc.terminals.D.segments[0];
  Object.assign(first,{start:'0',stop:'0.1',step:'0.1',range:'0.001'});
  page.dc.terminals.D.segments.push({...first,start:'0.1',stop:'0',step:'-0.1',range:'auto'});
  // R-20261209-029: a 10 mA compliance on the 1 mA range runs with compliance lowered to 1 mA.
  page.dc.terminals.D.limitI='0.01';
  await runtime.connectAndInspect({host:'169.254.111.118',port:1225,expectedSerial:'1498377'});
  assert.equal(runtime.prepare(page).canExecute,true,runtime.prepare(page).reason);
  runtime.start(page,true);
  const result=await runtime.waitForCompletion();
  assert.equal(result.run.state,'completed');
  const sent=fake.commands.map(row=>row.command.replace(/\0$/,'')).filter(c=>/^(DV1,|RI 1,|RG 1,|TI1$)/.test(c));
  const reads=sent.reduce((list,c,i)=>c==='TI1'?[...list,i]:list,[]);
  assert.equal(reads.length,4);
  const before=k=>sent.slice(k?reads[k-1]+1:0,reads[k]);
  assert.ok(before(0).some(c=>c==='RI 1,0.001,0.001'),'segment 1 reads on the fixed 1 mA range, compliance follows the range');
  assert.ok(before(0).some(c=>/^DV1,0,0,0\.001$/.test(c)),'DV carries the lowered compliance');
  assert.ok(before(1).some(c=>c.startsWith('RI 1,0.001,')));
  // Segment 2 starts at the same 0.1 V: DV is sent again and Auto restores the RG floor.
  assert.ok(before(2).some(c=>c.startsWith('DV1,0,0.1,')),'DV is re-sent at the segment boundary');
  assert.ok(before(2).some(c=>c.startsWith('RG 1,'))&&!before(2).some(c=>c.startsWith('RI ')),'Auto segment uses the RG floor');
 }finally{await runtime.dispose();}
});
// R-20261209-035: Point By Point with several cycles runs as a routine instead of failing with
// 「流程当前仅支持仪器原生执行」.
test('R-20261209-035: Point By Point runs several cycles',async()=>{
 const {modules}=loadModules(true),fake=makeInstrumentContext(modules);
 const model=modules.get('model'),runtime=modules.get('measurementRuntime').createRuntime(fake.ctx);
 try{
  const page=model.validate(model.initial()).pages.find(row=>row.kind==='dc');
  page.dc.preset='point-by-point';
  Object.assign(page.dc.terminals.D.segments[0],{start:'0',stop:'0.2',step:'0.1'});
  await runtime.connectAndInspect({host:'169.254.111.118',port:1225,expectedSerial:'1498377'});
  const prepared=runtime.prepareRoutine([page],'2');
  assert.equal(prepared.canExecute,true,prepared.reason);
  runtime.startRoutine([page],'2',true,page.name);
  const result=await runtime.waitForCompletion();
  assert.equal(result.run.state,'completed',result.run.error);
  const sent=fake.commands.map(row=>row.command.replace(/ $/,''));
  assert.equal(sent.filter(c=>c==='TI1').length,6,'3 points in each of 2 cycles');
  assert.equal(sent.filter(c=>c==='US').length,2,'each cycle enters user mode');
 }finally{await runtime.dispose();}
});
test('U1: a fixed range chosen in Point By Point does not block the run after switching to Optimized',async()=>{
 const {modules}=loadModules(true),fake=makeInstrumentContext(modules);
 const model=modules.get('model'),runtime=modules.get('measurementRuntime').createRuntime(fake.ctx);
 try{
  const page=model.validate(model.initial()).pages.find(row=>row.kind==='dc');
  for(const segment of page.dc.terminals.D.segments)segment.range='0.001';
  await runtime.connectAndInspect({host:'169.254.111.118',port:1225,expectedSerial:'1498377'});
  page.dc.preset='optimized';
  const prepared=runtime.prepare(page);
  assert.equal(prepared.canExecute,true,prepared.reason);
  assert.equal(page.dc.terminals.D.segments[0].range,'0.001','the hidden choice is kept for Point By Point');
 }finally{await runtime.dispose();}
});
test('U2: Point By Point on limit — Stop ends the run, Flag-and-continue finishes every point',async()=>{
 for(const [onLimit,state,rows] of [['stop','failed',1],['skip','completed',2]]){
  const {modules}=loadModules(true),fake=makeInstrumentContext(modules,{tiCompliance:true});
  const model=modules.get('model'),runtime=modules.get('measurementRuntime').createRuntime(fake.ctx);
  try{
   const page=model.validate(model.initial()).pages.find(row=>row.kind==='dc');
   page.dc.preset='point-by-point';page.dc.strategy.onLimit=onLimit;
   page.dc.terminals.D.segments[0].stop='0.1';page.dc.terminals.D.segments[0].step='0.1';
   await runtime.connectAndInspect({host:'169.254.111.118',port:1225,expectedSerial:'1498377'});
   runtime.start(page,true);
   const result=await runtime.waitForCompletion();
   assert.equal(result.run.state,state,onLimit);
   assert.equal(result.rows,rows,onLimit);
   const table=fake.published.find(row=>row.kind==='data.table'||row.columns);
   assert.equal(table.metadata.dktsSettings.dc.strategy.onLimit,onLimit,'U4: the table keeps the settings it was measured with');
   assert.match(table.name,/0→0\.1 V · 限 0\.01 A · 逐点/);
  }finally{await runtime.dispose();}
 }
});
test('R-20261208-020/022: on limit defaults to Continue (every level applied, real readings kept); Stop only when the user picks it',async()=>{
 const {modules}=loadModules(true),model=modules.get('model');
 const fresh=model.validate(model.initial()).pages.find(row=>row.kind==='dc');
 assert.equal(fresh.dc.strategy.onLimit,'skip');
 const migrate=(onLimit,limitPolicy)=>{const s=model.validate(model.initial()),dc=s.pages.find(row=>row.kind==='dc').dc;
  dc.strategy.onLimit=onLimit;if(limitPolicy===undefined)delete dc.strategy.limitPolicy;else dc.strategy.limitPolicy=limitPolicy;
  return model.validate(s).pages.find(row=>row.kind==='dc').dc.strategy.onLimit;};
 assert.equal(migrate('stop',undefined),'skip','a Stop filled in by an old migration is not a user choice');
 assert.equal(migrate('hold',2),'skip','the removed Do-not-raise option opens as the default');
 assert.equal(migrate('stop',2),'stop','a Stop picked under policy 2 stays');
 assert.equal(migrate('stop',3),'stop');
 const fake=makeInstrumentContext(modules,{tiCompliance:true}),runtime=modules.get('measurementRuntime').createRuntime(fake.ctx);
 try{
  const page=model.validate(model.initial()).pages.find(row=>row.kind==='dc');
  page.dc.preset='point-by-point';
  page.dc.strategy.markCompliance=true;// R-20261209-006: C flags are opt-in
  page.dc.outputs='Id, Vd';// R-20261209-014: the voltage is read and saved only when Outputs lists it
  const seg=page.dc.terminals.D.segments[0];
  page.dc.terminals.D.segments=[{...seg,start:'0',stop:'0.2',step:'0.1'},{...seg,start:'0.2',stop:'0',step:'-0.1'}];
  await runtime.connectAndInspect({host:'169.254.111.118',port:1225,expectedSerial:'1498377'});
  runtime.start(page,true);
  const result=await runtime.waitForCompletion();
  assert.equal(result.run.state,'completed');
  const levels=fake.commands.map(r=>r.command).filter(c=>/^DV1,0,/.test(c)).map(c=>Number(c.split(',')[2]));
  assert.ok(levels.some(v=>Math.abs(v-0.2)<1e-12),'the set levels are still applied after compliance: '+levels.join(' '));
  const table=fake.published.find(row=>row.kind==='data.table'||row.columns);
  assert.equal(table.rowCount,6,'every point is a real sample row');
  const status=table.columns.find(c=>c.key==='measurementStatus').values;
  assert.ok(status.every(v=>v==='C'),'compliance is flagged on each row');
  const volts=table.columns.find(c=>c.key==='drainVoltageV').values;
  assert.ok(volts.every(Number.isFinite),'the voltage read at compliance is recorded');
 }finally{await runtime.dispose();}
});
test('real time model executes fixed-bias events with selected integration and actual times',async()=>{
 const {modules}=loadModules(true),fake=makeInstrumentContext(modules);
 const model=modules.get('model'),runtime=modules.get('measurementRuntime').createRuntime(fake.ctx,{getSmuIntegration:()=> 'long'});
 try{
  const state=model.add(model.validate(model.initial()),'time'),page=state.pages.at(-1);
  page.timing.mode='native-fixed';
  page.timing.integrationPreset='short';
  assert.equal(model.timeReference(page),'S');
  assert.deepEqual(Array.from(model.timeGroundNodes(page)),['GND','S']);
  page.timing.reference='GND';
  page.timing.segments[0].durationS='0.3';
  page.timing.segments[0].bias.D='0.1';
  page.timing.events[0]={...page.timing.events[0],startS:'0.05',intervalS:'0.1',averageS:'0.08',points:'2'};
  await runtime.connectAndInspect({host:'169.254.111.118',port:1225,expectedSerial:'1498377'});
  assert.match(runtime.prepare({...page,timing:{...page.timing,reference:'D'}}).reason,/GNDU/);
  const inherited=runtime.prepare({...page,timing:{...page.timing,integrationPreset:'instrument'}});
  assert.equal(inherited.input.timeProgram.integration,'IT3');
  assert.equal(runtime.prepare(page).canExecute,true);
  runtime.start(page,true);
  const result=await runtime.waitForCompletion();
  assert.equal(result.run.state,'completed');
  assert.equal(result.rows,2);
  assert.equal(fake.commands.filter(row=>row.command==='IT1\0').length,1);
  assert.ok(fake.commands.some(row=>row.command==='NR 2\0'));
  assert.equal(fake.commands.filter(row=>row.command==='ME1\0').length,1);
  assert.equal(fake.commands.filter(row=>row.command==='TI1\0').length,0);
  const rows=result.run.rows;
  assert.deepEqual(Array.from(rows,row=>row.timeS),[0,0.12]);
  assert.ok(rows.every(row=>row.source==='4200A-KXCI-DO'));
 }finally{await runtime.dispose();}
});

test('retention reuses verified SMU time reads, turns output off between reads, and plots measured resistance',async()=>{
 const {modules}=loadModules(),model=modules.get('model'),mock=makeInstrumentContext(modules);
 const api=modules.get('measurementRuntime');
 const page=model.add(model.validate(model.initial()),'retention').pages.at(-1);
 Object.assign(page.timing,{readType:'legacy',firstS:'0.001',lastS:'0.004',points:'3',readSettleS:'0.01',spacing:'log'});
 const settings=api.pageToSweepProgram(page,model);
 assert.deepEqual(Array.from(settings.retentionSchedule,t=>Math.round(t*1000)),[1,2,4]);
 assert.throws(()=>api.pageToSweepProgram({...page,timing:{...page.timing,holdV:'0.1'}},model),/旧版/);
 const runtime=api.createRuntime(mock.ctx);
 try{
  await runtime.connectAndInspect({host:'169.254.111.118',port:1225,expectedSerial:'1498377'});
  const prepared=runtime.prepare(page);
  assert.equal(prepared.canExecute,true,prepared.reason);
  assert.equal(prepared.pointCount,3);
  assert.equal(runtime.start(page,true).totalPoints,3);
  const result=await runtime.waitForCompletion();
  assert.equal(result.run.state,'completed',result.run.error);
  assert.equal(result.run.shutdown,'commands-sent');
  const ordered=mock.commands.map(row=>row.command);
  const starts=ordered.flatMap((command,i)=>command==='ME1\0'?[i]:[]);
  assert.equal(starts.length,3);
  assert.equal(ordered.filter(cmd=>cmd==='WT 0.01\0').length,3);
  assert.ok(starts.every((index,i)=>ordered.slice(index,starts[i+1]).includes('ZE\0')));
  const [artifact]=mock.published;
  assert.equal(artifact.rowCount,3);
  assert.equal(artifact.metadata.timeOrigin,'host-receipt');
  const read=(key)=>artifact.columns.find(c=>c.key===key).values;
  assert.deepEqual(Array.from(read('retentionResistanceOhm'),Math.round),[100000000,100000000,100000000]);
  // R-20261209-014: only Vd, Id, R and the time axis are saved.
  assert.equal(artifact.columns.map(c=>c.key).sort().join(','),'drainCurrentA,drainVoltageV,retentionResistanceOhm,timeS');
  const store={columnMetadata:()=>artifact.columns.map(c=>({...c,length:c.values.length})),
   readColumnRange:(_,key,{start,limit})=>({values:read(key).slice(start,start+limit)})};
  const curves=model.curvesFromArtifacts([{artifactId:artifact.id,name:artifact.name}],store,{axis:'rt'});
  assert.equal(curves.length,1);
  assert.equal(curves[0].points.length,3);
 }finally{await runtime.dispose();}
});

test('retention can stop during a long interval without applying the next read bias',async()=>{
 const {modules}=loadModules(),model=modules.get('model'),mock=makeInstrumentContext(modules);
 const page=model.add(model.validate(model.initial()),'retention').pages.at(-1);
 Object.assign(page.timing,{readType:'legacy',firstS:'0',lastS:'60',points:'2',spacing:'linear'});
 let enterLongWait;
 const waiting=new Promise(resolve=>{enterLongWait=resolve;});
 const timeout=mock.ctx.ui.dom.timeout;
 mock.ctx.ui.dom.timeout=(callback,delay)=>{
  const cancel=timeout(callback,delay);
  if(delay>1000)enterLongWait();
  return cancel;
 };
 const runtime=modules.get('measurementRuntime').createRuntime(mock.ctx);
 try{
  await runtime.connectAndInspect({host:'169.254.111.118',port:1225,expectedSerial:'1498377'});
  runtime.start(page,true);
  await waiting;
  runtime.stop();
  const result=await runtime.waitForCompletion();
  assert.equal(result.run.state,'stopped',result.run.error);
  assert.equal(result.rows,1);
  assert.equal(result.run.shutdown,'commands-sent');
  assert.equal(mock.commands.filter(row=>row.command==='ME1\0').length,1);
 }finally{await runtime.dispose();}
});

test('saved native time keeps the selected gate view, original raw readback, and originating project',async()=>{
 const {modules}=loadModules(),fake=makeInstrumentContext(modules,{gateTimeSignals:true});
 const original={id:'project-a',history:{}},other={id:'project-b',history:{}};
 let project=original;
 fake.ctx.project.current=()=>project;
 const model=modules.get('model'),runtime=modules.get('measurementRuntime').createRuntime(fake.ctx);
 try{
  const page=model.add(model.validate(model.initial()),'time').pages.at(-1);
  page.timing.mode='native-fixed';
  page.timing.events=[{...page.timing.events[0],terminal:'G',points:'2'},
   {...page.timing.events[0],terminal:'G',quantity:'Voltage',points:'2'}];
  await runtime.connectAndInspect({host:'169.254.111.118',port:1225,expectedSerial:'1498377'});
  runtime.start(page,true);
  assert.equal(runtime.status().activeProjectRun,true);
  assert.deepEqual(Array.from(runtime.status().run.timeSignals),['Ig','Vg']);
  project=other;
  assert.equal(runtime.status().activeProjectRun,false);
  const result=await runtime.waitForCompletion();
  assert.equal(result.run.state,'completed');
  assert.equal(result.publicationDeferred,true);
  assert.equal(fake.published.length,0);
  runtime.flushPendingResults();
  project={id:original.id,history:{}};
  runtime.flushPendingResults();
  assert.equal(fake.published.length,0);
  project=original;
  runtime.flushPendingResults();
  runtime.flushPendingResults();
  assert.equal(fake.published.length,1);
  const [artifact]=fake.published;
  assert.deepEqual(Array.from(artifact.metadata.dktsScope.timeSignals),['Ig','Vg']);
  assert.equal(artifact.metadata.dktsScope.pageId,page.id);
  assert.ok(artifact.name.startsWith(page.name+' · '));
  const store={
   columnMetadata:()=>artifact.columns.map(c=>({...c,length:c.values.length})),
   readColumnRange:(_,key,{start,limit})=>({values:artifact.columns.find(c=>c.key===key).values.slice(start,start+limit)}),
  };
  const refs=[{artifactId:artifact.id,name:artifact.name,timeSignals:artifact.metadata.dktsScope.timeSignals}];
  const current=model.curvesFromArtifacts(refs,store,{axis:'it'});
  const voltage=model.curvesFromArtifacts(refs,store,{axis:'vt'});
  assert.equal(current.length,1);
  assert.equal(voltage.length,1);
  assert.ok(current[0].label.endsWith(' · Ig'));
  assert.ok(voltage[0].label.endsWith(' · Vg'));
  assert.deepEqual(Array.from(current[0].points,p=>p.y),[3e-9,4e-9]);
  assert.deepEqual(Array.from(voltage[0].points,p=>p.y),[0.5,0.5]);
  assert.equal(model.curvesFromArtifacts([{...refs[0],timeSignals:['Vg']}],store,{axis:'it'}).length,0);
  const legacy=model.curvesFromArtifacts([{artifactId:artifact.id,name:artifact.name}],store,{axis:'it'});
  // Legacy System Mode still requests the original raw channels. The
  // selected gate plot does not reinterpret unrelated columns as outputs.
  assert.equal(legacy.length,0);
  assert.ok(fake.commands.some(c=>c.command==="DO 'I1' "));
 }finally{await runtime.dispose();}
});

test('Rev F scoped System Mode can run independently of the old User Mode gate',async()=>{
 const {modules}=loadModules(false),fake=makeInstrumentContext(modules);
 const model=modules.get('model'),runtime=modules.get('measurementRuntime').createRuntime(fake.ctx,{wait:async()=>{},getSmuIntegration:()=> 'long'});
 try{
  const state=model.validate(model.initial()),page=state.pages.find(p=>p.kind==='dc');
  page.dc.preset='optimized';
  page.dc.terminals.D.minimumRangeA='1e-6';
  page.dc.terminals.D.segments[0].stop='0.1';
  page.dc.terminals.D.segments[0].step='0.1';
  await runtime.connectAndInspect({host:'169.254.111.118',port:1225,expectedSerial:'1498377'});
  assert.equal(runtime.prepare(page).canExecute,true);
  runtime.start(page,true);const result=await runtime.waitForCompletion();
  assert.equal(result.run.state,'completed');
  assert.equal(result.rows,2);
  assert.equal(result.published.canonical,true);
  assert.equal(fake.commands.filter(c=>c.command==='ME1\0').length,1);
  assert.ok(fake.commands.some(c=>c.command==='IT3\0'));
  assert.ok(fake.commands.some(c=>c.command==='RG 1,0.000001\0'));
  assert.ok(!fake.commands.some(c=>/^(DV|TI)/.test(c.command)));
  // R-20261209-012: only the Outputs signal (Id) is read.
  assert.deepEqual(fake.commands.filter(c=>c.command.startsWith('LI ')).map(c=>c.command),["LI 'I1'\0"]);
  // R-20261209-014: the saved table is the Xsweep setting plus the Outputs signal, nothing else.
  const table=fake.published.find(row=>row.columns);
  assert.equal(table.columns.map(c=>c.key).sort().join(','),'drainCurrentA,plannedXVoltageV');
 }finally{await runtime.dispose();}
});

test('segmented pulse uses the verified PMU port, exact total duration and original readback',async()=>{
 const {modules}=loadModules(),model=modules.get('model'),runtimeModule=modules.get('measurementRuntime');
 const seeded=model.validate(model.initial()),timePage=seeded.pages.find(p=>p.kind==='time');
 let project=model.select(seeded,timePage.id);
 project=model.editTiming(project,{mode:model.TIME_PMU_MODE});
 project=model.edit(project,'D',{resource:'PMU1-1'});
 const page=project.pages.find(p=>p.id===timePage.id),pmu=page.timing.pmu;
 assert.equal(page.kind,'time');
 assert.equal(page.timing.mode,model.TIME_PMU_MODE);
 const steps={...pmu.biasSteps,loops:'2',segments:[
  {...pmu.biasSteps.segments[0],durationUs:'5'},
  {...pmu.biasSteps.segments[1],biasV:'0.8',durationUs:'25',measureStartUs:'3'},
  {...pmu.biasSteps.segments[2],durationUs:'4'}
 ]};
 assert.equal(pmu.mode,'waveform','R-20261209-019: time tests default to Waveform');
 Object.assign(pmu,{biasSteps:steps,mode:'spot',loadOhms:'1000000',currentRangeA:'0.01',sampleStepUs:'0.5'});
 const capabilities=modules.get('dkts-capabilities');
 const preview=capabilities.segmentArbPreview(pmu);
 assert.equal(preview.durationTicks,3400);
 assert.deepEqual(Array.from(preview.segments,s=>[s.startV,s.stopV]),[[0,0],[0,.8],[.8,.8],[.8,0],[0,0]]);
 assert.deepEqual({...preview.segments[2].window},{startTicks:802,endTicks:2998});
 const hardware=modules.get('dkts-kxci-measurement');
 const blockedDatabase=JSON.parse(JSON.stringify(capabilities.DATABASE));
 blockedDatabase.safetyPolicies.kxci.allowSegmentArbOutput=false;
 modules.set('dkts-capabilities',{...capabilities,DATABASE:blockedDatabase});
 const fake=makeInstrumentContext(modules,{pmu:true});
 const blocked=runtimeModule.createRuntime(fake.ctx,{wait:async()=>{}});
 const endpoint={host:'169.254.111.118',port:1225,expectedSerial:'1498377'};
 try{
  await blocked.connectAndInspect(endpoint);
  const check=blocked.prepare(page);
  assert.equal(check.ready,true,check.reason);
  assert.equal(check.canExecute,false);
  assert.throws(()=>blocked.start(page,true),/未开放/);
  assert.ok(fake.commands.every(row=>!row.command.startsWith(':PMU:')));
 }finally{await blocked.dispose();}
 modules.set('dkts-capabilities',capabilities);
 const commissioned=makeInstrumentContext(modules,{pmu:true});
 const runtime=runtimeModule.createRuntime(commissioned.ctx,{wait:async()=>{}});
 try{
  await runtime.connectAndInspect(endpoint);
  const prepared=runtime.prepare(page);
  assert.equal(prepared.canExecute,true,prepared.reason);
  const {pulse}=prepared.compiled;
  assert.equal(pulse.durationTicksExact,'6800');
  assert.equal(pulse.expected,2);
  assert.ok(pulse.setup.includes(':PMU:SARB:SEQ:TIME 1,1,0.000005,0.00000002,0.00002496,0.00000002,0.000004'));
  assert.ok(pulse.setup.includes(':PMU:SAMPLE:RATE 2000000'));
  assert.ok(pulse.setup.includes(':PMU:SARB:SEQ:MEAS:START 1,1,0,0,0.000003,0,0'));
  assert.ok(pulse.setup.includes(':PMU:SARB:SEQ:MEAS:STOP 1,1,0,0,0.00002496,0,0'));
  const invalidWindow={...pmu,biasSteps:{...steps,segments:steps.segments.map((s,i)=>i===1?{...s,measureStopUs:'26'}:s)}};
  assert.throws(()=>hardware.compileSweep({...prepared.input,settings:invalidWindow},{inventory:prepared.inventory,capabilities}),/窗口/);
  runtime.start(page,true);
  const result=await runtime.waitForCompletion();
  assert.equal(result.run.state,'completed',result.run.error);
  assert.equal(result.run.shutdown,'commands-sent');
  assert.equal(result.rows,2);
  assert.deepEqual(Array.from(result.run.rows,r=>[r.timeS,r.pulseVoltageV,r.rawKxciResponse]),[
   [0.00003,0.75,'0.75,1E-6,0.00003,0'],[0.000061,0.76,'0.76,1.1E-6,0.000061,0']
  ]);
  assert.equal(result.published.canonical,true);
  const commands=commissioned.commands.map(row=>row.command);
  assert.equal(commands.filter(c=>c===':PMU:EXECUTE\0').length,1);
  assert.ok(commands.indexOf(':PMU:OUTPUT:STATE 1,0\0')<commands.lastIndexOf(':PMU:DATA:GET 1,0,2,VH,IH,TH,SH\0'));
 }finally{await runtime.dispose();}
});

test('linear time sampling rejects oversized grids and can repair older saved plans',()=>{
 const {modules}=loadModules(),model=modules.get('model');
 const project=model.initial(),timePage=project.pages.find(page=>page.kind==='time');
 project.activeId=timePage.id;
 timePage.timing.mode='linear-step';
 const timing=timePage.timing;
 assert.equal(model.timeGrid({...timing,sampleStepS:'0.0000152587890625'}).samplePoints,65536);
 for(const sampleStepS of ['1e-12','1e-100','0','2']){
  assert.throws(()=>model.timeGrid({...timing,sampleStepS}),error=>error.field==='sampleStepS');
 }
 timing.sampleStepS='1e-12';
 const restored=model.validate(JSON.parse(JSON.stringify(project)));
 assert.equal(restored.pages.find(page=>page.id===timePage.id).timing.sampleStepS,'1e-12');
 assert.throws(()=>model.editTiming(restored,{sampleStepS:'1e-9'}),error=>error.field==='sampleStepS');
 const repaired=model.editTiming(restored,{sampleStepS:'0.001'});
 assert.equal(model.timedSummary('time',repaired.pages.find(page=>page.id===timePage.id).timing).samplePoints,1000);
});

test('Pulse I–V switches from DC, restores both configurations, and publishes spot records from mocked instrument replies',async()=>{
 const {modules}=loadModules(),model=modules.get('model'),capabilities=modules.get('dkts-capabilities');
 const runtimeModule=modules.get('measurementRuntime');
 const original=model.initial(),id=original.activeId;
 const dc=model.setIvType(original,'point-by-point');
 const dcProfile=dc.pages.find(p=>p.id===id).dc;
 let project=model.setIvType(dc,'pulse');
 assert.equal(project.activeId,id);
 assert.equal(project.pages.find(p=>p.id===id).name,'Pulse I–V');
 project=model.editTiming(project,{start:'0.5',step:'0.5',loadOhms:'1000000',currentRangeA:'0.01'});
 const restored=model.setIvType(JSON.parse(JSON.stringify(project)),'point-by-point');
 assert.deepEqual(restored.pages.find(p=>p.id===id).dc,dcProfile);
 const both=model.setIvType(restored,'pulse');
 const snapshot=model.templateSnapshot(both,'test',id);
 const imported=model.insertSetup(original,snapshot);
 assert.deepEqual(imported.pages.find(p=>p.id===imported.activeId).ivAlternate,dcProfile);
 project=model.edit(both,'D',{resource:'PMU1-1'});
 const page=project.pages.find(p=>p.id===id);
 assert.equal(page.timing.start,'0.5');
 const endpoint={host:'169.254.111.118',port:1225,expectedSerial:'1498377'};
 const blockedDatabase=JSON.parse(JSON.stringify(capabilities.DATABASE));
 blockedDatabase.safetyPolicies.kxci.allowPulseModeOutput=false;
 modules.set('dkts-capabilities',{...capabilities,DATABASE:blockedDatabase});
 const guarded=makeInstrumentContext(modules,{pmu:true});
 const blocked=runtimeModule.createRuntime(guarded.ctx,{wait:async()=>{}});
 try{
  await blocked.connectAndInspect(endpoint);
  const prepared=blocked.prepare(page);
  assert.equal(prepared.ready,true,prepared.reason);
  assert.equal(prepared.canExecute,false);
  assert.throws(()=>blocked.start(page,true),/未开放/);
  assert.ok(guarded.commands.every(row=>!row.command.startsWith(':PMU:')));
 }finally{await blocked.dispose();}
 modules.set('dkts-capabilities',capabilities);
 const fixture=makeInstrumentContext(modules,{pmu:true});
 const runtime=runtimeModule.createRuntime(fixture.ctx,{wait:async()=>{}});
 try{
  await runtime.connectAndInspect(endpoint);
  const prepared=runtime.prepare(page);
  assert.equal(prepared.canExecute,true,prepared.reason);
  assert.equal(prepared.compiled.pulse.expected,2);
  assert.throws(()=>runtime.start(page,false),/确认接线/);
  assert.ok(fixture.commands.every(row=>!row.command.startsWith(':PMU:')));
  assert.ok(prepared.compiled.pulse.setup.includes(':PMU:SWEEP:PULSE:AMPLITUDE 1,0.5,1,0.5,0,0'));
  const spotWindow=prepared.compiled.pulse.setup.find(command=>command.startsWith(':PMU:TIMES:PIV 1,'));
  assert.ok(spotWindow,prepared.compiled.pulse.setup.join('\n'));
  const [,start,stop]=spotWindow.split(',').map(Number);
  assert.ok(Math.abs(start-0.2)<1e-9&&Math.abs(stop-0.8)<1e-9,spotWindow);
  runtime.start(page,true);
  const result=await runtime.waitForCompletion();
  assert.equal(result.run.state,'completed',result.run.error);
  assert.equal(result.published.canonical,true);
  assert.deepEqual(Array.from(result.run.rows,row=>[row.pulseProgram,row.timeS,row.rawKxciResponse]),[
   ['pulse-sweep',0.00003,'0.75,1E-6,0.00003,0'],['pulse-sweep',0.000061,'0.76,1.1E-6,0.000061,0']
  ]);
  const commands=fixture.commands.map(row=>row.command);
  assert.ok(commands.includes(':PMU:EXECUTE\0'));
  assert.ok(commands.indexOf(':PMU:OUTPUT:STATE 1,0\0')<commands.lastIndexOf(':PMU:DATA:GET 1,0,2,VH,IH,TH,SH\0'));
 }finally{await runtime.dispose();}
});

test('SMU Pulse I–V uses the installed LPT module and publishes only returned values',async()=>{
 const {modules}=loadModules(),model=modules.get('model');
 const makePage=()=>{
  let project=model.setIvType(model.initial(),'pulse-smu');
  const page=project.pages.find(row=>row.id===project.activeId);
  assert.equal(page.timing.testMode,'smu-sweep');
  project=model.editTiming(project,{smu:{...page.timing.smu,start:'0.1',stop:'0.2',step:'0.1',gateRole:'condition',gateV:'1.2'}});
  return project.pages.find(row=>row.id===project.activeId);
 };
 const page=makePage();
 assert.throws(()=>model.smuPulseSummary({...page.timing.smu,onMs:'0.05'}),/5–20000/);
 const endpoint={host:'169.254.111.118',expectedSerial:'1498377'};
 const fixture=makeInstrumentContext(modules,{smuPulse:true,kultNumericReply:true});
 const runtime=modules.get('measurementRuntime').createRuntime(fixture.ctx,{wait:async()=>{}});
 try{
  await runtime.connectAndInspect(endpoint);
  const prepared=runtime.prepare(page);
  assert.equal(prepared.canExecute,true,prepared.reason);
  assert.equal(prepared.compiled.commandMode,'KXCI-SMU-PULSE-KULT');
  assert.deepEqual({...prepared.channels},{drain:1,gate:2});
  assert.match(prepared.compiled.smuPulse.moduleExecute,/Smupulse\(1,2,0.1,0.2,2,5,20,1.2,0.001,0.2,0,0.001,2,0,1,/,'Pulse I–V sends range 0 (autorange)');
  assert.throws(()=>runtime.start(page,false),/必须经过用户确认/);
  assert.equal(fixture.commands.some(row=>row.command.startsWith('EX DKTSsmu')),false);
  runtime.start(page,true);
  const result=await runtime.waitForCompletion();
  assert.equal(result.run.state,'completed',result.run.error);
  assert.equal(result.run.shutdown,'commands-sent');
  assert.equal(result.rows,2);
  assert.equal(result.published?.canonical,true,result.publishError);
  assert.deepEqual(Array.from(result.run.rows,row=>row.drainVoltageV),[0.101,0.197]);
  assert.equal(result.run.rows[0].gateVoltageV,undefined);
  assert.equal(result.run.rows[0].plannedGateVoltageV,1.2);
  assert.equal(result.run.rows[1].measurementCompleteness,'partial');
  assert.equal(result.run.rows[1].rawKxciResponse,'0.197;1E22;0.045');
  assert.equal(fixture.published[0].metadata.timeOrigin,'instrument-after-mpulse');
  const commands=fixture.commands.map(row=>row.command);
  assert.ok(commands.indexOf('GD DKTSsmu Smupulse\0')<commands.findIndex(command=>command.startsWith('EX DKTSsmu')));
  assert.ok(commands.includes('ZE\0'));
  assert.ok(fixture.published[0].columns.some(c=>c.key==='drainVoltageV'),'Outputs default keeps Vd');
 }finally{await runtime.dispose();}
 // R-20261209-013: Outputs "Id" saves only the current; the module still measured both.
 {
  assert.equal(JSON.stringify(model.pulseOutputQuantities({outputs:'Id'})),'{"V":false,"I":true,"N":false}');
  assert.equal(JSON.stringify(model.pulseOutputQuantities({outputs:''})),'{"V":true,"I":true,"N":false}');
  assert.throws(()=>model.timedSummary('pulse',{...page.timing,outputs:'Ix'}),/Outputs/);
  // R-20261209-015: Index (pulse number) is an Output like V and I, but not on its own.
  assert.equal(JSON.stringify(model.pulseOutputQuantities({outputs:'Id, Index'})),'{"V":false,"I":true,"N":true}');
  assert.throws(()=>model.timedSummary('pulse',{...page.timing,outputs:'Index'}),/current or voltage/);
  const onlyI={...page,timing:{...page.timing,outputs:'Id'}};
  const fixture=makeInstrumentContext(modules,{smuPulse:true,kultNumericReply:true});
  const api=modules.get('measurementRuntime').createRuntime(fixture.ctx,{wait:async()=>{}});
  try{
   await api.connectAndInspect(endpoint);
   api.start(onlyI,true);
   const result=await api.waitForCompletion();
   assert.equal(result.published?.canonical,true,result.publishError);
   const keys=fixture.published[0].columns.map(c=>c.key);
   assert.ok(keys.includes('drainCurrentA'));
   assert.ok(!keys.includes('drainVoltageV'));
   assert.ok(!keys.includes('point'),'Index is saved only when chosen');
  }finally{await api.dispose();}
 }
 for(const [options,message] of [
  [{missingKult:true},/GD DKTSsmu Smupulse.*插件管理器 → Keithley 4200A/],
  [{staleKult:true},/本次运行的关断回执/],
  [{kultShutdownFails:true},/ZE/]
 ]){
  const failure=makeInstrumentContext(modules,{smuPulse:true,...options});
  const api=modules.get('measurementRuntime').createRuntime(failure.ctx,{wait:async()=>{}});
  try{
   await api.connectAndInspect(endpoint);
   api.start(page,true);
   const result=await api.waitForCompletion();
   assert.equal(result.run.state,'failed');
   assert.match(result.run.error,message);
   if(options.missingKult){
    assert.equal(result.run.shutdown,'not-started');
    assert.equal(failure.commands.some(row=>row.command.startsWith('EX DKTSsmu')),false);
   }
   if(options.staleKult)assert.equal(result.rows,0);
   if(options.kultShutdownFails){
    assert.equal(result.run.shutdown,'unconfirmed');
    assert.equal(api.prepare(page).canExecute,false);
   }
  }finally{await api.dispose();}
 }
 const stopped=makeInstrumentContext(modules,{smuPulse:true,kultPersistentBusy:true});
 let cancel;
 const api=modules.get('measurementRuntime').createRuntime(stopped.ctx,{wait:async()=>{cancel();}});
 try{
  cancel=()=>api.stop();
  await api.connectAndInspect(endpoint);
  api.start(page,true);
  const result=await api.waitForCompletion();
  assert.equal(result.run.state,'stopped',result.run.error);
  assert.equal(result.run.shutdown,'commands-sent');
  assert.equal(result.rows,0);
  assert.ok(stopped.commands.some(row=>row.command==='AB\0'));
 }finally{await api.dispose();}
});

test('one Pulse I–V resolves explicit ports and verified RPM without discarding configured scan intent',async()=>{
 const {modules}=loadModules(),model=modules.get('model');
 let project=model.setIvType(model.initial(),'pulse');
 const page=()=>project.pages.find(row=>row.id===project.activeId);
 project=model.editTiming(project,{loadOhms:'1000000',start:'0.2',stop:'1',step:'0.2'});
 const endpoint={host:'169.254.111.118',expectedSerial:'1498377'};
 const fixture=makeInstrumentContext(modules,{pmu:true});
 const runtime=modules.get('measurementRuntime').createRuntime(fixture.ctx,{wait:async()=>{}});
 try{
  await runtime.connectAndInspect(endpoint);
  let result=runtime.prepare(page());
  assert.equal(result.input.executionMode,'smu-pulse');
  assert.equal(result.input.settings.start,0.2);
  project=model.editTiming(project,{widthUs:'50',windowStartUs:'10',windowTimeUs:'20'});
  result=runtime.prepare(page());
  assert.equal(result.canExecute,false);
  assert.match(result.reason,/需要 4225/);
  assert.ok(fixture.commands.every(({command})=>!command.startsWith('EX DKTSsmu')&&!command.startsWith(':PMU:')));
  project=model.edit(project,'D',{resource:'PMU1-1'});
  result=runtime.prepare(page());
  assert.equal(result.input.executionMode,'pulse');
  assert.equal(result.input.settings.widthUs,'50');
  assert.equal(result.input.settings.start,'0.2');
  project=model.editTiming(project,{testMode:'smu-sweep',smu:{start:'0.3',stop:'0.9',step:'0.3',onMs:'10',gateRole:'condition',gateV:'1.4'}});
  assert.match(runtime.prepare(page()).reason,/独立 SMU/);
  project=model.edit(project,'G',{resource:'PMU1-2'});
  assert.match(runtime.prepare(page()).reason,/独立 SMU/);
  // Changing ports alone cannot turn a saved explicit SMU test into a PMU test.
  const smuProject=project;
  project=model.editTiming(project,model.pulseSweepSettings(page().timing,'sweep'));
  project=model.editTiming(project,{secondary:{...page().timing.secondary,loadOhms:'1000000'}});
  result=runtime.prepare(page());
  assert.equal(result.canExecute,true,result.reason);
  assert.equal(result.input.settings.start,'0.3');
  assert.equal(result.input.secondary.settings.fixedV,'1.4');
  assert.equal(result.input.settings.widthUs,'50');
  project=smuProject;
  project=model.edit(project,'D',{resource:'SMU1'});
  assert.match(runtime.prepare(page()).reason,/栅极|核对 SMU 脉冲端口/);
  project=model.edit(project,'G',{resource:'SMU2'});
  result=runtime.prepare(page());
  assert.equal(result.input.settings.onMs,10);
  assert.equal(result.input.settings.gateV,1.4);
 }finally{await runtime.dispose();}
 const routed=makeInstrumentContext(modules,{pmu:true,rpm:true});
 const rpmRuntime=modules.get('measurementRuntime').createRuntime(routed.ctx,{wait:async()=>{}});
 try{
  project=model.setIvType(model.initial(),'pulse');
  project=model.editTiming(project,{loadOhms:'1000000'});
  await rpmRuntime.connectAndInspect(endpoint);
  assert.match(rpmRuntime.prepare(page()).reason,/确认 RPM 接线/);
  assert.equal(rpmRuntime.topologyReceipt(),null);
  rpmRuntime.confirmWiring([{pmu:'PMU1-1',smu:'SMU1'}]);
  const receipt=rpmRuntime.topologyReceipt();
  assert.equal(receipt.source,'user-confirmed-kcon-wiring');assert.equal(receipt.links[0].smu,'SMU1');
  assert.equal(receipt.serial,undefined);assert.equal(receipt.signature,undefined);
  const prepared=rpmRuntime.prepare(page());
  assert.equal(prepared.canExecute,true,prepared.reason);
  assert.equal(prepared.input.resource,'PMU1-1');
  assert.equal(prepared.compiled.pulse.withRpm,true);
  project=model.setIvType(model.initial(),'pulse-smu');
  project=model.editTiming(project,{loadOhms:'1000000',start:'1',stop:'1',step:'0.1',
   smu:{...page().timing.smu,start:'0.1',stop:'0.3',step:'0.1',gateRole:'off'}});
  const explicit=page(),wireCount=routed.commands.length;
  const selection=rpmRuntime.pulseSweepPlan(explicit);
  assert.equal(selection.settings,explicit.timing);
  assert.equal(selection.settings.testMode,'smu-sweep');
  assert.equal(selection.resource,'SMU1');
  assert.equal(selection.switched,false);
  assert.deepEqual(Array.from(rpmRuntime.smuPulseRouting(explicit,{gate:false}).rpm),['D']);
  assert.match(rpmRuntime.prepare(explicit).reason,/不支持通过 RPM 输出/);
  assert.throws(()=>rpmRuntime.start(explicit,true),/不支持通过 RPM 输出/);
  assert.equal(routed.commands.length,wireCount,'Rejected T3 must not send any commands');
  // An inactive gate mapping does not change the mode or forbid direct execution.
  project=model.edit(project,'G',{resource:'None'});
  project=model.edit(project,'D',{resource:'SMU2'});
  project=model.edit(project,'G',{resource:'SMU1'});
  const direct=rpmRuntime.prepare(page());
  assert.equal(direct.canExecute,true,direct.reason);
  assert.equal(direct.compiled.commandMode,'KXCI-SMU-PULSE-KULT');
  assert.equal(direct.input.settings.stop,0.3);
  assert.equal(direct.input.drain,'SMU2');
  assert.equal(routed.commands.length,wireCount);
 }finally{await rpmRuntime.dispose();}
});

test('P5 configured PUND waveform compiles to exactly 0 / +0.5 / -0.5 V without using the inactive PMU sweep bank',async()=>{
 const {modules}=loadModules(),model=modules.get('model');
 let project=model.add(model.validate(model.initial()),'pund');
 const page=()=>project.pages.find(row=>row.id===project.activeId);
 const timing=model.pundTiming({...page().timing.pund,vp:'0.5'});
 project=model.editTiming(project,{...timing,loadOhms:'1000000',currentRangeA:'0.01',fixedV:'1'});
 const fixture=makeInstrumentContext(modules,{pmu:true,rpm:true});
 const runtime=modules.get('measurementRuntime').createRuntime(fixture.ctx,{wait:async()=>{}});
 try{
  await runtime.connectAndInspect({host:'169.254.111.118',expectedSerial:'1498377'});
  runtime.confirmWiring([{pmu:'PMU1-1',smu:'SMU1'}]);
  const wireCount=fixture.commands.length,plan=runtime.prepare(page());
  assert.equal(plan.canExecute,true,plan.reason);
  assert.equal(plan.input.resource,'PMU1-1');
  assert.equal(plan.compiled.commandMode,'KXCI-PMU-SARB');
  assert.equal(plan.compiled.totalPoints,18000);
  const {compiled:{pulse}}=plan;
  const expected=[0,0.5,0.5,0,0,0.5,0.5,0,0,-0.5,-0.5,0,0,-0.5,-0.5,0,0];
  assert.ok(pulse.setup.includes(':PMU:SARB:SEQ:STARTV 1,1,'+[0,...expected.slice(0,-1)].join(',')));
  assert.ok(pulse.setup.includes(':PMU:SARB:SEQ:STOPV 1,1,'+expected.join(',')));
  assert.ok(pulse.setup.includes(':PMU:SAMPLE:RATE 200000000'));
  assert.ok(pulse.setup.includes(':PMU:RPM:CONFIGURE PMU1-1,0'));
  assert.deepEqual(Array.from(model.pundWindows(timing.pund,pulse.segments),w=>[w.name,w.startUs,w.stopUs]),
   [['P',10,20],['U',30,40],['N',50,60],['D',70,80]]);
  assert.equal(fixture.commands.length,wireCount,'Dry compilation does not execute the generated commands');
 }finally{await runtime.dispose();}
});

test('Pulse I–V can accompany Xsweep with a constant gate bias and records only measured X data',async()=>{
 const {modules}=loadModules(),model=modules.get('model');
 let project=model.setIvType(model.initial(),'pulse');
 const initial=project.pages.find(page=>page.id===project.activeId).timing;
 const secondary={terminal:'G',role:'condition',conditionV:'1.2',channel:'2',rangeV:'10',loadOhms:'1000000',
  fixedV:'0.25',start:'0.1',stop:'0.3',step:'0.1',widthUs:initial.widthUs,riseUs:initial.riseUs,
  fallUs:initial.fallUs,delayUs:initial.delayUs,windowStartUs:initial.windowStartUs,
  windowTimeUs:initial.windowTimeUs,currentRangeA:''};
 project=model.editTiming(project,{secondary,start:'0.5',step:'0.5',loadOhms:'1000000',currentRangeA:'0.01'});
 const endpoint={host:'169.254.111.118',port:1225,expectedSerial:'1498377'};
 const fixture=makeInstrumentContext(modules,{pmu:true});
 const runtime=modules.get('measurementRuntime').createRuntime(fixture.ctx,{wait:async()=>{}});
 try{
  const currentPage=()=>project.pages.find(page=>page.id===project.activeId);
  assert.deepEqual(Array.from(runtime.pulseRouting(currentPage()).issues,item=>item.logical+' '+item.mapped),
   ['D SMU1','G SMU2']);
  await runtime.connectAndInspect(endpoint);
  const nativeSmU=runtime.prepare(currentPage());
  assert.equal(nativeSmU.canExecute,true,nativeSmU.reason);
  assert.equal(nativeSmU.input.executionMode,'smu-pulse');
  assert.equal(nativeSmU.input.settings.gateV,1.2);
  project=model.edit(project,'D',{resource:'PMU1-1'});
  assert.equal(model.timedSummary('pulse',currentPage().timing).totalSweepPoints,2);
  const unsupported=runtime.prepare(currentPage());
  assert.equal(unsupported.canExecute,false);
  assert.match(unsupported.reason,/G · SMU 2 为独立 SMU/);
  assert.throws(()=>runtime.start(currentPage(),true),/独立 SMU/);
  assert.ok(fixture.commands.every(row=>!row.command.startsWith(':PMU:')));
  project=model.edit(project,'G',{resource:'PMU2-1'});
  assert.throws(()=>runtime.start(currentPage(),true),/未检测到 PMU2-1/);
  assert.ok(fixture.commands.every(row=>!row.command.startsWith(':PMU:')));
  project=model.edit(project,'G',{resource:'PMU1-2'});
  const prepared=runtime.prepare(currentPage());
  assert.equal(prepared.canExecute,true,prepared.reason);
  assert.equal(prepared.pointCount,2);
  assert.equal(prepared.compiled.pulse.pairedMode,'fixed-bias');
  assert.ok(prepared.compiled.pulse.setup.includes(':PMU:PULSE:TRAIN 2,1.2,1.2'));
  assert.ok(prepared.compiled.pulse.setup.every(command=>!command.startsWith(':PMU:STEP:')));
  const overvoltage={...currentPage(),timing:{...currentPage().timing,secondary:{...secondary,rangeV:'40',conditionV:'22'}}};
  assert.match(runtime.prepare(overvoltage).reason,/高压互锁/);
  runtime.start(currentPage(),true);
  const result=await runtime.waitForCompletion();
  assert.equal(result.run.state,'completed',result.run.error);
  assert.equal(result.run.shutdown,'commands-sent');
  assert.equal(result.rows,2);
  assert.ok(result.run.rows.every(row=>row.pulseResource==='PMU1-1'&&row.gateVoltageV===undefined));
  const commands=fixture.commands.map(row=>row.command);
  assert.ok(commands.includes(':PMU:OUTPUT:STATE 2,0\0'));
  assert.ok(!commands.some(command=>/^:PMU:DATA:(?:COUNT\?|GET) 2/.test(command)));
  const restored=model.editTiming(project,{secondary:{...secondary,role:'psweep'}});
  assert.equal(model.timedSummary('pulse',restored.pages.find(page=>page.id===restored.activeId).timing).secondary.points,3);
 }finally{await runtime.dispose();}
});

test('PMU commissioning blocks unchecked hardware and peaks above 21 V',async()=>{
 const {modules}=loadModules(),model=modules.get('model');
 const runtimeModule=modules.get('measurementRuntime');
 let project=model.setIvType(model.initial(),'pulse');
 project=model.edit(project,'D',{resource:'PMU1-1'});
 project=model.editTiming(project,{rangeV:'40',start:'20',stop:'21',step:'1',loadOhms:'1000000',currentRangeA:'0.01'});
 const page=project.pages.find(row=>row.id===project.activeId);
 const overvoltage={...page,timing:{...page.timing,stop:'22'}};
 const segmentProject=model.editPage(project,{kind:'time'});
 const segment=segmentProject.pages.find(row=>row.id===segmentProject.activeId);
 const bias=model.defaultPmuTimeSettings();
 Object.assign(bias,{loadOhms:'1000000',currentRangeA:'0.01'});
 bias.biasSteps.segments[1].biasV='22';
 segment.timing={...segment.timing,mode:model.TIME_PMU_MODE,pmu:bias};
 const endpoint={host:'169.254.111.118',port:1225,expectedSerial:'1498377'};
 const verified=makeInstrumentContext(modules,{pmu:true});
 const runtime=runtimeModule.createRuntime(verified.ctx,{wait:async()=>{}});
 try{
  await runtime.connectAndInspect(endpoint);
  const control=runtime.prepare(page);
  assert.equal(control.canExecute,true,control.reason);
  assert.equal(control.compiled.pulse.peak,21);
  for(const candidate of [overvoltage,segment]){
   const prepared=runtime.prepare(candidate);
   assert.equal(prepared.ready,true,prepared.reason);
   assert.equal(prepared.canExecute,false);
   assert.match(prepared.reason,/高压互锁/);
   assert.throws(()=>runtime.start(candidate,true),/高压互锁/);
  }
  assert.ok(verified.commands.every(row=>!row.command.startsWith(':PMU:')));
 }finally{await runtime.dispose();}
 const unknown=makeInstrumentContext(modules,{pmu:true,pmuModel:'Unrecognized-PMU'});
 const unchecked=runtimeModule.createRuntime(unknown.ctx,{wait:async()=>{}});
 try{
  await unchecked.connectAndInspect(endpoint);
  assert.equal(unchecked.prepare(page).canExecute,false);
  assert.throws(()=>unchecked.start(page,true),/核验|额定值|模块/);
  assert.ok(unknown.commands.every(row=>!row.command.startsWith(':PMU:')));
 }finally{await unchecked.dispose();}
});

test('PMU reports verified output-off before draining and preserving stopped acquisition data',async()=>{
 const {modules}=loadModules(),model=modules.get('model');
 let project=model.setIvType(model.initial(),'pulse');
 project=model.edit(project,'D',{resource:'PMU1-1'});
 project=model.editTiming(project,{start:'0.5',step:'0.5',loadOhms:'1000000',currentRangeA:'0.01'});
 const changes=[];let count=0,runtime;
 const mock=makeInstrumentContext(modules,{pmu:true,immediatePmuData:true,onPmuCount(){
  if(++count===1)runtime.stop();
  else assert.equal(runtime.status().run.shutdown,'commands-sent');
 }});
 runtime=modules.get('measurementRuntime').createRuntime(mock.ctx,{onChange:update=>changes.push(update)});
 try{
  await runtime.connectAndInspect({host:'169.254.111.118',port:1225,expectedSerial:'1498377'});
  runtime.start(project.pages.find(page=>page.id===project.activeId),true);
  const finished=await runtime.waitForCompletion();
  assert.equal(finished.run.state,'stopped',finished.run.error);
  assert.equal(finished.rows,2);
  assert.equal(mock.published.length,1);
  const commands=mock.commands.map(row=>row.command);
  assert.ok(commands.indexOf(':PMU:OUTPUT:STATE 1,0\0')<commands.findIndex(cmd=>cmd.startsWith(':PMU:DATA:GET')));
  assert.ok(changes.some(e=>e.event==='measurement-saving'&&e.saving));
 }finally{await runtime.dispose();}
});

test('an unacknowledged PMU output-off blocks further runs',async()=>{
 const {modules}=loadModules(),model=modules.get('model');
 let project=model.setIvType(model.initial(),'pulse');
 project=model.edit(project,'D',{resource:'PMU1-1'});
 project=model.editTiming(project,{start:'0.5',step:'0.5',loadOhms:'1000000',currentRangeA:'0.01'});
 const page=project.pages.find(row=>row.id===project.activeId);
 const mock=makeInstrumentContext(modules,{pmu:true,failPmuOffAck:true});
 const runtime=modules.get('measurementRuntime').createRuntime(mock.ctx,{wait:async()=>{}});
 try{
  await runtime.connectAndInspect({host:'169.254.111.118',port:1225,expectedSerial:'1498377'});
  runtime.start(page,true);
  const result=await runtime.waitForCompletion();
  assert.equal(result.run.state,'failed');
  assert.equal(result.run.shutdown,'unconfirmed');
  assert.match(runtime.prepare(page).reason,/输出关闭未获确认/);
  assert.throws(()=>runtime.start(page,true),/输出关闭未获确认/);
  await assert.rejects(runtime.disconnect(),/仪器输出关闭未获确认/);
  assert.equal(mock.commands.filter(row=>row.command===':PMU:EXECUTE\0').length,1);
 }finally{await runtime.dispose();}
});

test('PMU amplitude segments use one run and stop when shutdown is uncertain',async()=>{
 const {modules}=loadModules(),model=modules.get('model');
 let project=model.setIvType(model.initial(),'pulse');
 project=model.edit(project,'D',{resource:'PMU1-1'});
 project=model.editTiming(project,{loadOhms:'1000000',start:'0.5',stop:'1',step:'0.5',
  xSegments:[{start:'0.3',stop:'0.5',step:'0.2',fixedV:'0.05',basePeakV:''}]});
 const page=project.pages.find(row=>row.id===project.activeId),endpoint={host:'169.254.111.118',expectedSerial:'1498377'};
 const secondary={...model.pulseCompanion(page.timing,'G','psweep'),loadOhms:'1000000'};
 assert.throws(()=>model.timedSummary('pulse',{...page.timing,secondary,mode:'waveform'}),/requires Spot Mean/);
 for(const fail of [false,true]){
  const fixture=makeInstrumentContext(modules,{pmu:true,failPmuOffAck:fail});
  const runtime=modules.get('measurementRuntime').createRuntime(fixture.ctx,{wait:async()=>{}});
  try{
   await runtime.connectAndInspect(endpoint);
   const prepared=runtime.prepare(page);
   assert.equal(prepared.canExecute,true,prepared.reason);
   assert.equal(prepared.pointCount,4);
   assert.equal(prepared.compiled.pulse.programs.length,2);
   runtime.start(page,true);
   const result=await runtime.waitForCompletion();
   const commands=fixture.commands.map(row=>row.command);
   assert.equal(commands.filter(cmd=>cmd===':PMU:EXECUTE\0').length,fail?1:2);
   assert.equal(result.run.shutdown,fail?'unconfirmed':'commands-sent');
   if(fail){
    assert.equal(result.run.state,'failed');
    assert.equal(runtime.prepare(page).canExecute,false);
   }else{
    const firstOff=commands.indexOf(':PMU:OUTPUT:STATE 1,0\0');
    assert.ok(firstOff>commands.indexOf(':PMU:SWEEP:PULSE:AMPLITUDE 1,0.5,1,0.5,0,0\0'));
    assert.ok(commands.indexOf(':PMU:SWEEP:PULSE:AMPLITUDE 1,0.35,0.55,0.2,0.05,0\0')>firstOff);
    assert.equal(result.run.state,'completed',result.run.error);
    assert.deepEqual(Array.from(result.run.rows,row=>row.xSegment),[1,1,2,2]);
    assert.deepEqual(Array.from(result.run.rows,row=>row.pulseChannelSequence),[1,2,3,4]);
    assert.equal(fixture.published[0].metadata.timeOrigin,'instrument-per-segment');
   }
  }finally{await runtime.dispose();}
 }
});

test('segmented PMU scans finish all X segments before advancing Psweep and publish raw records by channel',async()=>{
 const {modules}=loadModules(),model=modules.get('model');
 let project=model.setIvType(model.initial(),'pulse');
 project=model.edit(project,'D',{resource:'PMU1-1'});
 project=model.edit(project,'G',{resource:'PMU1-2'});
 const state=()=>project.pages.find(page=>page.id===project.activeId);
 const secondary={...model.pulseCompanion(state().timing,'G','psweep'),loadOhms:'1000000',
  sweep:'base',start:'0',stop:'0.2',step:'0.2',basePeakV:'0.8',
  segments:[{start:'-0.1',stop:'-0.1',step:'0',fixedV:'0',basePeakV:'1.2'}]};
 project=model.editTiming(project,{loadOhms:'1000000',start:'0.5',stop:'1',step:'0.5',secondary,
  xSegments:[{start:'0.3',stop:'0.5',step:'0.2',fixedV:'0.05',basePeakV:''}]});
 const page=model.validate(JSON.parse(JSON.stringify(project))).pages.find(item=>item.id===project.activeId);
 const endpoint={host:'169.254.111.118',expectedSerial:'1498377'};
 for(const fail of [false,true]){
  const fixture=makeInstrumentContext(modules,{pmu:true,pmuPair:true,failPmuSecondOffAck:fail});
  const runtime=modules.get('measurementRuntime').createRuntime(fixture.ctx,{wait:async()=>{}});
  try{
   await runtime.connectAndInspect(endpoint);
   const prepared=runtime.prepare(page);
   assert.equal(prepared.canExecute,true,prepared.reason);
   assert.equal(prepared.pointCount,24);
   const programs=prepared.compiled.pulse.programs;
   assert.deepEqual(Array.from(programs,run=>[run.segment.pSegment,run.segment.pPoint,run.segment.xSegment]),
    [[1,1,1],[1,1,2],[1,2,1],[1,2,2],[2,3,1],[2,3,2]]);
   assert.deepEqual(Array.from(programs,run=>run.setup.find(cmd=>cmd.startsWith(':PMU:PULSE:TRAIN 2,'))),
    [':PMU:PULSE:TRAIN 2,0,0.8',':PMU:PULSE:TRAIN 2,0,0.8',':PMU:PULSE:TRAIN 2,0.2,0.8',
     ':PMU:PULSE:TRAIN 2,0.2,0.8',':PMU:PULSE:TRAIN 2,-0.1,1.2',':PMU:PULSE:TRAIN 2,-0.1,1.2']);
   const onlyP=runtime.prepare({...page,timing:{...page.timing,xSegments:[]}});
   assert.ok(onlyP.canExecute,onlyP.reason);
   assert.equal(onlyP.compiled.pulse.programs.length,3);
   const native=runtime.prepare({...page,timing:{...page.timing,xSegments:[],secondary:{...secondary,segments:[]}}});
   assert.ok(native.canExecute,native.reason);
   assert.ok(native.compiled.pulse.setup.includes(':PMU:STEP:PULSE:BASE 2,0,0.2,0.2,0.8'));
   runtime.start(page,true);
   const result=await runtime.waitForCompletion();
   const commands=fixture.commands.map(row=>row.command);
   const starts=commands.flatMap((cmd,i)=>cmd===':PMU:EXECUTE\0'?[i]:[]);
   assert.equal(starts.length,fail?1:6);
   assert.equal(result.run.shutdown,fail?'unconfirmed':'commands-sent');
   if(fail){
    assert.equal(result.run.state,'failed');
    assert.equal(runtime.prepare(page).canExecute,false);
   }else{
    assert.equal(result.run.state,'completed',result.run.error);
    for(let i=1;i<starts.length;i++)assert.ok(commands.slice(starts[i-1],starts[i]).includes(':PMU:OUTPUT:STATE 2,0\0'));
    assert.equal(fixture.published.length,2);
    for(const table of fixture.published){
     const column=name=>Array.from(table.columns.find(col=>col.key===name).values);
     assert.deepEqual(column('xSegment'),[1,1,2,2,1,1,2,2,1,1,2,2]);
     assert.deepEqual(column('pPoint'),[1,1,1,1,2,2,2,2,3,3,3,3]);
     assert.deepEqual(column('plannedPBaseV'),[0,0,0,0,0.2,0.2,0.2,0.2,-0.1,-0.1,-0.1,-0.1]);
     // R-20261209-014: spot sample times are not an Output, so they are not saved.
     assert.ok(!table.columns.some(col=>col.key==='timeS'));
     assert.ok(table.columns.some(col=>col.key==='pulseCurrentA')&&table.columns.some(col=>col.key==='pulseVoltageV'));
    }
   }
  }finally{await runtime.dispose();}
 }
});

test('segmented SMU scans pass one KULT voltage list and preserve point order, real timestamps and old ABI checks',async()=>{
 const {modules}=loadModules(),model=modules.get('model');
 let project=model.setIvType(model.initial(),'pulse-smu');
 const draft=project.pages.find(page=>page.id===project.activeId);
 const smu={...draft.timing.smu,start:'0.1',stop:'0.2',step:'0.1',gateRole:'condition',gateV:'1.2',
  segments:[{start:'0.3',stop:'-0.1',step:'-0.2'},{start:'0.25',stop:'0.25',step:'0'}]};
 project=model.editTiming(project,{smu});
 const page=model.validate(JSON.parse(JSON.stringify(project))).pages.find(item=>item.id===project.activeId);
 assert.throws(()=>model.smuPulseSummary({...smu,segments:[{start:'0',stop:'22',step:'22'}]}),error=>error.field==='smu.segments.0.stop');
 assert.throws(()=>model.smuPulseSummary({...smu,segments:[{start:'0',stop:'2',step:'0.005'}]}),/256 points/);
 const compatible=model.pulseSweepSettings({...page.timing,fixedV:'0'},'sweep');
 assert.equal(model.pmuSweepRequirement(compatible),'');
 assert.equal(model.pulseSweepSettings(compatible,'smu-sweep').smu.segments.length,2);
 for(const hasModule of [false,true]){
  const fixture=makeInstrumentContext(modules,{smuPulse:true,kultList:hasModule});
  const runtime=modules.get('measurementRuntime').createRuntime(fixture.ctx,{wait:async()=>{}});
  try{
   await runtime.connectAndInspect({host:'169.254.111.118',expectedSerial:'1498377'});
   const prepared=runtime.prepare(page);
   assert.equal(prepared.canExecute,true,prepared.reason);
   assert.equal(prepared.pointCount,6);
   const args=/Smupulselist\(1,2,([^,]+),6,5,20,1.2,/.exec(prepared.compiled.smuPulse.moduleExecute);
   assert.ok(args,prepared.compiled.smuPulse.moduleExecute);
   assert.deepEqual(args[1].split(';').map(Number),[0.1,0.2,0.3,0.1,-0.1,0.25]);
   // R-20261210-014: one module call; progress comes from the plan, 25 ms a point, segments end at 2, 5, 6.
   assert.deepEqual(JSON.parse(JSON.stringify(prepared.compiled.smuPulse.progressPlan)),{pointMs:25,segmentEnds:[2,5,6],points:6});
   const timer={...prepared.compiled.smuPulse.progressPlan,startedAt:1000},plain=value=>JSON.parse(JSON.stringify(value));
   assert.deepEqual(plain(model.smuPulseProgress(timer,1000)),{segment:1,segments:3,leftS:1,reading:false});
   assert.deepEqual(plain(model.smuPulseProgress(timer,1060)),{segment:2,segments:3,leftS:1,reading:false});
   assert.deepEqual(plain(model.smuPulseProgress(timer,1130)),{segment:3,segments:3,leftS:1,reading:false});
   assert.equal(model.smuPulseProgress(timer,1200).reading,true);
   runtime.start(page,true);
   const result=await runtime.waitForCompletion();
   const commands=fixture.commands.map(row=>row.command);
   assert.equal(commands.filter(cmd=>cmd.startsWith('EX DKTSsmu')).length,hasModule?1:0);
   if(!hasModule){
    assert.equal(result.run.state,'failed');
    assert.match(result.run.error,/接口不匹配.*GD DKTSsmu Smupulselist.*插件管理器 → Keithley 4200A/);
    assert.equal(result.run.shutdown,'not-started');
   }else{
    assert.equal(result.run.state,'completed',result.run.error);
    assert.equal(result.published.canonical,true);
    assert.deepEqual(Array.from(result.run.rows,row=>[row.xSegment,row.point,row.plannedDrainVoltageV,row.timeS]),
     [[1,1,0.1,0.025],[1,2,0.2,0.05],[2,1,0.3,0.075],[2,2,0.1,0.1],[2,3,-0.1,0.125],[3,1,0.25,0.15]]);
    assert.equal(result.run.rows[3].rawKxciResponse,'0.101;4E-6;0.100');
    assert.ok(result.run.rows.every(row=>row.plannedGateVoltageV===1.2&&row.gateVoltageV===undefined));
   }
  }finally{await runtime.dispose();}
 }
});

test('PMU time keeps legacy profiles and selects auto edges for the installed hardware and voltages',()=>{
 const {modules}=loadModules(),model=modules.get('model'),capabilities=modules.get('dkts-capabilities');
 const seed=model.validate(model.initial()),legacy=seed.pages.find(page=>page.kind==='time');
 const pmu=model.defaultPmuTimeSettings();
 Object.assign(legacy,{kind:'pulse',testType:'Pulse',name:'用户命名',timing:{...pmu,biasSteps:{
  segments:pmu.biasSteps.segments,loops:'1',edgeUs:'1'
 }}});
 const migrated=model.validate(seed).pages.find(page=>page.id===legacy.id);
 assert.equal(migrated.kind,'time');
 assert.equal(migrated.name,'用户命名');
 assert.equal(migrated.timing.pmu.biasSteps.edgeUs,'1');
 assert.equal(capabilities.segmentArbPreview(migrated.timing.pmu).durationTicks,3200);
 const t=options=>capabilities.normalizeSegmentArb({...pmu,...options});
 assert.deepEqual(Array.from(t({}).transitionUs),[0.02]);
 assert.deepEqual(Array.from(t({rangeV:'40',currentRangeA:'0.01'}).transitionUs),[0.1]);
 const rpmSettings={...pmu,loadOhms:'1000000',currentRangeA:'0.0000001'};
 const rpmPreview=capabilities.segmentArbPreview(rpmSettings,0,{withRpm:true});
 const inventory={physicalModelsVerified:true,hardwareLimitsVerified:true,slots:[
  {family:'PMU',channel:1,type:'PMURPM',rpmCount:2,rpmChannels:[1,2],physicalIdentityVerified:true,ratingsVerified:true}
 ]};
 const rpmProgram=modules.get('dkts-kxci-measurement').compileSweep(
  {executionMode:'pulse',settings:rpmSettings,resource:'PMU1-1',wiringConfirmed:true},{capabilities,inventory}
 ).pulse;
 assert.equal(rpmProgram.durationTicksExact,String(rpmPreview.durationTicks));
 assert.ok(rpmProgram.setup.includes(':PMU:SARB:SEQ:TIME 1,1,0.00001,0.000001,0.000008,0.000001,0.00001'));
 assert.ok(rpmProgram.setup.includes(':PMU:RPM:CONFIGURE PMU1-1,0'));
 const levels=pmu.biasSteps.segments.map((segment,i)=>({...segment,biasV:['0','1','12'][i],measure:false}));
 assert.deepEqual(Array.from(t({rangeV:'40',biasSteps:{...pmu.biasSteps,segments:levels}}).transitionUs),[0.1]);
 assert.equal(t({sampleStepUs:'2.5'}).rateHz,400000);
 const highBias={...pmu.biasSteps,segments:pmu.biasSteps.segments.map((row,i)=>i===1?{...row,biasV:'8'}:row)};
 assert.equal(t({biasSteps:highBias}).rangeV,10);
 const loaded={...pmu,biasSteps:highBias,loadOhms:'100',currentRangeA:'0.01'};
 assert.equal(t(loaded).rangeV,40);
 const compiled=modules.get('dkts-kxci-measurement').compileSweep(
  {executionMode:'pulse',settings:loaded,resource:'PMU1-1',wiringConfirmed:true},{capabilities,inventory}
 ).pulse;
 assert.ok(compiled.setup.includes(':PMU:SOURCE:RANGE 1,40'));
 assert.equal(compiled.durationTicksExact,String(capabilities.segmentArbPreview(loaded,0,{withRpm:true}).durationTicks));
 assert.throws(()=>t({...loaded,loadOhms:'1'}),/输出能力/);
 assert.throws(()=>t({sampleStepUs:'0.001'}),/采样间隔/);
});

test('R-20261207-009: SMU time bias plans readings inside each segment and keeps the set pulse width',()=>{
 const {modules}=loadModules(),model=modules.get('model');
 const base=model.validate(model.initial()).pages.find(page=>page.kind==='time').timing;
 assert.equal(base.mode,model.SMU_TIMED_MODE);
 const segment=(durationS,D)=>({...base.segments[0],durationS,bias:{...base.segments[0].bias,D}});
 const timing={...base,sampleStepS:'0.01',cycles:'2',events:[{...base.events[0],terminal:'D',quantity:'Current'}],
  segments:[segment('0.02','0'),segment('0.03','0.5'),segment('0.02','0')]};
 const plan=model.smuTimedPlan(timing,{terminals:['D']});
 assert.equal(plan.plc,0.01);
 assert.equal(plan.readMs,11);
 assert.equal(plan.stepMs,11,'an interval shorter than one reading runs as fast as possible');
 assert.deepEqual([...plan.segments.map(row=>[...[row.startMs,row.durationMs,row.firstReadMs,row.readings]])],[[0,20,7,1],[20,30,6,2],[50,20,7,1]]);
 assert.equal(model.timedSummary('time',timing,{terminals:['D']}).points,8);
 // A constant gate output is set once by the first edge and then left alone.
 const gated=model.smuTimedPlan({...timing,segments:[segment('0.03','0'),...timing.segments.slice(1)]},{terminals:['D','G']});
 assert.deepEqual([...gated.segments.map(row=>row.edgeMs)],[6,3,3]);
 assert.throws(()=>model.smuTimedPlan({...timing,segments:[segment('0.012','0')]},{terminals:['D','G']}),
  error=>error.field==='segments.0.durationS'&&/at least 15 ms/.test(error.message));
 // Only a segment too short for normal settling uses the short settling delay.
 assert.equal(plan.delayFactor,1);
 const quick=model.smuTimedPlan({...timing,segments:[segment('0.015','0'),segment('0.015','0.5')]},{terminals:['D']});
 assert.deepEqual([quick.plc,quick.delayFactor,quick.readMs],[0.01,0.1,7]);
 // Low fixed current ranges read slower (measured 2026-12-08): the plan uses the SMU's own range.
 const nA=range=>({D:model.smuTimedRange(1e-9,range)});
 const lowPlan=model.smuTimedPlan({...timing,segments:[segment('0.3','0'),segment('0.3','0.5')]},{terminals:['D'],ranges:nA(true)});
 assert.deepEqual([lowPlan.plc,lowPlan.readMs,lowPlan.ranges.D.rangeA],[0.01,91,1e-9]);
 assert.throws(()=>model.smuTimedPlan({...timing,segments:[segment('0.05','0')]},{terminals:['D'],ranges:{D:model.smuTimedRange(1e-10,true)}}),/at least 58 ms/);
 assert.deepEqual({...model.smuTimedRange(2e-7,false)},{rangeA:1e-6,preamp:false});
 assert.deepEqual(model.smuTimedRange(1e-9,false).rangeA,1e-7);
 // 100 nA: +15 ms without preamplifier, nothing with; unknown takes the slower one.
 const at100n=preamp=>{const p=model.smuTimedPlan({...timing,sampleStepS:'0.012',segments:[segment('0.3','0'),segment('0.3','0.5')]},{terminals:['D'],ranges:{D:model.smuTimedRange(1e-7,preamp)}});return [p.plc,p.readMs];};
 assert.deepEqual([at100n(true),at100n(false),at100n(null)].map(x=>[...x]),[[0.01,11],[0.01,29],[0.01,29]]);
 // The page context takes the compliance of each SMU (or the largest current bias).
 const page=model.validate(model.initial()).pages.find(row=>row.kind==='time');
 {
  const ctx=model.smuTimedContext({...page,timing,terminals:page.terminals.map(t=>t.logical==='D'?{...t,resource:'SMU1',compliance:'1e-9'}:t)},()=>true);
  assert.deepEqual({...ctx.ranges.D},{rangeA:1e-9,preamp:true});
 }
 assert.throws(()=>model.smuTimedPlan({...timing,segments:[segment('0.011','0')]},{terminals:['D']}),/at least 12 ms/);
 assert.throws(()=>model.smuTimedPlan({...timing,segments:[segment('0.0175','0')]},{terminals:['D']}),/whole milliseconds/);
 // Longer segments get a longer integration automatically.
 const slow=model.smuTimedPlan({...timing,sampleStepS:'0.2',segments:[segment('1','0'),segment('1','1')]},{terminals:['D']});
 assert.equal(slow.plc,1);
 assert.deepEqual([...slow.segments.map(row=>row.readings)],[5,5]);
 assert.throws(()=>model.timedSummary('time',{...timing,cycles:'2000'},{terminals:['D']}),/4096 readings/);
 const preview=model.timePreviewGrid(timing);
 assert.equal(preview.pointsAxis,false);
 assert.deepEqual([...preview.readings.slice(0,4).map(row=>[...[Number(row.at.toFixed(4)),row.segment]])],[[0.007,0],[0.026,1],[0.037,1],[0.057,2]]);
});

test('R-20261216-008: saved native time plans stay native; conversion is not a side-effect of validation',()=>{
 const {modules}=loadModules(),model=modules.get('model');
 const project=model.validate(model.initial());
 const page=project.pages.find(row=>row.kind==='time');
 page.timing={...page.timing,mode:'native-list',listDelayS:'0.05',segments:[
  {...page.timing.segments[0],listPoints:'4'},{...page.timing.segments[0],listPoints:'2'}]};
 const list=model.validate(project).pages.find(row=>row.id===page.id).timing;
 assert.equal(list.mode,'native-list');
 const listPlan=model.legacyTimePlan(list);
 assert.equal(listPlan.settlingDelayS,0.05);
 assert.deepEqual([...listPlan.groups],[4,2]);
 assert.deepEqual(JSON.parse(JSON.stringify(list)),JSON.parse(JSON.stringify(page.timing)));
 page.timing={...page.timing,mode:'native-fixed',segments:[page.timing.segments[0]],
  events:[{...page.timing.events[0],startS:'0.5',intervalS:'0.25',points:'4'}]};
 const fixed=model.validate(project).pages.find(row=>row.id===page.id).timing;
 assert.equal(fixed.mode,'native-fixed');
 const fixedPlan=model.legacyTimePlan(fixed);
 assert.equal(fixedPlan.startS,0.5);
 assert.equal(fixedPlan.intervalS,0.25);
 assert.equal(fixedPlan.pointsPerCycle,4);
 assert.deepEqual(JSON.parse(JSON.stringify(fixed)),JSON.parse(JSON.stringify(page.timing)));
});

test('R-20261207-009: SMU time bias runs on Smutimed and publishes only returned readings',async()=>{
 const {modules}=loadModules(),model=modules.get('model');
 let project=model.validate(model.initial());
 project=model.select(project,project.pages.find(row=>row.kind==='time').id);
 project=model.edit(project,'G',{resource:'None'});
 const base=project.pages.find(row=>row.id===project.activeId).timing;
 const segment=(durationS,D)=>({...base.segments[0],durationS,bias:{...base.segments[0].bias,D,G:'0'}});
 project=model.editTiming(project,{sampleStepS:'0.01',cycles:'2',events:[{...base.events[0],terminal:'D',quantity:'Current'}],
  segments:[segment('0.02','0'),segment('0.03','0.5'),segment('0.02','0')]});
 const page=project.pages.find(row=>row.id===project.activeId);
 const endpoint={host:'169.254.111.118',expectedSerial:'1498377'};
 const fixture=makeInstrumentContext(modules,{smuPulse:true,smuTimed:true,smuTimedSkip:3});
 const runtime=modules.get('measurementRuntime').createRuntime(fixture.ctx,{wait:async()=>{}});
 try{
  await runtime.connectAndInspect(endpoint);
  const prepared=runtime.prepare(page);
  assert.equal(prepared.canExecute,true,prepared.reason);
  assert.equal(prepared.compiled.commandMode,'KXCI-SMU-TIMED-KULT');
  assert.match(prepared.compiled.smuPulse.moduleExecute,
   /^EX DKTSsmu Smutimed\(1;0;0;0\.01;\d+;0\.01,6,20;7;1;0;30;6;2;0\.5;20;7;1;0,12,0,1,1;2;0\.01;1;11;11,6,\d+,,8,,8,,8,,7,,7,,\)$/);
  runtime.start(page,true);
  const result=await runtime.waitForCompletion();
  assert.equal(result.run.state,'completed',result.run.error);
  assert.equal(result.run.shutdown,'commands-sent');
  assert.equal(result.rows,8);
  assert.equal(result.published?.canonical,true,result.publishError);
  const rows=result.run.rows;
  assert.deepEqual([...rows.map(row=>row.timeSegment)],[1,2,2,3,1,2,2,3]);
  assert.equal(rows[0].timeS,0.007+0.000003);
  assert.equal(rows[0].drainCurrentA,1e-12);
  assert.equal(rows[0].segmentWidthS,0.02);
  assert.equal(rows[1].plannedDrainVoltageV,0.5);
  assert.equal(rows[3].drainCurrentA,null,'a reading that would delay the next edge stays empty');
  assert.equal(rows[3].measurementCompleteness,'partial');
  assert.equal(rows[3].readDurationS,null);
  assert.equal(rows.at(-1).cycle,2);
  const commands=fixture.commands.map(row=>row.command);
  assert.ok(commands.indexOf('GD DKTSsmu Smutimed\0')<commands.findIndex(command=>command.startsWith('EX DKTSsmu')));
  assert.ok(commands.includes('GN skipped\0'));
  assert.ok(commands.includes('ZE\0'));
 }finally{await runtime.dispose();}
 const missing=makeInstrumentContext(modules,{smuPulse:true});
 const api=modules.get('measurementRuntime').createRuntime(missing.ctx,{wait:async()=>{}});
 try{
  await api.connectAndInspect(endpoint);
  api.start(page,true);
  const result=await api.waitForCompletion();
  assert.equal(result.run.state,'failed');
  assert.match(result.run.error,/GD DKTSsmu Smutimed.*插件管理器 → Keithley 4200A/);
  assert.equal(missing.commands.some(row=>row.command.startsWith('EX DKTSsmu')),false);
 }finally{await api.dispose();}
 // A module failure names its return code and the LPT status instead of a bare missing receipt.
 const failing=makeInstrumentContext(modules,{smuPulse:true,smuTimed:true,smuTimedFail:{code:'-3',lpt:'-122'}});
 const failed=modules.get('measurementRuntime').createRuntime(failing.ctx,{wait:async()=>{}});
 try{
  await failed.connectAndInspect(endpoint);
  failed.start(page,true);
  const result=await failed.waitForCompletion();
  assert.equal(result.run.state,'failed');
  assert.match(result.run.error,/设置量程、限流或 RPM 失败（返回 -3，LPT 状态 -122）/);
  assert.equal(result.rows,0);
  assert.ok(failing.commands.some(row=>row.command==='ZE\0'));
 }finally{await failed.dispose();}
 const unwired=makeInstrumentContext(modules,{smuPulse:true,smuTimed:true,smuTimedFail:{code:'-6',lpt:'-233'}});
 const notConnected=modules.get('measurementRuntime').createRuntime(unwired.ctx,{wait:async()=>{}});
 try{
  await notConnected.connectAndInspect(endpoint);
  notConnected.start(page,true);
  const result=await notConnected.waitForCompletion();
  assert.match(result.run.error,/输出失败（返回 -6，LPT 状态 -233）。SMU 没有接通：.*端口 界面.*RPM/);
 }finally{await notConnected.dispose();}
 // Stop never aborts Smutimed (AB left KXCI busy on the 4200A): it waits for the planned end and keeps the data.
 const stopping=makeInstrumentContext(modules,{smuPulse:true,smuTimed:true});
 let halt;
 const halted=modules.get('measurementRuntime').createRuntime(stopping.ctx,{wait:async()=>{halt();}});
 try{
  halt=()=>halted.stop();
  await halted.connectAndInspect(endpoint);
  halted.start(page,true);
  const result=await halted.waitForCompletion();
  assert.equal(result.run.state,'stopped',result.run.error);
  assert.equal(result.run.shutdown,'commands-sent');
  assert.equal(result.rows,8);
  assert.equal(stopping.commands.some(row=>row.command==='AB\0'),false);
 }finally{await halted.dispose();}
});

test('test and routine duplication preserve settings and order with fresh project identities',()=>{
 const {modules}=loadModules(),model=modules.get('model');
 const base=model.validate(model.initial());
 const copied=model.duplicateSetup(base,'test','page-1','2');
 assert.deepEqual(Array.from(copied.pages,row=>row.id),['page-1','page-3','page-4','page-2']);
 assert.deepEqual(copied.pages[1].dc,copied.pages[0].dc);
 assert.equal(copied.pages[1].routineId,'routine-1');
 assert.equal(base.pages.length,2);
 const cloned=model.duplicateSetup(copied,'routine','routine-1','2');
 assert.equal(cloned.routines.length,3);
 assert.deepEqual(Array.from(cloned.pages.filter(row=>row.routineId==='routine-2'),row=>row.kind),['dc','dc','dc','time']);
 assert.equal(new Set(cloned.pages.map(row=>row.id)).size,cloned.pages.length);
 const order=['page-2','page-1','page-3','page-4'];
 assert.deepEqual(Array.from(model.reorderTests(cloned,'routine-1',order).pages.slice(0,4),row=>row.id),order);
 assert.throws(()=>model.reorderTests(cloned,'routine-1',order.slice(1)),/已变化/);
 assert.throws(()=>model.duplicateSetup(base,'test','page-1','128'),/工程容量/);
 const template=model.templateSnapshot(copied,'routine','routine-1');
 assert.equal(template.pages[0].id,undefined);
 assert.equal(template.pages[0].routineId,undefined);
 const restored=model.insertSetup(base,{...template,name:'工作模板'});
 assert.equal(restored.routines.at(-1).name,'工作模板');
 assert.deepEqual(Array.from(restored.pages.slice(2),row=>row.kind),['dc','dc','dc','time']);
});


test('AI runs an authorized measured plan, archives trace and analysis, and derives the next authorized plan',async()=>{
 const {modules}=loadModules(),model=modules.get('model'),mock=makeInstrumentContext(modules);
 const pageState=model.add(model.validate(model.initial()),'retention');
 const page=pageState.pages.at(-1);
 Object.assign(page.timing,{readType:'legacy',firstS:'0',lastS:'0.002',points:'2',spacing:'linear'});
 const commands=new Map(),caps=new Map();
 let project={id:'a',title:'设备 A'},journalState;
 mock.ctx.project.current=()=>project;
 mock.ctx.project.capture=()=>{project.pluginState={'com.dkts.keithley-4200':{'ai-workflow':JSON.parse(JSON.stringify(journalState))}};};
 mock.ctx.state={create(value){journalState=value;return {get:()=>journalState,patch:patch=>Object.assign(journalState,patch)};}};
 mock.ctx.commands={register:(id,handler)=>commands.set(id,handler)};
 mock.ctx.capabilities.register=(id,spec)=>caps.set(id,spec.methods);
 mock.ctx.data.model.createAnalysisResult=spec=>({...spec,kind:'result.analysis'});
 const stored=id=>mock.published.find(row=>row.id===id);
 const artifacts=mock.ctx.data.artifacts;
 artifacts.artifactRevision=()=>314;
 artifacts.listMetadata=({id})=>mock.published.filter(row=>!id||id===row.id);
 artifacts.columnMetadata=id=>stored(id).columns.map(col=>({...col,id:col.key}));
 artifacts.readColumnRange=(id,key,{start,limit})=>({values:stored(id).columns.find(col=>col.key===key).values.slice(start,start+limit)});
 let workflow;
 const runtime=modules.get('measurementRuntime').createRuntime(mock.ctx,{onChange:update=>{
  if(update.event==='measurement-finished')workflow.recordFinish(update);
 }});
 workflow=modules.get('aiWorkflow').create(mock.ctx,{model,runtime,state:()=>pageState});
 const call=(id,args={},source='studio-mcp')=>commands.get('dkts.'+id)(args,{source});
 try{
  await runtime.connectAndInspect({host:'169.254.111.118',port:1225,expectedSerial:'1498377'});
  const first=call('plan',{pageId:page.id,reason:'建立阻态读出基准'});
  assert.throws(()=>call('start',{planId:first.id}),/开启该工程/);
  workflow.authorize(2,1);
  assert.throws(()=>call('start',{planId:first.id},'mcp'),/测量隔离/);
  const started=call('start',{planId:first.id,requestId:'one'});
  const replay=call('start',{planId:first.id,requestId:'one'});
  assert.equal(replay.runId,started.runId);assert.equal(replay.started,false);
  assert.throws(()=>call('start',{pageId:page.id,requestId:'one'}),err=>err.code==='REQUEST_CONFLICT');
  assert.equal(call('status').run.id,started.runId);
  const done=await call('wait',{runId:started.runId});
  assert.equal(done.finished,true);
  assert.equal(done.run.shutdown,'commands-sent');
  assert.equal(done.run.shutdownEvidence,'unknown');assert.equal(done.authorization.active,true);assert.equal(done.authorization.remaining,1);
  assert.equal(call('start',{planId:first.id,requestId:'one'}).runId,started.runId);
  const frames=call('trace',{runId:started.runId,after:0,limit:6});
  assert.ok(frames.nextCursor>0&&frames.entries.some(row=>typeof row.response==='string'));
  const nextFrames=call('trace',{runId:started.runId,after:frames.nextCursor,limit:6});
  assert.ok(nextFrames.entries.every(row=>row.sequence>frames.nextCursor));
  const firstId=done.artifactIds[0];
  const request={runId:started.runId,artifactId:firstId,limit:1,includeSettings:true};
  const chunk=call('run_data',request);
  assert.equal(chunk.revision,314);assert.equal(chunk.nextOffset,1);assert.equal(chunk.settings.id,page.id);
  assert.equal(chunk.rawResponseIncluded,true);assert.ok(chunk.columns.every(c=>c.values.length===1));
  assert.equal(chunk.quality.received,2);assert.equal(chunk.run.runState,'completed');
  assert.equal(call('run_data',{...request,offset:1,revision:chunk.revision}).nextOffset,null);
  for(const patch of [{offset:1},{offset:1,revision:42},{runId:'foreign'},{artifactId:'other'},{limit:129}])
   assert.throws(()=>call('run_data',{...request,...patch}),err=>!!err.path&&err.canExecute===false);
  const analysis=call('analyze',{artifactId:firstId,columns:['retentionResistanceOhm']});
  assert.equal(Math.round(analysis.stats[0].mean),100000000);
  assert.equal(stored(analysis.resultArtifactId).lineage.parents[0],firstId);
  const next=call('plan',{pageId:page.id,evidence:[firstId],reason:'保留一个确认点',
   adjustments:{firstS:0,lastS:0,points:1,spacing:'linear'}});
  const owner=project;
  project={id:'b',title:'设备 B'};
  assert.throws(()=>call('start',{planId:next.id}),/开启该工程/);
  assert.throws(()=>call('trace',{runId:started.runId}),/没有该测试/);
  project=owner;
  workflow.authorize(1,1);
  const second=call('start',{planId:next.id});
  assert.equal(second.remaining,0);
  assert.equal((await call('wait',{runId:second.runId})).run.rows,1);
  assert.equal(call('run_record',{runId:second.runId}).planId,next.id);
  call('checkpoint',{summary:'原始表确认 100 MΩ，下一轮检查时间漂移。'});
  const projectContext=caps.get('studio.workflow').conversation();
  assert.equal(projectContext.context.runs.length,2);
  assert.ok(projectContext.context.checkpoint.includes('100 MΩ'));
  assert.equal(caps.get('studio.workflow').appendTurn({token:projectContext.token,row:{role:'assistant',content:'已生成结果'}}),true);
  for(let i=0;i<25;i++)caps.get('studio.workflow').appendTurn({token:projectContext.token,row:{role:'user',content:'记录 '+i}});
  assert.equal(caps.get('studio.workflow').history().length,26);
  const compacted=call('context');
  assert.equal(compacted.recent.length,10);
  assert.equal(compacted.earlier.length,16);
  call('inherit',{summary:'来自上批实验的条件',source:'上批'});
  assert.equal(call('context').inherited[0].source,'上批');
  const proposal=call('propose_patch',{title:'测量界面修正',baseCommit:'a'.repeat(40),patch:'diff --git a/README.md b/README.md'});
  assert.equal(workflow.lastPatch().id,proposal.id);
  assert.throws(()=>call('start',{planId:first.id}),/开启该工程/);
  workflow.authorize(2,1);
  const stopped=call('start',{planId:first.id});
  runtime.stop();
  assert.equal((await call('wait',{runId:stopped.runId})).run.state,'stopped');
  // §11.4 supersedes automatic follow-ons: a command ACK is not physical verification.
  assert.equal(call('status').authorization.active,false);
  assert.throws(()=>call('start',{pageId:page.id}),/开启该工程/);
  workflow.authorize(1,1);
  const direct=call('start',{pageId:page.id});
  await call('wait',{runId:direct.runId});
  assert.equal(call('status').authorization.active,false,'the single-run budget remains exhausted');
  const manual=runtime.start(page,true);
  await runtime.waitForCompletion();
  const record=call('run_record',{runId:manual.runId});
  assert.equal(record.source,'manual','U5: manual runs are in the AI run record');
  assert.equal(record.pageId,page.id);assert.equal(record.routineId,page.routineId);
  assert.ok(record.trace.length>0);
 }finally{workflow.revoke();await runtime.dispose();}
});
test('§11.4: a grant from the MCP window covers the selected routine; the AI touch follows plan, start and stop',async()=>{
 const {modules}=loadModules(),model=modules.get('model'),mock=makeInstrumentContext(modules);
 const pageState=model.add(model.validate(model.initial()),'retention');
 const page=pageState.pages.at(-1);
 Object.assign(page.timing,{readType:'legacy',firstS:'0',lastS:'0.002',points:'2',spacing:'linear'});
 const commands=new Map(),caps=new Map(),events=[];
 let journalState;
 mock.ctx.project.current=()=>({id:'a',title:'设备 A'});
 mock.ctx.state={create(value){journalState=value;return {get:()=>journalState,patch:patch=>Object.assign(journalState,patch)};}};
 mock.ctx.commands={register:(id,handler)=>commands.set(id,handler)};
 mock.ctx.capabilities.register=(id,spec)=>caps.set(id,spec.methods);
 mock.ctx.events={...(mock.ctx.events||{}),emit:name=>events.push(name)};
 let workflow;
 const runtime=modules.get('measurementRuntime').createRuntime(mock.ctx,{onChange:update=>{
  if(update.event==='measurement-finished')workflow.recordFinish(update);
 }});
 workflow=modules.get('aiWorkflow').create(mock.ctx,{model,runtime,state:()=>pageState,
  });
 const flow=caps.get('studio.workflow'),plain=value=>JSON.parse(JSON.stringify(value));
 const call=(id,args={})=>commands.get('dkts.'+id)(args,{source:'studio-mcp'});
 try{
  assert.match(flow.authorization().reason,/处理数据无需授权/);
  await runtime.connectAndInspect({host:'169.254.111.118',port:1225,expectedSerial:'1498377'});
  const idle=flow.authorization();
  assert.equal(idle.canAuthorize,true);
  assert.equal(idle.target,'当前流程');
  assert.throws(()=>flow.authorize({runs:0,minutes:5}),/1–50/);
  assert.equal(flow.authorize({runs:2,minutes:5}),true);
  assert.ok(events.includes('studio:workflow-authorization'));
  const granted=flow.authorization();
  assert.equal(granted.active,true);
  assert.equal(granted.remaining,2);
  const plan=call('plan',{pageId:page.id,reason:'授权窗口'});
  assert.deepEqual(plain(flow.presenceTarget('dkts.plan',{pageId:page.id})),{target:page.id,press:false});
  assert.deepEqual(plain(flow.presenceTarget('dkts.start',{planId:plan.id})),{target:'run:'+page.id,press:true});
  assert.deepEqual(plain(flow.presenceTarget('dkts.plan',{routineId:'r1'})),{target:'routine:r1',press:false});
  assert.equal(flow.presenceTarget('dkts.status',{}),null);
  assert.equal(flow.presenceTarget('project.list',{}),undefined);
  const started=call('start',{planId:plan.id});
  assert.deepEqual(plain(flow.presenceTarget('dkts.stop',{runId:started.runId})),{target:'run:'+page.id,press:true});
  await call('wait',{runId:started.runId});
  assert.equal(flow.authorization().active,true,'a normal shutdown completion keeps the remaining consent');
  assert.equal(flow.authorization().remaining,1);
  assert.equal(flow.revokeAuthorization(),true);
  assert.equal(flow.authorization().active,false);
  assert.throws(()=>call('start',{planId:plan.id}),/开启该工程/);
 }finally{workflow.revoke();await runtime.dispose();}
});
test('R-20261207-005: an unlimited grant has no run count or expiry and still ends on revoke',async()=>{
 const {modules}=loadModules(),model=modules.get('model'),mock=makeInstrumentContext(modules);
 const pageState=model.add(model.validate(model.initial()),'retention');
 const page=pageState.pages.at(-1);
 Object.assign(page.timing,{readType:'legacy',firstS:'0',lastS:'0.002',points:'2',spacing:'linear'});
 const commands=new Map(),caps=new Map(),timers=[];
 let journalState;
 const project={id:'a',title:'设备 A'};mock.ctx.project.current=()=>project;
 mock.ctx.project.capture=()=>{project.pluginState={'com.dkts.keithley-4200':{'ai-workflow':JSON.parse(JSON.stringify(journalState))}};};
 mock.ctx.state={create(value){journalState=value;return {get:()=>journalState,patch:patch=>Object.assign(journalState,patch)};}};
 mock.ctx.commands={register:(id,handler)=>commands.set(id,handler)};
 mock.ctx.capabilities.register=(id,spec)=>caps.set(id,spec.methods);
 const timeout=mock.ctx.ui.dom.timeout;
 mock.ctx.ui.dom.timeout=(fn,ms)=>{timers.push(ms);return timeout?timeout(fn,ms):()=>{};};
 let workflow;
 const runtime=modules.get('measurementRuntime').createRuntime(mock.ctx,{onChange:update=>{
  if(update.event==='measurement-finished')workflow.recordFinish(update);
 }});
 workflow=modules.get('aiWorkflow').create(mock.ctx,{model,runtime,state:()=>pageState});
 const flow=caps.get('studio.workflow'),call=(id,args={})=>commands.get('dkts.'+id)(args,{source:'studio-mcp'});
 try{
  await runtime.connectAndInspect({host:'169.254.111.118',port:1225,expectedSerial:'1498377'});
  assert.deepEqual(JSON.parse(JSON.stringify(flow.authorization().choices)),{runs:[1,5,10,20,50,null],minutes:[10,30,60,120,240,null]});
  assert.throws(()=>flow.authorize({runs:51,minutes:null}),/1–50/);
  assert.equal(flow.authorize({runs:null,minutes:null}),true);
  assert.deepEqual(timers,[]);
  const granted=flow.authorization();
  assert.equal(granted.active,true);
  assert.equal(granted.remaining,null);
  assert.equal(granted.expiresAt,null);
  const plan=call('plan',{pageId:page.id});
  for(let i=0;i<3;i++){
   const started=call('start',{planId:plan.id,requestId:'separate-'+i});
   assert.equal(started.remaining,null);
   const done=await call('wait',{runId:started.runId});
   assert.equal(done.run.shutdown,'commands-sent');
   assert.equal(done.run.shutdownEvidence,'unknown');
   assert.equal(flow.authorization().active,true);
  }
  assert.equal(flow.revokeAuthorization(),true);
  assert.equal(flow.authorization().active,false);
  assert.throws(()=>call('start',{planId:plan.id}),/开启该工程/);
 }finally{workflow.revoke();await runtime.dispose();}
});

test('R-20261208-010: MCP reads and edits page parameters; edits reach the saved project and bad values are rejected',async()=>{
 const {modules}=loadModules(),model=modules.get('model'),mock=makeInstrumentContext(modules);
 let pageState=model.validate(model.initial());
 const page=pageState.pages.find(row=>row.kind==='dc');
 const commands=new Map(),saved=[];
 mock.ctx.project.current=()=>({id:'a',title:'设备 A'});
 let journalState;
 mock.ctx.state={create(value){journalState=value;return {get:()=>journalState,patch:patch=>Object.assign(journalState,patch)};}};
 mock.ctx.commands={register:(id,handler)=>commands.set(id,handler)};
 let flow=null;const shown=[];
 mock.ctx.capabilities.register=(id,spec)=>{if(spec?.kind==='measurement.workflow')flow=spec.methods;};
 const runtime=modules.get('measurementRuntime').createRuntime(mock.ctx,{onChange:()=>{}});
 const workflow=modules.get('aiWorkflow').create(mock.ctx,{model,runtime,state:()=>pageState,
  save:(value,message,pageId)=>{pageState=model.validate(value);saved.push(message);assert.equal(pageId,page.id,'the editor drafts of the edited page are dropped');},
  presence:{step:(...args)=>shown.push(['step',...args]),arrived:(...args)=>shown.push(['arrived',...args])}});
 const call=(id,args={})=>commands.get('dkts.'+id)(args,{source:'studio-mcp'});
 try{
  const read=call('page_get',{pageId:page.id});
  assert.equal(read.page.id,page.id);
  assert.ok(read.preview&&'canExecute' in read.preview);
  const key=Object.keys(read.page.dc.terminals).find(k=>read.page.dc.terminals[k].segments?.length);
  const edited=call('page_edit',{pageId:page.id,set:{['dc.terminals.'+key+'.segments.0.stop']:0.5,'dc.preset':'point-by-point'}});
  assert.equal(edited.page.dc.terminals[key].segments[0].stop,'0.5');
  assert.equal(edited.page.dc.preset,'point-by-point');
  assert.equal(saved.length,1);
  // R-20261208-018: the touch point visits the page row, then each changed control in applied order.
  const input={pageId:page.id,set:{'dc.terminals.D.limitI':'1e-3',type:'point-by-point'}};
  const plan=flow.presenceTarget('dkts.page_edit',input);
  assert.equal(JSON.stringify(plan.steps.map(step=>step.target)),JSON.stringify([page.id,'edit:1','edit:2']));
  flow.presenceStep('dkts.page_edit',input,1);flow.presenceArrived('dkts.page_edit',input,2);flow.presenceArrived('dkts.page_edit',input,0);
  assert.equal(JSON.stringify(shown),JSON.stringify([['step',page.id,'type',1,'type'],['arrived',page.id,'dc.terminals.D.limitI','1e-3',2,'type'],['arrived',page.id,null,null,0,'type']]));
  assert.throws(()=>call('page_edit',{pageId:page.id,set:{'dc.nope':1}}),/字段不存在/);
  assert.throws(()=>call('page_edit',{pageId:page.id,set:{'kind':'time'}}),/不能修改/);
  assert.throws(()=>call('page_edit',{pageId:page.id,set:{'dc.preset':'warp'}}));
  assert.equal(pageState.pages.find(row=>row.id===page.id).dc.preset,'point-by-point','a rejected edit leaves the project unchanged');
  const pulse=call('page_edit',{pageId:page.id,set:{type:'pulse'}});
  assert.equal(pulse.page.kind,'pulse');
  const back=call('page_edit',{pageId:page.id,set:{type:'point-by-point'}});
  assert.equal(back.page.kind,'dc');
  assert.equal(back.page.dc.preset,'point-by-point');
  // R-20261209-032: a key wrapped in extra quotes, and the edits array, edit and walk like a plain key.
  const quoted=call('page_edit',{pageId:page.id,set:{['"dc.terminals.'+key+'.segments.0.stop"']:'1.5'}});
  assert.equal(quoted.page.dc.terminals[key].segments[0].stop,'1.5');
  const listed=call('page_edit',{pageId:page.id,edits:[{path:' dc.terminals.'+key+'.segments.0.stop ',value:'0.7'}]});
  assert.equal(listed.page.dc.terminals[key].segments[0].stop,'0.7');
  shown.length=0;
  const quotedInput={pageId:page.id,set:{'"dc.terminals.D.limitI"':'2e-3'}};
  assert.equal(JSON.stringify(flow.presenceTarget('dkts.page_edit',quotedInput).steps.map(step=>step.target)),JSON.stringify([page.id,'edit:1']));
  flow.presenceArrived('dkts.page_edit',quotedInput,1);
  assert.equal(JSON.stringify(shown),JSON.stringify([['arrived',page.id,'dc.terminals.D.limitI','2e-3',1,'dc.terminals.D.limitI']]));
 }finally{workflow.revoke();await runtime.dispose();}
});

test('dual-gate Segment ARB verifies drain bias before pulsing and releases it after both gates',async()=>{
 const {modules}=loadModules(),m=modules.get('model');
 let project=m.setIvType(m.add(m.initial(),'dualgate-sync'),'pulse-sequence');
 project=m.edit(project,'G',{resource:'PMU1-1'});
 project=m.edit(project,'B',{resource:'PMU1-2'});
 const timing=project.pages.find(page=>page.id===project.activeId).timing;
 project=m.editTiming(project,{mode:'spot',arbPartner:{...timing.arbPartner,mode:'spot'}});
 const page=project.pages.find(row=>row.id===project.activeId);
 const fixture=makeInstrumentContext(modules,{pmu:true,pmuPair:true});
 const runtime=modules.get('measurementRuntime').createRuntime(fixture.ctx,{wait:async()=>{}});
 try{
  await runtime.connectAndInspect({host:'169.254.111.118',expectedSerial:'1498377'});
  const prepared=runtime.prepare(page);
  assert.ok(prepared.canExecute,prepared.reason);
  assert.equal(prepared.input.smuBias[0].logical,'D');
  assert.equal(prepared.input.arbPartner.resource,'PMU1-2');
  runtime.start(page,true);
  const result=await runtime.waitForCompletion();
  assert.equal(result.run.state,'completed',result.run.error);
  assert.equal(result.run.shutdown,'commands-sent');
  const sent=fixture.commands.map(row=>row.command);
  const start=sent.indexOf(':PMU:EXECUTE\0'),readback=sent.indexOf('TV1\0');
  const drainOn=sent.findIndex(c=>c.startsWith('DV1,0,0.1,'));
  const drainOff=sent.indexOf('DV1\0');
  assert.ok(drainOn>=0&&drainOn<readback&&readback<start);
  assert.ok(start<sent.indexOf(':PMU:OUTPUT:STATE 2,0\0')&&sent.indexOf(':PMU:OUTPUT:STATE 2,0\0')<drainOff);
  assert.deepEqual(Array.from(result.run.rows.filter(row=>row.pulseResource==='PMU1-2'),row=>row.bodyVoltageV),[1.01,1.02]);
 }finally{await runtime.dispose();}
});

test('owned virtual PMU runs archive real fixture bytes, rejected diagnostics and raw table separately, even with no acquired row',async()=>{
 const bench=require('../integrations/dkds-native/bench-evidence.js'),core={};
 vm.runInNewContext(fs.readFileSync(require('../tools/dkds-source.cjs').file('src/core/data/model.js'),'utf8'),{window:core,structuredClone});
 const modelData=core.DKDSData,goodA='+.12345678901234567,+1.0000000000000003E-9,0,00007,-.001,-1E-9,0.000001,0x00000002';
 const goodB='+.2,-2E-9,0.000002,00008,.002,1E-9,0.000003,004';
 const exactGood=Buffer.from(goodA+';'+goodB+String.fromCharCode(0),'ascii');
 const malformed=Buffer.from('1,2,3;DROP_FRAME'+String.fromCharCode(0),'ascii');
 const fatal=Buffer.from([1,2,0,67,255]);
 for(const mode of ['ok','parser','fatal','old-host','prefix-only']){
  const {modules}=loadModules(),model=modules.get('model'),mock=makeInstrumentContext(modules,{pmu:true});
  const {ctx}=mock,artifacts=modelData.createStore();ctx.data={model:modelData,artifacts};ctx.io={csv:{cell:v=>/[",\r\n]/.test(String(v))?'"'+String(v).replace(/"/g,'""')+'"':String(v)}};
  let project=model.setIvType(model.initial(),'pulse');
  project=model.edit(project,'D',{resource:'PMU1-1'});
  project=model.editTiming(project,{start:'0.5',step:'0.5',loadOhms:'1000000',currentRangeA:'0.01',spotWindows:'both'});
  const runtime=modules.get('measurementRuntime').createRuntime(ctx,{benchEvidence:bench,benchPluginVersion:'fixture'});
  const observed=[];let dead=false,count=0;
  const exchange=ctx.capabilities.invoke;ctx.capabilities.invoke=async(id,method,p)=>{
   if(method==='exchange'){
    const command=Buffer.from(p.base64,'base64').toString('ascii').slice(0,-1);observed.push({command,capture:p.captureRejectedFrame});
    if(dead)throw Error('TCP session closed before send');
    if(command.startsWith(':PMU:DATA:GET')){
     assert.equal(p.captureRejectedFrame,'rejected-prefix-v1');assert.match(command,/VH,IH,TH,SH,VL,IL,TL,SL$/);count++;
     if(mode==='fatal'){
      dead=true;return {rejectedFrame:{kind:'dkds.tcp.rejected-frame.v1',error:'Mock truncated fatal frame',wrote:true,bytesRead:fatal.length,base64:fatal.toString('base64')}};
     }
     if(mode==='old-host')throw Error('Host closed before reply, no prefix forwarded');
     if(mode==='prefix-only'&&count===1)return {base64:Buffer.from(goodA+String.fromCharCode(0)).toString('base64')};
     return {base64:(mode==='parser'||mode==='prefix-only'?malformed:exactGood).toString('base64')};
    }
   }
   return exchange(id,method,p);
  };
  await runtime.connectAndInspect({host:'169.254.111.118',expectedSerial:'1498377'});
  const start=runtime.start(project.pages.find(page=>page.id===project.activeId),true),fin=await runtime.waitForCompletion();
  assert.equal(fin.benchError,'');assert.equal(fin.run.state,mode==='ok'?'completed':'failed',fin.run.error);
  assert.equal(fin.rows,mode==='ok'?2:mode==='prefix-only'?1:0);
  const restored=modelData.restoreStore(JSON.parse(JSON.stringify(modelData.serializeStore(artifacts))));
  const payload=bench.bundle({...ctx,data:{...ctx.data,artifacts:restored}},start.runId);
  const annotation=restored.listMetadata({kind:'annotation'});assert.equal(annotation.length,1);
  assert.equal(annotation[0].kind,'annotation');assert.equal(payload.software.pluginVersion,'fixture');
  assert.equal(payload.equipment.chassis.idnVersion,'V1.14');
  assert.equal(payload.equipment.cards.find(card=>card.family==='PMU').firmware,'1.0');
  assert.match(payload.equipment.cards.find(card=>card.family==='PMU').firmwareSource,/instrumentinfo\/fwver/);
  assert.equal(payload.settings.settings.timing.spotWindows,'both');
  assert.equal(payload.shutdown.physicalConfidence,'unknown');
  assert.ok(payload.shutdown.commandExchangeIds.length);
  assert.deepEqual(Array.from(payload.diagnostics.entries,entry=>entry.command),observed.filter(e=>e.capture).map(e=>e.command));
  assert.ok(observed.filter(e=>e.command==='*IDN?'||e.command==='*OPT?').every(e=>!e.capture));
  const replies=payload.diagnostics.entries.filter(r=>r.command.startsWith(':PMU:DATA:GET'));
  assert.equal(payload.tables.length,fin.rows?1:0);assert.equal(payload.coverage.rowsExported,fin.rows);
  if(mode==='ok'){
   assert.deepEqual(Buffer.from(replies[0].responseBase64,'base64'),exactGood);
   assert.equal(payload.coverage.diagnosticStatus,'captured');assert.equal(payload.coverage.captureStatus,'completed');
   assert.match(payload.tables[0].rawCsv,/Pulse Low Status Raw/);
   for(const literal of [goodA,goodB])assert.ok(payload.tables[0].rawCsv.includes('"'+literal+'"'));
   assert.equal(payload.tables[0].pulse.statusInterpretation,'unverified');
  }else if(mode==='parser'||mode==='prefix-only'){
   const bad=replies.at(-1);assert.equal(bad.rejection.phase,'pmu-data-parse');
   assert.deepEqual(Buffer.from(bad.responseBase64,'base64'),malformed);
   assert.ok(payload.tables.every(t=>!t.rawCsv.includes('DROP_FRAME')));
  }else if(mode==='fatal'){
   assert.equal(replies[0].rawDisposition,'received-prefix');
   assert.deepEqual(Buffer.from(replies[0].responseBase64,'base64'),fatal);
   assert.equal(payload.coverage.diagnosticStatus,'partial');
  }else{
   assert.equal(replies[0].rawDisposition,'not-forwarded');assert.equal(replies[0].responseBase64,null);
  }
  if(mode!=='fatal')await runtime.dispose();
 }
});


test('private live plot cursor is readable while saving in the owner tab only, not after publication',async()=>{
 const {modules}=loadModules(true),model=modules.get('model'),f=makeInstrumentContext(modules);
 const owner={id:'same-project-id',projectId:'same-storage-key',tabId:'tab-A',title:'isolated fixture'};
 let active=owner,marked=false,runtime,checks=[],callbackError;
 f.ctx.project.current=()=>active;
 runtime=modules.get('measurementRuntime').createRuntime(f.ctx,{wait:async()=>{},onChange(update){
  try{
   if(update.event!=='measurement-saving')return;
   const snapshot=runtime.livePlotState(update.runId),args={jobId:snapshot.jobId,start:0,limit:2,fields:['drainCurrentA']};
   assert.ok(snapshot.committed>0);
   assert.equal(runtime.readLivePlotRows(update.runId,args).rows.length,2);
   assert.equal(runtime.readLivePlotRows(update.runId+'-other',args),null);
   active={...owner,tabId:'tab-B'};
   assert.equal(runtime.livePlotState(update.runId),null);
   assert.equal(runtime.readLivePlotRows(update.runId,args),null);
   active=owner;
   assert.equal(runtime.readLivePlotRows(update.runId,args).rows.length,2);
   checks=[update.runId,args];marked=true;
  }catch(error){callbackError=error;}
 }});
 try{
  await runtime.connectAndInspect({host:'fixture.in-memory.invalid',port:1225,expectedSerial:'1498377'});
  runtime.start(configuredPage(model),true);
  const done=await runtime.waitForCompletion();assert.equal(done.run.state,'completed',done.run.error);
  if(callbackError)throw callbackError;
  assert.ok(marked);
  assert.equal(runtime.livePlotState(checks[0]),null);
  assert.equal(runtime.readLivePlotRows(...checks),null);
 }finally{await runtime.dispose();}
});

test('MCP submits a saved 30-cycle routine once; the host archives it or stops at an injected limit',async()=>{
 for(const tiComplianceAt of [0,9]){
  const {modules}=loadModules(true),mock=makeInstrumentContext(modules,{tiComplianceAt});
  const model=modules.get('model'),p=model.validate(model.initial()),page=p.pages.find(row=>row.kind==='dc');
  const routine=p.routines.find(row=>row.id===page.routineId);
  routine.loops='30';
  p.pages=p.pages.filter(row=>row.id===page.id||row.routineId!==routine.id);
  page.dc.preset='point-by-point';page.dc.strategy.onLimit='stop';
  Object.assign(page.dc.terminals.D.segments[0],{start:'0',stop:'0.2',step:'0.1'});
  const commands=new Map(),project={id:'long',title:'synthetic routine'};
  let journal,flow;
  mock.ctx.project.current=()=>project;
  mock.ctx.project.capture=()=>{project.pluginState={'com.dkts.keithley-4200':{'ai-workflow':JSON.parse(JSON.stringify(journal))}};};
 mock.ctx.state={create(value){journal=value;return {get:()=>journal,patch:x=>Object.assign(journal,x)};}};
  mock.ctx.commands={register:(id,fn)=>commands.set(id,fn)};
  mock.ctx.events={emit(){}};
  mock.ctx.capabilities.register=()=>{};
  const call=(id,args={})=>commands.get('dkts.'+id)(args,{source:'studio-mcp'});
  const runtime=modules.get('measurementRuntime').createRuntime(mock.ctx,{onChange:update=>{
   if(update.event==='measurement-started')flow.recordStart(update);
   if(update.event==='measurement-finished')flow.recordFinish(update);
  }});
  flow=modules.get('aiWorkflow').create(mock.ctx,{model,runtime,state:()=>p,confirmGrant:()=>true,canRetireHotHistory:()=>true});
  try{
   await runtime.connectAndInspect({host:'169.254.111.118',port:1225,expectedSerial:'1498377'});
   assert.equal(await flow.authorize(null,null),true);
   const req={routineId:routine.id,requestId:'long-routine'};
   const run=call('start',req);
   const result=await runtime.waitForCompletion(); // No MCP polling during the batch.
   const fail=tiComplianceAt>0;
   assert.equal(result.run.state,fail?'failed':'completed',result.run.error);
   assert.equal(result.run.stageResults.length,fail?3:30);
   assert.equal(result.rows,fail?9:90);
   const readCount=()=>mock.commands.filter(x=>x.command==='TI1\0').length;
   assert.equal(readCount(),fail?9:90);
   const receipt=call('run_record',{runId:run.runId});
   assert.ok(receipt.artifactIds.length);
   assert.equal(receipt.rows,result.rows);
   const replay=call('start',req);
   assert.equal(replay.runId,run.runId);
   assert.equal(replay.started,false);
   assert.equal(readCount(),fail?9:90);
   assert.equal(call('status').authorization.active,!fail);
   if(fail)assert.throws(()=>call('start',{...req,requestId:'new'}));
   else{
    assert.equal(flow.hotUpdateIdle(),false,'explicit nonstanding grant remains active');
    flow.revoke();assert.equal(flow.hotUpdateIdle(),true,'actual 30-cycle runner completed with exact captured receipt');
    assert.equal(project.pluginState['com.dkts.keithley-4200']['ai-workflow'].startReceipts[0].rows,90);
   }
  }finally{flow.revoke();await runtime.dispose();}
 }
});

test('DKTS new parallel page reaches actual controller path in KXCI mock, preserves separate clocks and archive',async()=>{
 const {modules}=loadModules(true),model=modules.get('model'),fixture=makeInstrumentContext(modules,{pmu:true,corun:true});
 const runtime=modules.get('measurementRuntime').createRuntime(fixture.ctx,{wait:async()=>{}});
 try{
  await runtime.connectAndInspect({host:'169.254.111.118',expectedSerial:'1498377'});
  let project=model.add(model.validate(model.initial()),'pmu-smu-corun');project=model.edit(project,'D',{resource:'SMU1'});project=model.edit(project,'G',{resource:'PMU1-1'});project=model.edit(project,'B',{resource:'PMU1-2'});
  const page=project.pages.find(x=>x.id===project.activeId);
  assert.equal(runtime.prepare(page).canExecute,false);
  runtime.confirmCorunTopology(page);
  const p=runtime.prepare(page);assert.equal(p.canExecute,true,p.reason);
  runtime.start(page,true);
  const result=await runtime.waitForCompletion();
  assert.equal(result.run.state,'completed',result.run.error);assert.equal(result.run.shutdown,'commands-sent');
  assert.equal(result.rows,4);assert.equal(result.published?.canonical,true,result.publishError);assert.equal(fixture.published.length,3);
  assert.equal(result.run.rows[2].corunHostBeginS,.05);assert.equal(result.run.rows[2].drainCurrentA,-2e-6);assert.equal(result.run.rows[3].drainVoltageV,.1);
  const commands=fixture.commands.map(x=>x.command);
  assert.equal(commands.filter(x=>x.startsWith('EX DKTSCoRunCompile')).length,1);
  assert(!commands.includes('AB\0'));assert(commands.includes('GP 10 18\0'));
 }finally{await runtime.dispose()}
});

// Independent paired-control candidate. Actual DKTS runtime/preflight/runner
// and Data Center publication, but transport is the existing deterministic
// in-memory laboratory fixture. No socket or instrument is used.
test('paired candidate: actual saved DC runtime routine is idempotent, archives its new rows and leaves earlier raw data untouched',async()=>{
 const {modules}=loadModules(true),mock=makeInstrumentContext(modules),model=modules.get('model'),p=model.validate(model.initial());
 const page=p.pages.find(row=>row.kind==='dc'),routine=p.routines.find(row=>row.id===page.routineId);routine.loops='30';
 p.pages=p.pages.filter(row=>row.id===page.id||row.routineId!==routine.id);page.dc.preset='point-by-point';page.dc.strategy.onLimit='stop';
 Object.assign(page.dc.terminals.D.segments[0],{start:'0',stop:'0.2',step:'0.1'});
 const project={id:'paired-synthetic-only',history:{},title:'synthetic fixture'},prior={id:'original-fixture',kind:'data.table',columns:[{key:'raw',values:[123,456]}]};
 mock.published.push(prior);const priorBytes=JSON.stringify(prior);let journal,flow;const commands=new Map(),events=[];
 mock.ctx.project.current=()=>project;mock.ctx.project.capture=()=>{project.pluginState={'com.dkts.keithley-4200':{'ai-workflow':JSON.parse(JSON.stringify(journal))}};};
 mock.ctx.state={create(value){journal=value;return {get:()=>journal,patch:x=>Object.assign(journal,x)};}};
 mock.ctx.commands={register:(id,fn)=>commands.set(id,fn)};mock.ctx.events={emit(){}};mock.ctx.capabilities.register=()=>{};
 const runtime=modules.get('measurementRuntime').createRuntime(mock.ctx,{onChange:update=>{
  if(update.event==='measurement-started')flow.recordStart(update);
  if(update.event==='measurement-finished')flow.recordFinish(update);
 }});
 flow=modules.get('aiWorkflow').create(mock.ctx,{model,runtime,state:()=>p,editRevision:()=>0,standingSerial:()=> '1498377',pairedControlEnabled:true});
 const token=n=>n.toString(16).padStart(32,'0');let control;
 const {createBridge}=require('./fixtures/paired-run-control-renderer-bridge.cjs'),{webcrypto}=require('node:crypto');
 const nativeRecords=[];
 const bridge=createBridge({enabled:true,session:token(100),cryptoImpl:webcrypto,createControl:authority=>(control=flow.createPairedRoutineControl(authority)),native:{
  approve:async()=>({leaseToken:token(101),selectionToken:token(102)}),
  claimStart:async()=>{events.push('commit-before-run');return {commitToken:token(103),runToken:token(104)};},
  claimStop:async()=>true,record:async row=>{events.push(row.receipt.state);nativeRecords.push(row);return true;},complete:async()=>true
 }});
 try{
  // makeInstrumentContext intercepts every transport call; this name is never resolved.
  await runtime.connectAndInspect({host:'fixture.in-memory.invalid',port:1225,expectedSerial:'1498377'});
  const selected=await bridge.deliver({kind:'open',ticket:token(110)});assert.equal(selected.canStart,true);assert.equal(selected.loopCount,30);assert.equal(selected.steps[0],'dc-point-by-point');
  const request={requestId:token(1),selectionToken:selected.selectionToken},start=await bridge.deliver({kind:'start',ticket:token(111),leaseToken:token(101),...request});assert.ok(['running','terminal'].includes(start.state));
  const replay=await control.start(request);assert.equal(replay.runToken,start.runToken);
  const done=await runtime.waitForCompletion();await control.waitDurable();assert.equal(done.run.state,'completed',done.run.error);assert.equal(runtime.status().runId,'dkts-routine-paired-'+token(104));
  assert.equal(done.rows,90);assert.equal(mock.commands.filter(r=>r.command==='TI1\0').length,90);
  const receipt=control.status({runToken:start.runToken});assert.equal(receipt.state,'terminal');assert.equal(receipt.rows,90);assert.equal(receipt.shutdown,'commands-sent');assert.equal(receipt.archive,'archived');
  assert.equal((await control.start(request)).state,'terminal');assert.equal(mock.commands.filter(r=>r.command==='TI1\0').length,90);
  assert.equal(journal.runs.length,1);assert.equal(journal.runs[0].source,'paired-selected-routine');assert.ok(journal.runs[0].artifactIds.length);
  assert.equal(JSON.stringify(mock.published[0]),priorBytes);assert.ok(mock.published.length>1);assert.equal(events.filter(x=>x==='commit-before-run').length,1);
  assert.equal(control.hotUpdateIdle(),true);assert.equal(flow.hotUpdateIdle(),true);
  const durable=nativeRecords.find(r=>r.receipt.archive==='archived');assert.ok(/^[0-9a-f]{64}$/.test(durable.runFingerprint));assert.ok(/^[0-9a-f]{64}$/.test(durable.archiveFingerprint));
  assert.equal(durable.runFingerprint,nativeRecords.find(r=>r.receipt.state==='running').runFingerprint);
  assert(!JSON.stringify(nativeRecords).includes('1498377'));assert(!JSON.stringify(nativeRecords).includes('original-fixture'));
 }finally{control.revoke();await runtime.dispose();}
});
test('paired candidate: genuine compiled DC preflight and explicit exact-owned stop use existing runner/cleanup',async()=>{
 const {modules}=loadModules(true),mock=makeInstrumentContext(modules),model=modules.get('model'),p=model.validate(model.initial());
 const page=p.pages.find(row=>row.kind==='dc'),routine=p.routines.find(row=>row.id===page.routineId);routine.loops='10';
 p.pages=p.pages.filter(row=>row.id===page.id||row.routineId!==routine.id);page.dc.preset='optimized';
 Object.assign(page.dc.terminals.D.segments[0],{start:'0',stop:'0.1',step:'0.1'});
 // Hold the first actual optimized KXCI fixture ME1 exchange until the
 // exact stop request is delivered. No timing assumption about fast mock
 // I/O or WebCrypto/native local acknowledgement scheduling.
 let releaseGate,gated=false,gate=new Promise(resolve=>{releaseGate=resolve;});
 const baseInvoke=mock.ctx.capabilities.invoke;
 mock.ctx.capabilities.invoke=async (id,method,payload)=>{
  const value=await baseInvoke(id,method,payload);
  if(!gated&&method==='exchange'&&Buffer.from(payload?.base64||'','base64').toString('ascii')==='ME1\0'){
   gated=true;await gate;
  }
  return value;
 };
 const project={id:'paired-stop-fixture',history:{},title:'synthetic fixture'};let journal,flow,stopTask;const token=n=>n.toString(16).padStart(32,'0');let control;
 mock.ctx.project.current=()=>project;mock.ctx.project.capture=()=>{project.pluginState={'com.dkts.keithley-4200':{'ai-workflow':JSON.parse(JSON.stringify(journal))}};};mock.ctx.state={create(value){journal=value;return {get:()=>journal,patch:x=>Object.assign(journal,x)};}};
 mock.ctx.commands={register(){}};mock.ctx.events={emit(){}};mock.ctx.capabilities.register=()=>{};
 const runtime=modules.get('measurementRuntime').createRuntime(mock.ctx,{onChange:update=>{
  if(update.event==='measurement-started')flow.recordStart(update);
  if(update.event==='measurement-finished')flow.recordFinish(update);
 }});
 flow=modules.get('aiWorkflow').create(mock.ctx,{model,runtime,state:()=>p,editRevision:()=>0,standingSerial:()=> '1498377',pairedControlEnabled:true});
 const {createBridge}=require('./fixtures/paired-run-control-renderer-bridge.cjs'),{webcrypto}=require('node:crypto');
 const bridge=createBridge({enabled:true,session:token(200),cryptoImpl:webcrypto,createControl:authority=>(control=flow.createPairedRoutineControl(authority)),native:{
  approve:async()=>({leaseToken:token(201),selectionToken:token(202)}),claimStart:async()=>({commitToken:token(203),runToken:token(204)}),claimStop:async()=>true,record:async()=>true,complete:async()=>true
 }});
 try{
  await runtime.connectAndInspect({host:'fixture.in-memory.invalid',port:1225,expectedSerial:'1498377'});
  const scope=await bridge.deliver({kind:'open',ticket:token(210)});assert.equal(scope.steps[0],'dc-system');
  const start=await bridge.deliver({kind:'start',ticket:token(211),leaseToken:token(201),requestId:token(1),selectionToken:scope.selectionToken});assert.equal(start.state,'running');
  for(let i=0;!gated&&i<200;i++)await new Promise(r=>setTimeout(r,1));assert.equal(gated,true,'Actual optimized runtime reaches fixture ME1');
  stopTask=bridge.deliver({kind:'stop',ticket:token(212),leaseToken:token(201),requestId:token(2),runToken:start.runToken});const stop=await stopTask;assert.ok(['stopping','terminal'].includes(stop.state));releaseGate();
  const done=await runtime.waitForCompletion();await control.waitDurable();assert.equal(done.run.state,'stopped',done.run.error);
  const status=control.status({runToken:start.runToken});assert.equal(status.state,'terminal');assert.equal(status.outcome,'stopped');assert.ok(['commands-sent','not-started'].includes(status.shutdown));
  assert.equal(status.archive,'archived');assert.equal(journal.runs.length,1);assert.equal(journal.runs[0].continuation,false);assert.equal(control.hotUpdateIdle(),true);
 }finally{releaseGate();control.revoke();await runtime.dispose();}
});

// Independent *actual cross-process* Rust broker + durable journal -> fixed
// private renderer mailbox -> real existing DKTS compiler/runner/archival
// path. Only the instrument transport remains the existing in-memory fixture.
// Ordinary release tests never start this native proof executable.
async function pairedNativeProcessCase(mode){
 const {startNativeFixture}=require('./fixtures/paired-run-control-native-client.cjs'),{createBridge}=require('./fixtures/paired-run-control-renderer-bridge.cjs'),{webcrypto}=require('node:crypto');
 const {modules}=loadModules(true),mock=makeInstrumentContext(modules),model=modules.get('model'),p=model.validate(model.initial());
 const token=n=>n.toString(16).padStart(32,'0'),page=p.pages.find(r=>r.kind==='dc'),routine=p.routines.find(r=>r.id===page.routineId);
 routine.loops=mode==='complete'?'30':'10';p.pages=p.pages.filter(row=>row.id===page.id||row.routineId!==routine.id);
 page.dc.preset=mode==='complete'?'point-by-point':'optimized';page.dc.strategy.onLimit='stop';
 Object.assign(page.dc.terminals.D.segments[0],{start:'0',stop:'0.2',step:'0.1'});
 const project={id:'actual-native-broker-fixture-'+mode,projectId:'actual-native-broker-origin-'+mode,history:{},title:'synthetic original project'};
 const markerCalls=[];
 // Actual production history callback + Core recovery queue. This fixture
 // remains instrument-free; strict IndexedDB and process restart are covered
 // by the separate full Chromium/native brand proofs, not a fake success.
 const workspace=require(path.join(dir,'workspace-recovery.js')).attach(require(require('../tools/dkds-source.cjs').file('src/core/project/recovery-runtime.js')));
 const historyStore=workspace.create(workspace.memoryStorage());
 const pluginSource=fs.readFileSync(path.join(dir,'plugin.js'),'utf8'),beginHistory=pluginSource.indexOf('  async function persistPairedHistory('),endHistory=pluginSource.indexOf('  function pairedPublication(',beginHistory);
 assert(beginHistory>=0&&endHistory>beginHistory);
 const createHistorySave=new Function('ctx','recovery','recoveryModule','recoverySnapshot','owner','recoveryLog',`let recoveryReady=true,hotRecoveryWrites=0;${pluginSource.slice(beginHistory,endHistory)};return persistPairedHistory;`);
 const persistHistory=createHistorySave(mock.ctx,historyStore,workspace,()=>workspace.snapshotWithWorkflow({state:p,artifactIds:journal.runs[0].artifactIds,projectId:project.projectId},flow.recoveryJournal()),()=>project,error=>{throw error;});
 const prior={id:'older-synthetic-record',kind:'data.table',columns:[{key:'raw',values:[4,7,12]}]};
 mock.published.push(prior);const priorBytes=JSON.stringify(prior);let journal,flow,control,bridge,native;
 let releaseGate,gated=false;const gate=new Promise(r=>{releaseGate=r;});
 if(mode!=='complete'){
  const oldInvoke=mock.ctx.capabilities.invoke;
  mock.ctx.capabilities.invoke=async(id,method,payload)=>{
   const value=await oldInvoke(id,method,payload);
   if(!gated&&method==='exchange'&&Buffer.from(payload?.base64||'','base64').toString('ascii')==='ME1\0'){gated=true;await gate;}
   return value;
  };
 }
 mock.ctx.project.current=()=>project;mock.ctx.project.capture=()=>{project.pluginState={'com.dkts.keithley-4200':{'ai-workflow':JSON.parse(JSON.stringify(journal))}};};
 mock.ctx.state={create(value){journal=value;return {get:()=>journal,patch:x=>Object.assign(journal,x)};}};
 mock.ctx.commands={register(){}};mock.ctx.events={emit(){}};mock.ctx.capabilities.register=()=>{};
 const runtime=modules.get('measurementRuntime').createRuntime(mock.ctx,{onChange:update=>{
  if(update.event==='measurement-started')flow.recordStart(update);
  if(update.event==='measurement-finished')flow.recordFinish(update);
 }});
 try{
  flow=modules.get('aiWorkflow').create(mock.ctx,{model,runtime,state:()=>p,editRevision:()=>0,standingSerial:()=> '1498377',pairedControlEnabled:true,
   requireDurablePublication:true,durablePublicationReady:()=>true,persistPairedHistory:persistHistory,
   markPairedArchiveAcknowledged:proof=>{markerCalls.push(JSON.parse(JSON.stringify(proof)));return true;}});
  native=await startNativeFixture();
  bridge=createBridge({enabled:true,session:native.session,cryptoImpl:webcrypto,native:native.native,createControl:authority=>(control=flow.createPairedRoutineControl(authority))});
  await runtime.connectAndInspect({host:'fixture.in-memory.invalid',port:1225,expectedSerial:'1498377'});
  const selected=await bridge.deliver(await native.request('controllerOpen'));
  assert.equal(selected.canStart,true);assert.equal(selected.steps[0],mode==='complete'?'dc-point-by-point':'dc-system');
  const input={requestId:token(1),selectionToken:selected.selectionToken};
  const dispatched=await native.request('controllerStart',input);
  assert.equal(dispatched.packet.kind,'start');assert.equal(dispatched.packet.requestId,input.requestId);
  const duplicateBefore=await native.request('controllerStart',input);assert.equal(duplicateBefore.packet,null);
  const started=await bridge.deliver(dispatched.packet);assert(started.runToken);assert.ok(['running','terminal'].includes(started.state));
  assert.equal((await native.request('controllerStart',input)).packet,null);
  if(mode!=='complete'){
   for(let i=0;!gated&&i<500;i++)await new Promise(r=>setTimeout(r,1));assert.equal(gated,true,'Real optimized runner reached fake transport ME1');
   if(mode==='stop'){
    const stop=await native.request('controllerStop',{requestId:token(2),runToken:started.runToken});
    assert.equal(stop.packet.kind,'stop');assert.equal(stop.packet.runToken,started.runToken);
    assert.equal((await native.request('controllerStop',{requestId:token(2),runToken:started.runToken})).packet,null);
    const stopped=await bridge.deliver(stop.packet);assert.equal(stopped.stopRequested,true);
   }else{
    const revoked=await native.request('controllerRevoke');assert.equal(revoked.kind,'revoke');
    // The exact old owner stop request is latched immediately; no arbitrary
    // later local run or raw data is touched.
    const report=await bridge.deliver(revoked);assert.equal(report.idle,false);
   }
   releaseGate();
  }
  const completed=await runtime.waitForCompletion();await control.waitDurable();
  assert.equal(completed.run.state,mode==='complete'?'completed':'stopped',completed.run.error);
  assert.equal(markerCalls.length,0,'native terminal ACK alone is insufficient');
  assert.equal(bridge.hotUpdateIdle(),false);
  // This harness owns the actual instrument-free runtime/publication fixture;
  // the real IndexedDB strict-mark/restart is covered by the separate store
  // and browser tests. Supply its exact original synthetic publication.
  const row=journal.runs[0];
  assert.equal(row.rows,completed.rows);assert.equal(row.id,'dkts-routine-paired-'+started.runToken);
  assert.equal(flow.publicationSettled({runId:row.id,projectId:project.projectId,rows:row.rows,artifactIds:row.artifactIds}),true);
  await control.waitDurable();
  const restoredHistory=await historyStore.loadDeferred();assert.equal(restoredHistory.projectId,project.projectId);
  assert.deepEqual(workspace.splitWorkflowSnapshot(restoredHistory).workflow,JSON.parse(JSON.stringify(journal)));
  assert.deepEqual(markerCalls,[{runId:row.id,projectId:project.projectId,rows:row.rows,artifactIds:JSON.parse(JSON.stringify(row.artifactIds)),state:row.state,shutdown:row.shutdown}]);
  if(mode==='complete'){assert.equal(completed.rows,90);assert.equal(mock.commands.filter(r=>r.command==='TI1\0').length,90);}
  if(mode!=='revoke'){
   const status=await native.request('controllerStatus',{startRequestId:token(1)});
   assert.equal(status.runToken,started.runToken);assert.equal(status.state,'terminal');assert.equal(status.archive,'archived');
   assert.equal(status.outcome,mode==='complete'?'completed':'stopped');
   const replay=await native.request('controllerStart',input);assert.equal(replay.packet,null);assert.equal(replay.receipt.runToken,started.runToken);
  }else{
   await assert.rejects(native.request('controllerStatus',{startRequestId:token(1)}),/rejected/);
  }
  const summary=await native.request('controllerSummary');assert.equal(summary.starts,1);assert.equal(summary.archived,1);assert.equal(summary.busy,false);
  assert.equal(bridge.hotUpdateIdle(),true);assert.equal(journal.runs.length,1);assert.equal(journal.runs[0].source,'paired-selected-routine');
  assert.equal(JSON.stringify(mock.published[0]),priorBytes);assert.ok(mock.published.length>=1);
  const recovery=await native.stop();native=null;assert.equal(recovery.historyVerified,true);assert.equal(recovery.recoveryOnly,true);assert.equal(recovery.archived,1);
 }finally{releaseGate();if(bridge)await bridge.dispose().catch(()=>{});await runtime.dispose();native?.dispose();}
}
test('paired native process: durable Rust broker and actual .289 point DC compiler/runner/archive', {skip:!process.env.DKTS_PAIRED_NATIVE_FIXTURE},async()=>pairedNativeProcessCase('complete'));
test('paired native process: durable Rust broker and actual .289 exact optimized DC stop/cleanup', {skip:!process.env.DKTS_PAIRED_NATIVE_FIXTURE},async()=>pairedNativeProcessCase('stop'));
test('paired native process: native revoke with actual .289 owned optimized DC runner', {skip:!process.env.DKTS_PAIRED_NATIVE_FIXTURE},async()=>pairedNativeProcessCase('revoke'));

test('actual paired DC runner handles a preexisting stable native run collision without replacing old raw bytes or measuring twice',async()=>{
 const {modules}=loadModules(true),mock=makeInstrumentContext(modules),model=modules.get('model'),p=model.validate(model.initial());
 const token=n=>n.toString(16).padStart(32,'0'),page=p.pages.find(row=>row.kind==='dc'),routine=p.routines.find(row=>row.id===page.routineId);
 routine.loops='1';p.pages=p.pages.filter(row=>row.id===page.id||row.routineId!==routine.id);page.dc.preset='point-by-point';page.dc.strategy.onLimit='stop';
 Object.assign(page.dc.terminals.D.segments[0],{start:'0',stop:'0.2',step:'0.1'});
 const runId='dkts-routine-paired-'+token(104),prior={id:'dkts:kxci:'+runId+'-c1-s1',kind:'data.table',columns:[{key:'raw',values:[123,456]}]};
 mock.published.push(prior);const oldBytes=JSON.stringify(prior),project={id:'collision-original-synthetic',history:{},title:'collision fixture'};
 let journal,flow,control;
 mock.ctx.project.current=()=>project;mock.ctx.project.capture=()=>{project.pluginState={'com.dkts.keithley-4200':{'ai-workflow':JSON.parse(JSON.stringify(journal))}};};
 mock.ctx.state={create(value){journal=value;return{get:()=>journal,patch:x=>Object.assign(journal,x)};}};
 mock.ctx.commands={register(){}};mock.ctx.events={emit(){}};mock.ctx.capabilities.register=()=>{};
 const runtime=modules.get('measurementRuntime').createRuntime(mock.ctx,{onChange:update=>{
  if(update.event==='measurement-started')flow.recordStart(update);
  if(update.event==='measurement-finished')flow.recordFinish(update);
  if(update.event==='measurement-data-restored')flow.recordRestore(update);
 }});
 flow=modules.get('aiWorkflow').create(mock.ctx,{model,runtime,state:()=>p,editRevision:()=>0,standingSerial:()=> '1498377',pairedControlEnabled:true});
 const nativeRecords=[];control=flow.createPairedRoutineControl({approve:async()=>({leaseToken:token(101),selectionToken:token(102)}),current:()=>true,
  claimStart:async()=>({commitToken:token(103),runToken:token(104)}),claimStop:async()=>true,record:async row=>{nativeRecords.push(row);return true;}});
 try{
  await runtime.connectAndInspect({host:'fixture.in-memory.invalid',port:1225,expectedSerial:'1498377'});
  const scope=await control.open(),request={requestId:token(1),selectionToken:scope.selectionToken};
  const started=await control.start(request);const done=await runtime.waitForCompletion();await control.waitDurable();
  assert.equal(runtime.status().runId,runId);assert.equal(done.run.state,'completed');assert.equal(done.rows,3);assert.match(done.publishError,/Conflicting existing paired measurement/);
  assert.equal(JSON.stringify(mock.published[0]),oldBytes);assert.equal(mock.published.length,1);
  assert.equal(control.status({runToken:started.runToken}).archive,'pending');assert.equal(control.hotUpdateIdle(),false);
  assert.equal(journal.runs[0].publicationDeferred,true);assert(!nativeRecords.some(r=>r.receipt.archive==='archived'));
  const readCount=mock.commands.filter(r=>r.command==='TI1\0').length;assert.equal(readCount,3);
  runtime.flushPendingResults();await control.waitDurable();
  assert.equal(JSON.stringify(mock.published[0]),oldBytes);assert.equal(mock.published.length,1);
  assert.equal(mock.commands.filter(r=>r.command==='TI1\0').length,readCount);
  assert.equal((await control.start(request)).archive,'pending');
  await assert.rejects(control.start({requestId:token(2),selectionToken:scope.selectionToken}),/unavailable/);
 }finally{control.revoke();await runtime.dispose();}
});

// Existing saved native-fixed SMU time, real compiler/runner and production
// paired bridge. Only the deterministic in-memory KXCI transport is synthetic.
// No command leaves the process; the same original raw rows feed actual Core
// DataStore publication, raw journal receipt and read-only verifier.
async function pairedFixedTimeCase(mode){
 const {modules}=loadModules(true),model=modules.get('model'),policy=modules.get('pairedSmuTimePolicy'),plain=x=>JSON.parse(JSON.stringify(x));
 const {webcrypto}=require('node:crypto'),tok=n=>n.toString(16).padStart(32,'0');
 let enter,release;const entered=new Promise(r=>enter=r),gate=new Promise(r=>release=r);
 const partial=['stop','owner'].includes(mode),mixed=mode==='mixed',fixture=makeInstrumentContext(modules,{pairedTime:{partial,beforeSecondRead:()=>{enter();return gate;}}});
 const win={};vm.runInNewContext(fs.readFileSync(require('../tools/dkds-source.cjs').file('src/core/data/model.js'),'utf8'),{window:win,structuredClone,console});
 const core=win.DKDSData,artifacts=core.createStore();
 const old=core.createTable({id:'previous-original-'+mode,name:'prior synthetic untouched',columns:[{key:'value',dtype:'float64',values:[17,-0,NaN]}]});
 artifacts.publish(old);const data=modules.get('measurementData'),oldBefore=artifacts.get(old.id);
 fixture.ctx.data={model:core,artifacts};
 let p=model.add(model.validate(model.initial()),'time');const page=p.pages.at(-1),routine=p.routines.find(r=>r.id===page.routineId);
 const dc=mixed?p.pages.find(x=>x.routineId===routine.id&&x.kind==='dc'):null;
 if(dc){dc.dc.preset='optimized';Object.assign(dc.dc.terminals.D.segments[0],{start:'0',stop:'0.1',step:'0.1'});}
 p.pages=p.pages.filter(x=>x.routineId!==routine.id||x.id===page.id||x.id===dc?.id);
 if(dc){const index=p.pages.findIndex(x=>x.id===page.id),item=p.pages.splice(index,1)[0];p.pages.unshift(item);}
 p.activeId=page.id;p.activeRoutineId=routine.id;
 routine.loops=partial?'1':'2';page.timing.mode='native-fixed';page.timing.integrationPreset='short';page.timing.cycles='1';page.timing.reference='GND';
 page.timing.segments=[{...page.timing.segments[0],durationS:'0.3',bias:{...page.timing.segments[0].bias,D:'0.1'}}];
 page.timing.events=[{...page.timing.events[0],terminal:'D',quantity:'Current',startS:'0.05',intervalS:'0.1',averageS:'0.08',points:'2'}];
 p=model.validate(p);const selectedPage=p.pages.find(x=>x.id===page.id);assert(policy.pageSpec(selectedPage),'actual saved time page shape');
 const project={id:'tab-paired-time-'+mode,projectId:'project-original-'+mode,history:{},title:'Synthetic existing native-fixed project'},foreign={id:'foreign-tab',projectId:'foreign',history:{}};
 let active=project,flow,control,bridge,publication,metadata,final,ledger,marker=false,rawRows=[],ranges=[],runArchive=null;
 const ledgers=new Map(),nativeRecords=[],nativeCalls=[];
 const bucket='dkts-device';
 fixture.ctx.project.current=()=>active;fixture.ctx.project.capture=()=>{active.pluginState={[OWNER]:{'ai-workflow':plain(ledgers.get(active))}};};
 fixture.ctx.state={create(initial){for(const t of [project,foreign])ledgers.set(t,plain(initial));return {get:()=>ledgers.get(active),patch:x=>Object.assign(ledgers.get(active),x),restore:x=>ledgers.set(active,plain(x))};}};
 fixture.ctx.commands={register(){}};fixture.ctx.events={emit(){}};fixture.ctx.capabilities.register=()=>{};
 const journal={async begin(meta){assert.equal(meta.ownerProjectId,project.projectId);metadata=plain(meta);},
  async append(p,r,from,rows){assert.equal(p,bucket);assert.equal(r,metadata.runId);assert.equal(from,rawRows.length);ranges.push({from,count:rows.length});rawRows.push(...plain(rows));},
  async finalize(p,r,value){assert.equal(value.totalRows,rawRows.length);final=plain(value);},
  async markArchived(p,r,artifactIds,receipt){assert.equal(p,bucket);assert.equal(r,metadata.runId);assert.equal(receipt.totalRows,rawRows.length);runArchive={...metadata,schema:'dkts.raw-acquisition-chunks.v1',cursor:rawRows.length,chunkCount:ranges.length,chunkRanges:plain(ranges),rows:plain(rawRows),final,archived:true,archivedAt:new Date().toISOString(),artifactIds:plain(artifactIds),receipt:plain(receipt),shutdown:final.shutdown,recoveryState:final.state};},
  async recover(p,r){assert.equal(p,bucket);assert.equal(r,metadata.runId);return plain(runArchive);}};
 const {createBatchPump}=require(path.join(dir,'acquisition-chunks.js'));
 const workspace=require(path.join(dir,'workspace-recovery.js')).attach(require(require('../tools/dkds-source.cjs').file('src/core/project/recovery-runtime.js'))),historyStore=workspace.create(workspace.memoryStorage());
 const snapshot=()=>workspace.snapshotWithWorkflow({state:p,artifactIds:artifacts.listMetadata().filter(x=>x.id.startsWith('dkts:kxci:')).map(x=>x.id),projectId:active.projectId},flow.recoveryJournal());
 const runtime=modules.get('measurementRuntime').createRuntime(fixture.ctx,{durableProjectId:()=>bucket,
  createAcquisitionPump:(meta,read)=>createBatchPump(journal,{...meta,ownerProjectId:project.projectId,requireReceipt:true},read),
  onPublished:entry=>{publication=entry;},onChange:update=>{
   if(update.event==='measurement-started')flow.recordStart(update);
   if(update.event==='measurement-finished')flow.recordFinish(update);
   if(update.event==='measurement-data-restored')flow.recordRestore(update);
  }});
 const pluginSource=fs.readFileSync(path.join(dir,'plugin.js'),'utf8'),beginHistory=pluginSource.indexOf('  async function persistPairedHistory('),endHistory=pluginSource.indexOf('  function pairedPublication(',beginHistory);
 const persistHistory=new Function('ctx','recovery','recoveryModule','recoverySnapshot','owner','recoveryLog',`let recoveryReady=true,hotRecoveryWrites=0;${pluginSource.slice(beginHistory,endHistory)};return persistPairedHistory;`)(fixture.ctx,historyStore,workspace,snapshot,()=>active,e=>{throw e;});
 flow=modules.get('aiWorkflow').create(fixture.ctx,{model,runtime,state:()=>p,editRevision:()=>0,standingSerial:()=> '1498377',pairedControlEnabled:true,
  requireDurablePublication:true,durablePublicationReady:()=>true,pairedSmuTimePolicy:policy,get supportsSmuTimeSystem(){return marker;},persistPairedHistory:persistHistory,
  markPairedArchiveAcknowledged:proof=>{nativeCalls.push({kind:'local-marker',proof:plain(proof)});return true;}});
 const native={approve:async proof=>{nativeCalls.push({kind:'approve',proof:plain(proof)});return {leaseToken:tok(101),selectionToken:tok(102)};},
  claimStart:async proof=>{nativeCalls.push({kind:'claimStart',proof:plain(proof)});return {commitToken:tok(103),runToken:tok(104)};},
  claimStop:async proof=>{nativeCalls.push({kind:'claimStop',proof:plain(proof)});return true;},
  record:async row=>{nativeRecords.push(plain(row));return true;},complete:async()=>true,revokeLocal:async()=>true};
 const makeBridge=flag=>modules.get('pairedRoutineBridge').createBridge({enabled:true,session:tok(flag?100:99),native,supportsSmuTimeSystem:flag,cryptoImpl:webcrypto,createControl:authority=>(control=flow.createPairedRoutineControl(authority))});
 try{
  await runtime.connectAndInspect({host:'fixture.in-memory.invalid',port:1225,expectedSerial:'1498377'});
  const prep=runtime.prepareRoutine(p.pages.filter(x=>x.routineId===routine.id),routine.loops),stage=prep.compiled?.stages?.[0];
  assert.equal(prep.canExecute,true,prep.reason);assert.equal(stage.compiled.commandMode,'KXCI-SYSTEM-ME1');
  assert.equal(stage.compiled.stopCapability,undefined);
  assert.equal(policy.compiledFixedTime(selectedPage,prep.input.stages[0],stage),true,'actual saved compiler admission');
  if(mode==='unsupported'){
   for(const change of [x=>x.input.timeProgram.events=[],x=>x.input.rpmRoutes=[{pmu:'PMU1-1'}],x=>x.input.timeList={},x=>x.input.retentionPlan={},x=>x.compiled.system.stopCapability={},x=>x.compiled.system.rpmRoutes=[{}],x=>x.compiled.requiresInterlock=true,x=>x.compiled.stopCapability={},x=>x.compiled.system.timing={...x.compiled.system.timing,count:3},x=>x.compiled.system.signals[0].name='I2',x=>x.scope.savedColumns=['timeS','gateCurrentA']]){
    const e=plain(prep.input.stages[0]),s=plain(stage);change({input:e.input,compiled:s.compiled,scope:e.scope});
    assert.equal(policy.compiledFixedTime(selectedPage,e,s),false);
   }
   for(const change of [x=>x.timing.events.push({...x.timing.events[0],quantity:'Voltage'}),x=>x.timing.mode='native-list',x=>x.timing.mode='smu-timed',x=>x.template='smu-list-pulse',x=>x.terminals[0].resource='PMU1-1',x=>x.stress={}]){
    const next=plain(selectedPage);change(next);assert.equal(policy.pageSpec(next),null);
   }
  }
  for(const value of [undefined,false,'true',true]){
   // Even when the classifier's trusted boolean is true, an old bridge's
   // absent/false marker must independently refuse a new token before IPC.
   marker=value;bridge=makeBridge(false);
   await assert.rejects(bridge.deliver({kind:'open',ticket:tok(201)}),/unavailable/);assert(!nativeCalls.some(x=>x.kind==='approve'));assert(!fixture.commands.some(c=>c.command==='ME1\0'));
   await bridge.dispose({nativeClosed:true});bridge=null;
  }
  if(mode==='unsupported')return;
  marker=true;bridge=makeBridge(true);
  const chosen=await bridge.deliver({kind:'open',ticket:tok(202)});assert.deepEqual(plain(chosen.steps),mixed?['smu-time-system','dc-system']:['smu-time-system']);assert.equal(chosen.loopCount,Number(routine.loops));
  const req={requestId:tok(301),selectionToken:chosen.selectionToken},started=await bridge.deliver({kind:'start',ticket:tok(203),leaseToken:tok(101),...req});
  assert.equal(started.runToken,tok(104));
  const id='dkts-routine-paired-'+tok(104);assert.equal(runtime.status().runId,id);
  if(partial){
   await Promise.race([entered,new Promise((_,reject)=>setTimeout(()=>reject(Error('synthetic time RD not reached')),2500).unref())]);
   if(mode==='owner') {active=foreign;flow.observePairedOwner();assert.equal(runtime.status().activeProjectRun,false);}
   else{const stop=await bridge.deliver({kind:'stop',ticket:tok(204),leaseToken:tok(101),requestId:tok(302),runToken:started.runToken});assert.equal(stop.stopRequested,true);}
   release();
  }
  const done=await runtime.waitForCompletion();await control.waitDurable();assert.equal(done.run.state,partial?'stopped':'completed',done.run.error);
  assert.equal(done.run.shutdown,'commands-sent');assert.equal(done.rows,partial?1:mixed?8:4);assert.equal(done.journalError,'');
  if(mode==='owner'){
   assert.equal(done.publicationDeferred,true);assert.equal(artifacts.listMetadata().length,1);assert.equal(ledgers.get(foreign).runs.length,0);
   runtime.flushPendingResults();assert.equal(artifacts.listMetadata().length,1);
   active=project;flow.flush();runtime.flushPendingResults();assert.equal(ledgers.get(project).runs.length,1);
  }
  assert.ok(publication);assert.equal(publication.result.runId,id);assert.equal(rawRows.length,done.rows);
  assert.ok(rawRows.every(r=>r.source=== (partial?'4200A-KXCI-RD':'4200A-KXCI-DO')));
  assert.deepEqual(rawRows.map(r=>r.timeS),partial?[.05]:mixed?[.05,.17,.05,.17,.05,.17,.05,.17]:[.05,.17,.05,.17]);
  const origin=workspace.owner(fixture.ctx.project),receipt=await workspace.persist({ctx:fixture.ctx,recovery:historyStore,journal,bucket,origin,
   result:publication.result,kind:publication.kind,published:publication.published,snapshot});
  assert.equal(flow.publicationSettled({runId:id,projectId:project.projectId,rows:done.rows,artifactIds:receipt.artifactIds}),true);
  await control.waitDurable();assert(nativeRecords.some(x=>x.receipt.archive==='archived'));assert.equal(nativeCalls.filter(x=>x.kind==='claimStart').length,1);
  if(mode!=='owner'){const replay=await control.start(req);assert.equal(replay.runToken,started.runToken);assert.equal(replay.archive,'archived');}
  assert.equal(nativeCalls.filter(x=>x.kind==='claimStart').length,1);assert.equal(fixture.commands.filter(x=>x.command==='ME1\0').length,partial?1:mixed?4:2);
  assert(!fixture.commands.some(x=>/^TI|^EX DKTS|^RP |^:PMU/.test(x.command)),'ordinary direct SMU system only');
  if(partial){const cmds=fixture.commands.map(x=>x.command),i=cmds.lastIndexOf("RD 'CH1T',2\0");assert.equal(cmds[i+1],'ME4\0');assert(cmds.indexOf('ZE\0',i)>i);}
  assert(data.sameAppendArtifact(oldBefore,artifacts.get(old.id)),'untouched earlier raw table');
  const {createOriginalArchiveVerifier}=require(path.join(dir,'paired-archive-recovery.js')),parser=modules.get('dkts-kxci-measurement').parseSystemValues;
  const verify=createOriginalArchiveVerifier({ctx:fixture.ctx,journal,bucket,data,recovery:workspace,timePolicy:policy,parseSystemValues:parser,cryptoImpl:webcrypto});
  const owner=()=>({...workspace.owner(fixture.ctx.project),stillCurrent:()=>active===project});
  const proof=await verify({runId:id},owner());assert.ok(proof,'actual original fixed-time raw and DataStore verifier');assert.equal(proof.rows,done.rows);assert.equal(proof.artifactCount,partial?1:mixed?4:2);
  const correct=plain(runArchive);
  for(const tamper of [x=>x.final.stageResults[0].settings.timing.mode='smu-timed',x=>x.scope.stageScopes[0].settings.timing.mode='native-list',x=>x.rows[0].source='4200A-KXCI-TI',x=>x.rows[0].rawKxciResponses.I1='N9E-9',x=>x.final.stageResults[0].savedColumns=['timeS','gateCurrentA'],x=>x.rows[0].point=2]){
   runArchive=plain(correct);tamper(runArchive);assert.equal(await verify({runId:id},owner()),null);
  }
  runArchive=correct;assert.deepEqual(await verify({runId:id},owner()),proof);active=foreign;assert.equal(await verify({runId:id},owner()),null);active=project;
  const disk=await historyStore.loadDeferred();assert.equal(disk.projectId,project.projectId);assert.equal(workspace.splitWorkflowSnapshot(disk).workflow.runs[0].id,id);
  if(process.env.DKTS_SYNTHETIC_TIME_PROOF_OUT&&mode!=='owner'){
   const f=path.join(process.env.DKTS_SYNTHETIC_TIME_PROOF_OUT,'native-fixed-'+mode+'.json');fs.writeFileSync(f,JSON.stringify({project:p,prepared:{setup:stage.compiled.system.setup,reads:stage.compiled.system.reads,rdNames:stage.compiled.system.rdNames,cleanup:stage.compiled.system.cleanup,count:stage.compiled.system.count,cycles:stage.compiled.system.cycles,input:prep.input.stages[0].input,scope:prep.input.stages[0].scope},commands:fixture.commands.map(c=>c.command),rawArchive:runArchive,publication:publication.result,proof},null,2)+'\n');
  }
 }finally{release();if(bridge)await bridge.dispose().catch(()=>{});await runtime.dispose();}
}
for(const kind of ['complete','stop','owner','unsupported','mixed'])test('paired fixed-time actual saved System Mode '+kind,async()=>pairedFixedTimeCase(kind));

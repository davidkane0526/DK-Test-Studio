'use strict';
// Hardware-in-the-loop bench for the DKTS native plugin.
// Runs the real measurement runtime (same modules the app loads) against a
// 4200A reached through a TCP relay, e.g. on a rooted tablet:
//   busybox nc -lk -s 127.0.0.1 -p 11225 -e busybox nc <4200A-IP> 1225
//   adb forward tcp:11225 tcp:11225
// Usage: node tools/bench-kxci.cjs [scenario-name-substring ...]
// Every scenario applies real instrument output. Keep the DUT open or safe.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),net=require('node:net');
const dir=path.resolve(__dirname,'../integrations/dkds-native');
const OWNER='com.dkts.keithley-4200';
const HOST=process.env.BENCH_HOST||'127.0.0.1',PORT=Number(process.env.BENCH_PORT||11225);
const SERIAL=process.env.BENCH_SERIAL||'1498377';
const RPM_LINKS=JSON.parse(process.env.BENCH_RPM_LINKS||'{"PMU1-1":"SMU2","PMU1-2":"SMU1"}');

function loadModules(){
 const modules=new Map(),window={DKTSHardwareCapabilities:null};
 window.DKDSPluginModules={
  define:(id,name,value)=>{if(id!==OWNER)throw Error('owner');modules.set(name,value);},
  require:(id,name)=>{if(!modules.has(name))throw Error('missing module '+name);return modules.get(name);}
 };
 const sandbox={window,atob,btoa,console,setTimeout,clearTimeout,Date,Math,Promise,Object,Array,Number,String,RegExp,Error,RangeError,Map,Set,Symbol};
 for(const file of ['hardware-capabilities.js','kxci-protocol.js','identity-core.js','measurement-plan.js',
  'kxci-measurement.js','model.js','measurement-data.js','measurement-runtime.js','ai-workflow.js'])
  vm.runInNewContext(fs.readFileSync(path.join(dir,file),'utf8'),sandbox,{filename:file});
 return modules;
}

function tcpCapability(log){
 const sessions=new Map();let next=1;
 const exchange=(s,payload)=>new Promise((resolve,reject)=>{
  const command=Buffer.from(payload.base64||'','base64');
  const timeout=Number(payload.readTimeoutMs||5000);
  let timer=null;
  const done=(err,frame)=>{clearTimeout(timer);s.waiter=null;err?reject(err):resolve({base64:frame.toString('base64')});};
  s.waiter=()=>{const i=s.buffer.indexOf(0);if(i<0)return;const frame=s.buffer.subarray(0,i+1);s.buffer=s.buffer.subarray(i+1);
   log.push({command:command.toString('latin1').replace(/\0$/,''),response:frame.toString('latin1').replace(/\0$/,'')});done(null,frame);};
  timer=setTimeout(()=>{log.push({command:command.toString('latin1').replace(/\0$/,''),error:'timeout'});done(Error('KXCI read timeout'));},timeout);
  s.socket.write(command);s.waiter();
 });
 return {
  get:id=>id==='network.tcp'?{id,kind:'network.transport',methods:['open','exchange','close']}:null,
  async invoke(id,method,payload={}){
   if(id!=='network.tcp')throw Error('unsupported capability '+id);
   if(method==='open')return new Promise((resolve,reject)=>{
    const socket=net.connect(PORT,HOST);const sessionId='bench-'+(next++);
    const s={socket,buffer:Buffer.alloc(0),waiter:null};
    socket.on('data',d=>{s.buffer=Buffer.concat([s.buffer,d]);s.waiter?.();});
    socket.once('error',reject);
    socket.once('connect',()=>{sessions.set(sessionId,s);resolve({sessionId,localAddress:'127.0.0.1',remoteAddress:HOST,remotePort:PORT,interfaceName:'bench-relay',routeStrategy:'relay'});});
   });
   const s=sessions.get(payload.sessionId);
   if(method==='close'){if(s){s.socket.destroy();sessions.delete(payload.sessionId);}return true;}
   if(method==='exchange'){if(!s)throw Error('closed');return exchange(s,payload);}
   throw Error('unsupported method '+method);
  }
 };
}

async function main(){
 const modules=loadModules(),model=modules.get('model'),protocol=modules.get('dkts-kxci');
 const scenarios=require('./bench-scenarios.cjs')(model);
 const filters=process.argv.slice(2);
 const selected=scenarios.filter(s=>!filters.length||filters.some(f=>s.name.includes(f)));
 const results=[];
 for(const scenario of selected){
  const log=[];
  const ctx={ui:{dom:{timeout(fn,ms){const id=setTimeout(fn,ms);return()=>clearTimeout(id);}}},
   modules:{require:name=>modules.get(name)},capabilities:tcpCapability(log)};
  const runtime=modules.get('measurementRuntime').createRuntime(ctx,{getSmuIntegration:()=>'medium'});
  const row={name:scenario.name};const t0=Date.now();
  try{
   const scan=await runtime.connectAndInspect({host:HOST,port:PORT,expectedSerial:SERIAL});
   if(scan.inventoryError)throw Error('inventory: '+scan.inventoryError);
   const inv=scan.inventory,ports=protocol.portCatalog(inv).filter(p=>p.hasRpm);
   runtime.setTopologyProfile(protocol.confirmTopology(inv,SERIAL,ports.map(p=>({pmu:p.id,smu:RPM_LINKS[p.id]||'None'}))));
   const page=scenario.page();
   const prep=runtime.prepare(page);
   row.prepare=prep.canExecute?'ok':prep.reason;
   if(!prep.canExecute){row.state='blocked';}
   else{
    runtime.start(page,true);
    // Optional mid-run stop exercises the abort and shutdown path.
    const stopTimer=scenario.stopAfterMs?setTimeout(()=>{row.stopRequestedAt=((Date.now()-t0)/1000).toFixed(1);runtime.stop();},scenario.stopAfterMs):null;
    const done=await runtime.waitForCompletion();
    clearTimeout(stopTimer);
    row.state=done.run.state;row.shutdown=done.run.shutdown;row.rows=done.rows??done.run.totalRows;row.points=done.run.totalPoints;row.error=done.run.error||'';
   }
  }catch(e){row.state='exception';row.error=String(e.message||e);}
  finally{try{await runtime.dispose();}catch(e){row.disposeError=String(e.message||e);}}
  row.seconds=((Date.now()-t0)/1000).toFixed(1);
  row.errors=log.filter(x=>x.error||/ERROR|\(-\d{3}\)/i.test(x.response||'')).slice(0,6);
  row.tail=log.slice(-4);
  results.push(row);
  console.log(JSON.stringify(row));
  fs.mkdirSync(path.resolve(__dirname,'../dist/bench'),{recursive:true});
  fs.writeFileSync(path.resolve(__dirname,'../dist/bench',scenario.name.replace(/[^\w.-]+/g,'_')+'.json'),JSON.stringify({row,log},null,1));
 }
 // A requested mid-run stop is expected to end in 'stopped'.
 const bad=results.filter(r=>!['completed','blocked'].includes(r.state)&&!(r.stopRequestedAt&&r.state==='stopped'));
 console.log(`SUMMARY ${results.length} run, ${results.filter(r=>r.state==='completed').length} completed, ${results.filter(r=>r.state==='blocked').length} blocked, ${bad.length} failed`);
}
main().catch(e=>{console.error(e);process.exit(1);});

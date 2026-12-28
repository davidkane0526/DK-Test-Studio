'use strict';
// Real separate-process IPC for the synthetic-only Rust fixture. The binary is
// separately compiled from the held native ledger, durable journal and broker;
// never use a caller-supplied project binary or real device. Not package code.
const {spawn}=require('node:child_process'),{createInterface}=require('node:readline');
const fs=require('node:fs'),path=require('node:path');
const allowed=new Set(['controllerOpen','controllerStart','controllerStop','controllerStatus','controllerRevoke','controllerSummary','controllerExit','approve','claimStart','claimStop','record','complete']);
const token=v=>typeof v==='string'&&/^[0-9a-f]{32}$/.test(v)&&!/^0+$/.test(v);
async function startNativeFixture(){
 const configured=process.env.DKTS_PAIRED_NATIVE_FIXTURE;
 if(!configured)throw Error('The fixed isolated native proof binary is required.');
 const exe=fs.realpathSync(configured);
 // This proof must point into its dedicated synthetic native build directory,
 // never PATH, a production app, an arbitrary user binary or instrument host.
 const root=fs.realpathSync(process.env.DKTS_PAIRED_NATIVE_FIXTURE_ROOT||path.dirname(path.dirname(path.dirname(exe))));
 if(!exe.startsWith(root+path.sep)||path.basename(exe)!=='paired-run-stdio-proof'&&path.basename(exe)!=='paired-run-stdio-proof.exe'||
    !/paired-run-control-candidate-20261228|dkds-run-control-(?:stdio|journal)-harness/.test(root))throw Error('Wrong synthetic native fixture binary.');
 const st=fs.statSync(exe);if(!st.isFile()||st.size<100000)throw Error('Invalid isolated native proof binary.');
 const child=spawn(exe,[],{stdio:['pipe','pipe','pipe'],windowsHide:true,cwd:path.dirname(exe),shell:false,env:Object.fromEntries(['PATH','TMPDIR','TEMP','TMP','SystemRoot','WINDIR'].filter(k=>process.env[k]).map(k=>[k,process.env[k]]))});
 const lines=createInterface({input:child.stdout,crlfDelay:Infinity});
 let serial=0,closed=false,hello=null,stderr='',resolveHello,rejectHello;
 const pending=new Map();
 const started=new Promise((a,b)=>{resolveHello=a;rejectHello=b;});
 function fail(error){
  if(closed)return;closed=true;rejectHello(error);for(const row of pending.values()){clearTimeout(row.timer);row.reject(error);}pending.clear();
 }
 child.stderr.on('data',chunk=>{stderr=(stderr+chunk.toString('utf8')).slice(-4096);});
 child.on('error',fail);child.on('exit',(code,signal)=>fail(Error('Synthetic native process exited '+String(code??signal))));
 lines.on('line',line=>{
  if(line.length>131072){fail(Error('Oversized isolated native response'));return;}
  let value;try{value=JSON.parse(line);}catch{fail(Error('Invalid isolated native response'));return;}
  if(hello===null){
   if(!value||value.hello!==true||!token(value.session)||Object.keys(value).some(k=>!['hello','session'].includes(k))){fail(Error('Wrong isolated native hello'));return;}
   hello=value;resolveHello(value);return;
  }
  const wait=pending.get(value?.id);
  if(!wait||typeof value.ok!=='boolean'||!Object.hasOwn(value,'value')||Object.keys(value).some(k=>!['id','ok','value'].includes(k))){fail(Error('Wrong isolated native receipt'));return;}
  pending.delete(value.id);clearTimeout(wait.timer);
  if(value.ok)wait.resolve(value.value);else wait.reject(Error('Scoped native action rejected.'));
 });
 const helloTimer=setTimeout(()=>fail(Error('Native fixture readiness timeout')),10000);
 try{await started;}catch(error){child.kill();throw error;}finally{clearTimeout(helloTimer);}
 function request(action,payload={}){
  if(closed||!allowed.has(action)||!payload||typeof payload!=='object'||Array.isArray(payload))return Promise.reject(Error('Invalid isolated native action.'));
  const id=++serial,line=JSON.stringify({id,action,payload});
  if(line.length>131072)return Promise.reject(Error('Oversized fixture action'));
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{pending.delete(id);reject(Error('Synthetic native response timeout: '+action));},10000);
   pending.set(id,{resolve,reject,timer});
   child.stdin.write(line+'\n',error=>{if(error){pending.delete(id);clearTimeout(timer);reject(error);}});
  });
 }
 const native=Object.freeze(Object.fromEntries(['approve','claimStart','claimStop','record','complete'].map(op=>[op,p=>request(op,p)])));
 return Object.freeze({session:hello.session,native,request,
  async stop(){let summary=null;try{if(!closed)summary=await request('controllerExit',{});}finally{child.stdin.end();if(!closed){await Promise.race([new Promise(r=>child.once('exit',r)),new Promise(r=>setTimeout(r,300))]);}if(!closed)child.kill();}return summary;},
  dispose(){if(!closed)child.kill();},
  stderr:()=>stderr
 });
}
module.exports={startNativeFixture};

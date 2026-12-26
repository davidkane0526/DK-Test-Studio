'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../integrations/dkds-native/plugin-update.js'),'utf8');
const ID='com.dkts.keithley-4200';
function start({ready=true,idle=true,cancel=false,fault=false,beforeCheck,beforeInstall}={}){
 const calls=[],status=[];
 const native={
  async check(){
   calls.push(['check']);
   if(beforeCheck)await beforeCheck();
   if(fault)throw Error('native signature invalid');
   return {id:ID,version:'0.8.260',sha256:'a'.repeat(64),pendingVersion:''};
  },
  async install(info){
   calls.push(['install',Object.keys(info),info.version]);
   assert.equal(info.sha256,'a'.repeat(64));if(beforeInstall)await beforeInstall();
   return cancel?{cancelled:true}:{pendingVersion:'0.8.260',requiresRestart:true,installationKind:'override'};
  }
 };
 let attach;
 vm.runInNewContext(src,{window:{DKDSPluginModules:{define:(_,name,m)=>{attach=m.attach;}}},fetch:()=>{throw Error('legacy browser network must be unreachable on official Tauri');}});
 const app={manifest:{id:ID,version:'0.8.259',apiVersion:'1.19.0'},recoveryCapabilities:{deferred:ready},
  measurementRuntime:{status:()=>({shutdownUnknown:false})}};
 const ctx={packages:{newerVersion:(a,b)=>Number(a.split('.').at(-1))>Number(b.split('.').at(-1)),officialDktsUpdate:native},
  project:ready?{withRestoredIdentity(){}}:{},status:{set:txt=>status.push(txt)},
  ui:{settings:{define:()=>({get:()=>'',set:v=>calls.push(['pref',v.pending||''])})},dialogs:{
   show:()=>{throw Error('A duplicate renderer confirmation was invoked');},alert:async()=>{}
  }}};
 attach({ctx,app,late:{tr:(_,en)=>en,instrumentIdle:()=>idle},ws:{}});
 return {app,calls,status};
}
test('actual plugin uses signed native next-start install only after the user invokes it',async()=>{
 const f=start();
 await f.app.checkPluginUpdate({manual:false});
 assert.deepEqual(f.calls,[['check']]);
 await f.app.checkPluginUpdate({manual:true});
 assert.deepEqual(f.calls,[['check'],['check'],['install',['version','sha256'],'0.8.260'],['pref','0.8.260']]);
});
test('no legacy downgrade on unavailable atomic recovery, failed signature or cancel; a measurement does not block the approved install',async()=>{
 const missing=start({ready:false});await missing.app.checkPluginUpdate({manual:true});
 assert.equal(missing.calls.length,0);assert.match(missing.status.at(-1),/signed recovery channel/);
 const invalid=start({fault:true});await invalid.app.checkPluginUpdate({manual:true});
 assert.deepEqual(invalid.calls,[['check']]);assert.match(invalid.status.at(-1),/native signature invalid/);
 const cancelled=start({cancel:true});await cancelled.app.checkPluginUpdate({manual:true});
 assert.deepEqual(cancelled.calls.map(x=>x[0]),['check','install']);
 const busy=start({idle:false});await busy.app.checkPluginUpdate({manual:true});
 assert.deepEqual(busy.calls.map(x=>x[0]),['check','install','pref']);
 await assert.rejects(start().app.installPluginForAutomation({packageBase64:'signed?'},'test'),/Only signed official/);
});

function barrier(){
 let enter,release;const entered=new Promise(r=>{enter=r;}),pending=new Promise(r=>{release=r;});
 return {entered,release,pause:()=>{enter();return pending;}};
}
test('two automatic checks share one signed read and never offer installation',async()=>{
 const g=barrier(),f=start({beforeCheck:g.pause});
 const first=f.app.checkPluginUpdate();await g.entered;const second=f.app.checkPluginUpdate();
 g.release();await Promise.all([first,second]);
 assert.deepEqual(f.calls,[['check']]);
});
test('manual clicks during the automatic signed read request one native decision and do not replay a cancel',async()=>{
 const g=barrier(),approval=barrier(),f=start({beforeCheck:g.pause,beforeInstall:approval.pause,cancel:true});
 const background=f.app.checkPluginUpdate();await g.entered;
 const a=f.app.checkPluginUpdate({manual:true}),b=f.app.checkPluginUpdate({manual:true});
 let completed=false;a.then(()=>{completed=true;});await Promise.resolve();
 assert.equal(completed,false,'manual caller must wait for the joined check');assert.deepEqual(f.calls,[['check']]);
 g.release();await approval.entered;
 const whileOpen=f.app.checkPluginUpdate({manual:true});
 assert.deepEqual(f.calls,[['check'],['install',['version','sha256'],'0.8.260']]);
 approval.release();await Promise.all([background,a,b,whileOpen]);await Promise.resolve();
 assert.deepEqual(f.calls,[['check'],['install',['version','sha256'],'0.8.260']],'cancel must not stage, remember an update or replay a queued click');
});
test('promoted check may stage once only after native acceptance, and failed signature never prompts',async()=>{
 for(const fault of [false,true]){
  const g=barrier(),f=start({beforeCheck:g.pause,fault});
  const background=f.app.checkPluginUpdate();await g.entered;
  const a=f.app.checkPluginUpdate({manual:true}),b=f.app.checkPluginUpdate({manual:true});
  g.release();await Promise.all([background,a,b]);
  if(fault){assert.deepEqual(f.calls,[['check']]);assert.match(f.status.at(-1),/native signature invalid/);}
  else assert.deepEqual(f.calls,[['check'],['install',['version','sha256'],'0.8.260'],['pref','0.8.260']]);
 }
});

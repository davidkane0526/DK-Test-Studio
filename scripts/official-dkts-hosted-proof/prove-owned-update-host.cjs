'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {spawn,spawnSync}=require('node:child_process');
const App='studio.dk.test.tauripreview';
const {verify:verifyBuild}=require('./seal-hosted-build.cjs');
const {recordState,rendererState,nativeState}=require('./startup-trace-contract.cjs');
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
async function wait(step,label,ms=30000){
 const end=Date.now()+ms;
 while(Date.now()<end){const v=await step();if(v)return v;await sleep(100);}
 throw Error(label+' timed out');
}
function native(host,script,action,rect){
 const args=['-NoProfile','-File',script,'-OwnerPid',String(host.pid),'-Action',action];
 if(rect)for(const k of ['X','Y','Width','Height','Scale'])args.push('-'+k,String(rect[k]));
 const p=spawnSync('pwsh',args,{timeout:22000,encoding:'utf8'});
 if(p.status!==0)throw Error('Owned native input '+action+' failed');
}
function client(host,dir){
 let sequence=0;
 return async(operation,control)=>{
  if(host.exitCode!==null||++sequence>500)throw Error('Owned host exited or mailbox limit');
  const req=path.join(dir,'req-'+sequence+'.json'),res=path.join(dir,'res-'+sequence+'.json');
  fs.writeFileSync(req+'.new',JSON.stringify(control?{operation,control}:{operation}),{flag:'wx'});
  fs.renameSync(req+'.new',req);
  const body=await wait(()=>{
   if(host.exitCode!==null)throw Error('Owned host exited');
   let fd;
   try{fd=fs.openSync(res,'r');}catch(e){if(e.code==='ENOENT')return null;throw Error('Cannot read owned reply');}
   try{const b=Buffer.alloc(4225),n=fs.readSync(fd,b,0,b.length,0);if(n<1||n>=b.length)throw Error('Native reply invalid');return JSON.parse(b.subarray(0,n));}
   finally{fs.closeSync(fd);fs.unlinkSync(res);}
  },'Owned native reply',15000);
  if(body.pid!==host.pid||body.sequence!==sequence)throw Error('Native witness identity mismatch');
  if(body.error==='not-attested'||body.error==='wrong-source')return null;
  if(body.error==='owner-replaced')throw Error('Native witness owner-replaced');
  if(body.error)throw Error('Native witness refused an operation');
  return body.value;
 };
}
async function stop(host){
 if(!host||host.exitCode!==null)return;
 // Only a process spawned in this run; do not list or terminate other app processes.
 const result=spawnSync('taskkill.exe',['/PID',String(host.pid),'/T','/F'],{timeout:8000,stdio:'ignore'});
 if(result.status!==0&&host.exitCode===null)throw Error('Could not safely stop disposable host');
 await wait(()=>host.exitCode!==null,'Disposable host exit',8000);
}
async function main(){
 if(process.platform!=='win32'||process.env.GITHUB_ACTIONS!=='true'||process.env.RUNNER_ENVIRONMENT!=='github-hosted'||process.argv.length!==5||!['valid','tamper','stale'].includes(process.argv[4]))throw Error('Hosted Windows proof only');
 const ownerMode=process.env.DKDS_PROOF_OWNER;
 if(!['production','experimental'].includes(ownerMode))throw Error('Expected exact hosted proof owner mode');
 const runner=fs.realpathSync(process.env.RUNNER_TEMP),root=fs.realpathSync(process.argv[2]),exe=fs.realpathSync(process.argv[3]);
 if(path.dirname(root).toLowerCase()!==runner.toLowerCase()||!/^dkts-official-proof-[a-f0-9]{32}$/i.test(path.basename(root))||
 !exe.toLowerCase().startsWith(runner.toLowerCase()+path.sep)||path.basename(exe)!=='dkds-tauri-desktop.exe')throw Error('Expected fixture paths beneath runner temp');
 verifyBuild(root,fs.realpathSync('.'),process.argv[4],exe);
 const fresh=(n)=>{const dir=path.join(root,n);fs.mkdirSync(dir);return dir;};
 const local=fresh('local'),roam=fresh('roam'),wv=fresh('wv2'),trace=fresh('trace');
 const record=path.join(local,App,'official-dkts-plugin-v1','selected.json');
 const script=path.join(root,'official-dkts-proof-native-input.ps1');
 let host,call,failed=false,phase='launch',diagnostics=new Set();
 const recordStates={};let firstHostMarks=[],firstHostRenderer=null;
 function launch(){
  const slot=path.join(root,'mailbox');fs.mkdirSync(slot);
  host=spawn(exe,ownerMode==='production'?['--diagnose-startup']:['--experimental-lan-current-project','--experimental-lan-committed-mirror','--experimental-lan-project-index','--diagnose-startup'],{stdio:['ignore','pipe','pipe'],windowsHide:false,env:{...process.env,
   APPDATA:roam,LOCALAPPDATA:local,WEBVIEW2_USER_DATA_FOLDER:wv,DKDS_FIXTURE_NATIVE_MAILBOX:slot,TMP:trace,TEMP:trace,
   WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:''}});
  diagnostics=new Set();
  const flags=[['setup-failed','error encountered during setup'],['scope-refused','hosted native witness scope refused'],['profile-refused','actual native application storage outside fixture profile'],['missing-main','missing native fixture main'],['panic','panicked at']];
  for(const stream of [host.stdout,host.stderr]){let tail='';stream.on('data',chunk=>{tail=(tail+String(chunk)).slice(-4096).toLowerCase();for(const [flag,match] of flags)if(tail.includes(match))diagnostics.add(flag);});}
  host.on('error',()=>diagnostics.add('spawn-error'));
  call=client(host,slot);
 }
 const marker=()=>{if(!host?.pid)return '';const o=path.join(trace,'dkds-startup-'+host.pid+'.tsv');try{return fs.readFileSync(o,'utf8')}catch(e){if(e.code==='ENOENT')return '';throw e;}};
 async function startHost(restart=false){const prefix=restart?'restart-':'';phase=prefix+'native-startup';launch();await wait(()=>{if(host.exitCode!==null||host.signalCode!==null||diagnostics.has('spawn-error'))throw Error('Owned host exited before native startup');const t=marker();return t.includes('tauri-builder-returned')&&t.includes('fixture-official-mailbox-ready')&&t.includes('native-project-owner-observer-installed')&&t.includes('native-project-owner-document-attested')&&t.includes('native-project-mirror-bootstrap-registered')},'Owned native startup',75000);phase=prefix+'manager';await manager();phase=prefix+'version';}
 async function rendered(){try{return rendererState(await call('startup-state'));}catch{return null;}}
 async function click(control){
  let loc;
  if(control==='update'&&await call('prepare-update')!==true)throw Error('Could not prepare fixed update receipt');
  // The manager can still settle layout after opening. Do not click until
  // two native-attested fresh samples match; no input retry on any failure.
  try{loc=await wait(async()=>{
   const first=await call('geometry',control);
   if(!['update','top'].includes(control)||!first)return first;
   await sleep(120);const again=await call('geometry',control);
   return again&&!['X','Y','Width','Height'].some(k=>Math.abs(first[k]-again[k])>1)&&first.Scale===again.Scale?again:null;
  },'Native control '+control,12000);}
  catch(e){if(control==='update'){try{const state=await call('update-state');if(['no-card','generic','missing','ambiguous','disabled','hidden','offscreen','hittable','covered'].includes(state))console.error('Owned update control state: '+state);}catch{}}throw e;}
  native(host,script,'Click',loc);
  if(control==='update'){
   await sleep(120);const state=await call('update-action-state');
   if(['probe-missing','no-pointer','pointer-target-no-click','pointer-other','trusted-other','native-capability-missing','recovery-capability-missing','check-failed','install-failed','up-to-date','checking','verifying','measurement-active','native-present-other'].includes(state))console.log('Owned update action receipt: '+state);
  }
 }
 async function manager(){await wait(()=>call('ready'),'Actual DKTS Core ready',90000);await click('manage');await click('manager');}
 async function version(want){await wait(async()=>await call('version')===want,'Actual plugin manager version '+want,15000);}
 async function approval(action){
  await click('update');
  native(host,script,action);
 }
 try{
  await startHost();await version('0.8.259');
  phase='update';
  if(process.argv[4]==='stale'){
   await click('update');
   await wait(()=>marker().includes('fixture-official-dkts-hold'),'Fixture reached archive hold');
   assert.equal(await call('reload'),true,'Owned native COM refused expected one-time reload');
   await wait(async()=>{
    try{await call('ready');return false;}
    catch(e){return e.message==='Native witness owner-replaced';}
   },'Native attested generation changed before release',7000);
   fs.writeFileSync(path.join(root,'release-stale'),'ready',{flag:'wx'});
   await wait(()=>marker().includes('fixture-official-dkts-stale-rejected'),'Native original generation rejected after archive await');
   native(host,script,'AssertNoShare');
   assert.ok(!fs.existsSync(record),'Stale positive archive wrote durable selection');
   console.log('PASS native document generation change rejects original valid archive request before consent/persistence');
   return;
  }
  if(process.argv[4]==='tamper'){
   await click('update');
   await wait(()=>marker().includes('fixture-official-dkts-archive-rejected'),'Native exact archive digest rejection');
   await wait(()=>!marker().includes('fixture-official-dkts-persisted'),'No native persistence');
   native(host,script,'AssertNoShare');
   assert.ok(!fs.existsSync(record),'Tampered archive wrote durable selection');
   console.log('PASS tampered archive failed before native consent or persistence');
   return;
  }
  phase='approval';
  await approval('CancelShare');
  await wait(()=>marker().includes('fixture-official-dkts-cancelled'),'Native cancellation receipt');
  assert.ok(!fs.existsSync(record),'Cancel unexpectedly wrote verified selection');
  await approval('ConfirmShare');
  await wait(()=>marker().includes('fixture-official-dkts-persisted'),'Native accepted persistence receipt');
  recordStates.afterPersist=recordState(record);
  await version('0.8.259');
  phase='restart-stop';
  firstHostMarks=nativeState(marker());firstHostRenderer=await rendered();
  recordStates.beforeStop=recordState(record);
  await stop(host);
  recordStates.afterStop=recordState(record);
  fs.rmSync(path.join(root,'mailbox'),{recursive:true});
  await startHost(true);recordStates.afterRestart=recordState(record);await version('0.8.260');
  await wait(()=>{try{
   const s=fs.lstatSync(record);
   if(!s.isFile()||s.size>30*1024*1024)throw Error('Unexpected native selection file');
   const state=JSON.parse(fs.readFileSync(record,'utf8'));
   return state.trial===false&&!!state.watermark;
  }catch(e){if(e.code==='ENOENT')return false;throw e;}},'Native settlement after Core activation');
  recordStates.afterSettlement=recordState(record);
  console.log(JSON.stringify({proofStage:'settled',recordStates,firstHostMarks,firstHostRenderer,marks:nativeState(marker()),renderer:await rendered()}));
  phase='top';
  await click('top');
  await wait(()=>marker().includes('fixture-official-dkts-top-verified'),'Actual isolated TOP receives signed .260 worker bytes');
  console.log('PASS isolated TOP requested as trusted input, emitted Ready with exact signed .260 worker source');
  console.log('PASS native Cancel, native Approve, persistence without live replacement, restart .260, real Core settlement');
 }catch(e){failed=true;let t='';try{t=marker()}catch{};const marks=nativeState(t);recordStates.atFailure=recordState(record);
  let actionState=null,renderer=null;
  if(host?.exitCode===null&&marks.includes('fixture-official-mailbox-ready')){
   renderer=await rendered();
   try{if(['approval','update'].includes(phase)){const value=await call('update-action-state');if(['probe-missing','no-pointer','pointer-target-no-click','pointer-other','trusted-other','native-capability-missing','recovery-capability-missing','check-failed','install-failed','up-to-date','checking','verifying','measurement-active','native-present-other'].includes(value))actionState=value;}}catch{}
  }
  console.error(JSON.stringify({proofStage:phase,exitCode:host?.exitCode??null,signalled:!!host?.signalCode,diagnostics:[...diagnostics],recordStates,firstHostMarks,firstHostRenderer,marks,renderer,actionState}));throw e;
 }finally{
  try{await stop(host);for(const name of ['local','roam','wv2','trace','mailbox'])fs.rmSync(path.join(root,name),{recursive:true,force:true});}
  catch(cleanup){if(!failed)throw cleanup;console.error('Owned cleanup failed after original proof failure');}
 }
}
main().catch(e=>{console.error(e instanceof Error&&e.message.length<160?e.message:'Native signed proof failed');process.exitCode=1;});

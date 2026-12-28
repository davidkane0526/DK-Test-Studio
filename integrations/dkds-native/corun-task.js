(() => {
'use strict';
// Experimental transaction executor. The injected controller must own the exact
// one-instrument lease and permit only the prepared commands. No sockets or
// global aborts are created here; not yet wired into the shipped plugin.
const {prepareCorun,parseHeader,parseRows}=typeof module!=='undefined'&&module.exports?require('./corun-wire.js'):window.DKDSPluginModules.require('com.dkts.keithley-4200','dkts-corun-wire');
const signature=['cfg','wa','wb','opts'].flatMap(n=>[n+':double array:input','n'+n+':int:input']).concat('token:long:input',
 'smurows:double array:output','nsmu:int:input','pa:double array:output','npa:int:input',
 'pb:double array:output','npb:int:input','meta:double array:output','nmeta:int:input','receipt:long *:output').join(';');
const normalizeSignature=raw=>String(raw).trim().replace(/;\s*$/,'').split(';').map(x=>x.split(',').slice(0,3).map(y=>y.trim().toLowerCase().replace(/\s+/g,' ')).join(':')).join(';');
// Shared GD diagnostics for the SMU and CoRun executors. This is a message only:
// never retry a measurement, start an installer or infer a missing module from a transport failure.
const kultResourceHelp='请在 4200A 本机打开桌面版「插件管理器 → Keithley 4200A」查看资源状态。桌面版会后台安装，远程电脑不会把资源安装到仪器。若显示「资源等待空闲」，请在测试结束后关闭 KXCI/Clarius；待「资源已就绪」再打开 KXCI。';
function kultInterfaceError(command,mismatch,cause){
 const detail=String(cause?.message??cause??'').replace(/[\r\n\t]+/g,' ').slice(0,180);
 const rangeHelp=command==='GD DKTSsmuRangeV2 Smutimed'?' 该量程扩展需要支持 v2 资源的 4200A 本机桌面版。请先通过正常更新通道升级本机桌面端，再在同一卡片查看新资源，不能用旧资源代替。':'';
 return Error((mismatch?'KULT 模块接口不匹配，未发送 EX。':'未能读取 KULT 模块接口，未发送 EX。')+' '+command+(detail?' ('+detail+')':'')+'。'+kultResourceHelp+rangeHelp);
}
function status(raw){const s=String(raw).trim().replace(/,\s*$/,'');if(!/^\d{1,3}$/.test(s)||Number(s)>255||Number(s)&2)throw Error('invalid KXCI SP');return {busy:Boolean(Number(s)&16)}}
function cleanupEvidence(meta){return [14,15,16,17,30].every(i=>Number.isInteger(meta[i])&&meta[i]>=0&&meta[i]<2147483648)&&meta[25]===0&&meta[31]===0;}
async function executeCorun(input,io){
 const {acquire,wait,now,cancelled=()=>false,onPhase=()=>{}}=io;
 if(typeof acquire!=='function'||typeof wait!=='function'||typeof now!=='function')throw Error('exclusive transport, monotonic clock and host wait required');
 let owned=null,entered=false,attempted=false,idle=false,restored=false,result=null,error='',shutdown='not-started',state='failed';
 const fail=e=>{error+=(error?'；':'')+String(e?.message||e)};
 try{
  owned=await acquire();
  const evidence=owned.evidence();
  const plan=prepareCorun(input,evidence);
  const assertOwner=()=>{const current=owned.evidence();if(current.lease.active!==true||current.lease.exclusive!==true||current.lease.id!==plan.leaseId||current.lease.serial!==plan.serial||current.attemptId!==plan.attemptId)throw Error('exclusive device/attempt changed')};
  const command=async(cmd,reply=false)=>{assertOwner();const answer=await owned.exchange(cmd,reply);assertOwner();return answer};
  await owned.bindPlan(plan);
  if(cancelled()){state='stopped';return {state,shutdown,error}};
  if(status(await command('SP',true)).busy)throw Error('instrument already busy; no EX sent');
  if(String(await command(':PMU:TEST:STATUS?',true)).trim().replace(/,\s*$/,'')!=='0')throw Error('PMU not confirmed idle; no EX sent');
  entered=true;await command('UL');
  if(status(await command('SP',true)).busy)throw Error('KXCI busy after entering user library');
  let description;try{description=await command(plan.description,true)}catch(e){throw kultInterfaceError(plan.description,false,e)}
  if(normalizeSignature(description)!==signature)throw kultInterfaceError(plan.description,true);
  if(!cancelled()){
   attempted=true;shutdown='unconfirmed';try{onPhase('waiting-for-module')}catch{};
   // One EX; cancellation is deferred until the native module returns and cleans up.
   const accepted=await command(plan.execute);
   const raw=String(accepted??'').trim();
   const nativeReturn=/^-\d+$/.test(raw)?Number(raw):null;
   if(raw!==''&&!/^ACK$/i.test(raw)&&nativeReturn===null&&!/^0(?:\.0+)?(?:E[+-]?\d+)?$/i.test(raw))throw Error('unexpected EX initiation response');
   const deadline=now()+Math.ceil((plan.duration+20)*1000);
   const pollLimit=Math.ceil((plan.duration+20)*10)+2;
   for(let poll=0;poll<pollLimit;poll++){idle=!status(await command('SP',true)).busy;if(idle)break;if(now()>=deadline)break;await wait(100)}
   if(!idle)throw Error('native module not confirmed idle; no GP, DE or AB sent');
   try{onPhase('reading-results')}catch{};
   const binding={leaseId:plan.leaseId,serial:plan.serial,attemptId:plan.attemptId,token:plan.token,exCompleted:true,idleConfirmed:true};
   const header=parseHeader(plan,await command(plan.metaQuery,true),await command(plan.receiptQuery,true),binding);
   if(nativeReturn!==null&&header.rc!==nativeReturn)throw Error('EX return and native metadata differ');
   await owned.bindHeader(plan,header); // only now allow the three exact count-bound GP reads
   const responses=[];for(const query of header.queries)responses.push(query?await command(query,true):null);
   result=parseRows(plan,header,responses);
   shutdown=cleanupEvidence(result.metadata)?'commands-sent':'unconfirmed';
   state=result.complete&&shutdown==='commands-sent'?(cancelled()?'stopped':'completed'):'failed';
   if(!result.complete)fail('native module returned '+result.rc+'; retained diagnostic raw rows');
   if(shutdown==='unconfirmed')fail('native cleanup not confirmed');
  }else {idle=true;state='stopped'}
  if(entered&&idle){await command('DE');if(status(await command('SP',true)).busy)throw Error('mode restore not confirmed');restored=true}
 }catch(e){fail(e);state='failed';if(attempted)shutdown='unconfirmed'}
 finally{
  // On uncertainty do not send AB, DE, ZE, or a second EX. The controller must
  // close/quarantine the owned session rather than release it as usable.
  if(owned){try{await owned.release({uncertain:attempted&&shutdown==='unconfirmed'||entered&&!restored});}catch(e){fail(e);state='failed';if(attempted)shutdown='unconfirmed'}}
 }
 return {state,shutdown,error,result,physicalOverlapVerified:false};
}
const api=Object.freeze({signature,normalizeSignature,executeCorun,kultInterfaceError});
if(typeof window!=='undefined'&&window.DKDSPluginModules)window.DKDSPluginModules.define('com.dkts.keithley-4200','dkts-corun-task',api,{replace:true});
if(typeof module!=='undefined'&&module.exports)module.exports=api;
})();

// Demo records for the LOCAL preview only (tools/dev-preview.cjs, ?demo=1).
// Calculated curves, never instrument data: every name and serial says 演示.
// This file is not part of the plugin, the packages or the published preview.
(async()=>{
 'use strict';
 if(new URLSearchParams(location.search).get('demo')!=='1')return;
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 for(let i=0;i<150&&!document.querySelector('#dktsKeithley4200Page [data-dkts-page-select]');i++)await wait(100);
 const test=kind=>document.querySelector(`#dktsKeithley4200Page [data-dkts-test-kind="${kind}"]`)
  ?.closest('[data-dkts-page-select]');
 const day=Date.parse('2026-12-01T10:00:00Z');
 const column=(key,name,unit,role,values)=>({key,name,unit,role,dtype:'float64',values});
 const publish=async({kind,name,run,cycle,minute,columns,state='completed'})=>{
  const row=test(kind);
  if(!row)return;
  const pageId=row.getAttribute('data-dkts-page-select');
  const routineId=row.closest('[data-dkts-routine]').getAttribute('data-dkts-routine');
  const id='demo-'+kind+'-'+run,stamp=new Date(day+minute*60000).toISOString();
  const artifact=DKDSData.createTable({id:'dkts:kxci:'+id+(cycle?'-c'+cycle:''),
   name:'演示 · '+name+(cycle?' #'+cycle:''),semanticType:'science.transport.iv',transient:true,source:{name:'演示数据'},
   metadata:{instrument:'演示',instrumentSerial:'演示',demo:true,rawInstrumentResponse:true,
    dktsScope:{pageId,routineId,pageName:'演示 · '+name,pageKind:kind,...(cycle?{routineCycle:cycle,stageIndex:1,routineRunId:id}:{})},
    acquisition:{runId:id+(cycle?'-c'+cycle:''),timestamp:stamp,sequenceIndex:0,provenance:'source'},
    dktsRun:{finishedAt:stamp,runState:state,provenance:'demo'},dataAssignments:['com.dkts.keithley-4200']},columns});
  const result=await DKDSKernel.call('data.artifacts.upsert',{artifact,label:'演示数据'});
  if(result?.ok===false)console.error('[demo]',result);
 };
 const steps=(n,f)=>Array.from({length:n},(_,i)=>f(i));
 const sweep=drift=>{
  const vd=steps(21,i=>i*.05),id=vd.map(v=>(1-Math.exp(-4*v))*(1+drift*.18)*8e-6+v*1e-7);
  const vg=vd.map(v=>v*1.2);
  return [column('sequence','序号','','index',steps(21,i=>i+1)),column('timeS','测量时间','s','raw',steps(21,i=>i*.12)),
   column('drainVoltageV','漏极电压','V','x',vd),column('drainCurrentA','漏极电流','A','y',id),
   column('gateVoltageV','栅极电压','V','raw',vg),column('gateCurrentA','栅极电流','A','y',vg.map(v=>2e-12*(1+drift*.3)*Math.sinh(2*v)))];
 };
 const decay=drift=>{
  const time=steps(60,i=>i*.5);
  return [column('sequence','序号','','index',steps(60,i=>i+1)),column('timeS','测量时间','s','x',time),
   column('drainVoltageV','漏极电压','V','raw',time.map(()=>.1)),
   column('drainCurrentA','漏极电流','A','y',time.map(t=>(3+drift)*1e-7*Math.exp(-t/(9+drift*2))+4e-8)),
   column('gateCurrentA','栅极电流','A','y',time.map(t=>3e-12*(1+drift*.2)*Math.exp(-t/20)))];
 };
 for(const kind of ['dc','pulse']){
  await publish({kind,name:'直流扫描',run:1,minute:0,columns:sweep(0)});
  for(const cycle of [1,2])await publish({kind,name:'直流扫描',run:2,cycle,minute:10,columns:sweep(cycle)});
  for(const cycle of [1,2,3])await publish({kind,name:'直流扫描',run:3,cycle,minute:20,columns:sweep(cycle*1.4)});
 }
 await publish({kind:'time',name:'时间扫描',run:1,minute:5,columns:decay(0),state:'stopped'});
 for(const cycle of [1,2,3])await publish({kind:'time',name:'时间扫描',run:2,cycle,minute:15,columns:decay(cycle)});
 globalThis.DKTSDemoReady=true;
})().catch(error=>console.error('[demo]',error));

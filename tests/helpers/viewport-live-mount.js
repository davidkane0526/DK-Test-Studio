(async()=>{
'use strict';
const f=window.plotFixture,{app,ws,late}=f.ui,raf=()=>new Promise(r=>requestAnimationFrame(r));
const screen=()=>Array.from(ws.plots[0].target.querySelectorAll('path.dkds-scientific-curve')).flatMap(p=>(p.__data__||[]).map(q=>[q.raw?.rowIndex,q.x,q.y,!!q.raw?.provisional]));
const pause=async()=>{await raf();await raf();await raf();};
const eq=(a,b,m)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error(m+': '+JSON.stringify({a,b}));};
const page=app.active(),owner=app.state(),rid='synthetic-live-offline',points=20;
let n=12,p={id:7,base:12,start:0,end:8};const readInfo=[];
f.readState=id=>id===rid?{runId:rid,jobId:'synthetic-job',committed:n,preview:p,pageId:page.id,routineId:page.routineId}:null;
f.readRows=(id,r)=>{
 if(id!==rid||r.jobId!=='synthetic-job')throw Error('stale live plot read on actual entry');
 if(r.previewId!=null&&r.previewId!==p?.id)return null;
 const pp=r.previewId!=null?p:null,start=r.start,stop=Math.min(start+r.limit,pp?.end??n);
 eq(r.limit<=512,true,'bounded localized projection');
 const rows=Array.from({length:stop-start},(_,j)=>{
  const rowIndex=(pp?.base||0)+start+j,x=(rowIndex-10)/100,y=pp?-(rowIndex+1)*1e-8:rowIndex===71?2e-7:(1+rowIndex/20)*1e-9;
  return {rowIndex,sequence:rowIndex+1,cycle:1,pageId:page.id,routineId:page.routineId,
   drainVoltageV:x,plannedXVoltageV:x,drainCurrentA:y,preview:!!pp};
 });
 readInfo.push({range:[start,stop],preview:!!pp,at:performance.now()});
 return {start,nextCursor:stop,defaultSignals:null,stageSignals:{},rows};
};
app.saveGraphSetting(-1,'count',1);
ws.runPageId=page.id;app.openRunResults(page,rid,false);
app.saveGraphSetting(-1,'count',1);
app.saveGraphSetting(0,'kind','xy|drainVoltageV|drainCurrentA');
f.status={activeProjectRun:true,runId:rid,shutdownUnknown:false,run:{state:'running',running:true,totalRows:n,totalPoints:6000,liveRows:[],receivedRows:n+8}};
f.send('measurement-started');f.send('measurement-progress');await pause();
const first=screen();
eq(first.length,20,'full live, no 4096 fallback');
eq(first.slice(12).every(q=>q[2]<0),true,'RD points show before commit');
n=16;p={id:7,base:12,start:4,end:8};f.status.run.receivedRows=20;f.send('measurement-progress');await pause();
const overlap=screen();eq(overlap.length,20,'RD and DO overlap was counted twice');
eq(overlap.slice(12,16).every(row=>row[2]>0),true,'DO weight replaces RD');
eq(overlap.slice(16).every(row=>row[2]<0),true,'uncommitted tail still visible');
n=20;p=null;f.status.run.totalRows=n;f.send('measurement-progress');await pause();
const final=screen();eq(final.length,20,'authoritative points lost');eq(final.every(q=>q[2]>0),true,'provisional curve survived DO');
eq(app.frameCsv(0).split('\n').length-1,20,'explicit live CSV is complete');
n=5000;f.status.run.totalRows=n;f.status.run.receivedRows=n;f.send('measurement-progress');
let svg;
for(let i=0;i<55;i++){await raf();svg=screen();if(svg.at(-1)?.[0]===n-1)break;}
eq(n-1,svg.at(-1)?.[0],'latest raw index missing');
eq(svg[0]?.[0],0,'beginning of active run was displaced');
eq(svg.some(row=>row[0]===71&&row[2]===2e-7),true,'old explicit extremum disappeared');
const countsBefore=readInfo.length;
n=5250;f.status.run.totalRows=n;f.status.run.receivedRows=n;
f.send('measurement-progress');
for(let i=0;i<12;i++){await raf();svg=screen();if(svg.at(-1)?.[0]===n-1)break;}
eq(n-1,svg.at(-1)?.[0],'steady-state append');
const newReads=readInfo.slice(countsBefore).reduce((s,r)=>s+r.range[1]-r.range[0],0);
eq(newReads,250,'append reread old points');
const denseCsv=app.frameCsv(0).split('\n');
eq(denseCsv.length-1,n,'full requested frame CSV lost rows');
f.readState=()=>null;f.status={...f.status,activeProjectRun:false};
ws.plots[0].requestRender('fixture-deactivated-project');await pause();
eq(screen().length,0,'stale cross-project live curve');
return {mode:'full mounted DKTS interface; synthetic offline cursor adapter',page:page.kind,viewport:innerWidth,
 initial:first.length,provisionalTail:first.filter(q=>q[2]<0).length,overlap:overlap.length,do:final.length,sourceTotal:n,
 actualSvgDisplayPoints:svg.length,readForAppend:newReads,fullCsv:denseCsv.length-1,positions:[svg[0][0],svg.at(-1)[0]],zeroCrossProject:screen().length,deviceUsed:false};
})()

// Full mounted renderer; synthetic, read-only live cursor adapter in an isolated
// browser project. The source data are not treated as an instrument acquisition.
(async()=>{
'use strict';
const f=window.plotFixture,{app,ws}=f.ui,raf=()=>new Promise(r=>requestAnimationFrame(r)),page=app.active(),rid='offline-long-live-compaction';
const A=(value,message)=>{if(!value)throw Error(message);};
const equal=(a,b,message)=>A(JSON.stringify(a)===JSON.stringify(b),message+': '+JSON.stringify({counts:[a?.length,b?.length]}));
const spin=async(predicate,description)=>{const stop=performance.now()+45000;while(performance.now()<stop){await raf();if(predicate())return;}throw Error(description);};
let n=262144,reads=0;const readRanges=[];
f.readState=id=>id===rid?{runId:rid,jobId:'fixture-long',committed:n,preview:null,pageId:page.id,routineId:page.routineId}:null;
f.readRows=(id,r)=>{
 A(id===rid&&r.jobId==='fixture-long'&&r.limit<=512,'stale/unbounded read');
 const stop=Math.min(r.start+r.limit,n);reads+=stop-r.start;readRanges.push([r.start,stop]);
 return {start:r.start,nextCursor:stop,rows:Array.from({length:stop-r.start},(_,j)=>{
  const rowIndex=r.start+j;return {rowIndex,sequence:rowIndex+1,pageId:page.id,routineId:page.routineId,cycle:1,
   drainVoltageV:rowIndex,drainCurrentA:rowIndex===255?NaN:rowIndex===71?2e-4:(rowIndex+1)*1e-9};
 })};
};
app.saveGraphSetting(-1,'count',1);ws.runPageId=page.id;app.openRunResults(page,rid,false);app.saveGraphSetting(-1,'count',1);
app.saveGraphSetting(0,'kind','xy|drainVoltageV|drainCurrentA');
f.status={activeProjectRun:true,runId:rid,shutdownUnknown:false,run:{state:'running',running:true,totalRows:n,totalPoints:n+2048,receivedRows:n,liveRows:[]}};
f.send('measurement-started');f.send('measurement-progress');
const surf=ws.plots[0],plot=()=>[...surf.target.querySelectorAll('path.dkds-scientific-curve')].flatMap(p=>(p.__data__||[]).map(q=>q.raw));
const visible=()=>plot().filter(p=>p?.rowIndex>=0&&p.rowIndex<=8191).map(p=>[p.rowIndex,p.x,p.y,!!p.breakBefore]);
await spin(()=>reads>=n&&plot().some(p=>p?.rowIndex===n-1),'initial live data not displayed');
console.log('DKTS-LOD-STAGE','compaction.initial',reads);
const beforeDetail=reads;
surf.spec.onRangeSelect({xMin:0,xMax:8191,yMin:-1e-7,yMax:2.2e-4});surf.render('offline-user-zoom');
await spin(()=>reads-beforeDetail>=8191&&visible().length>500,'zoom detail not hydrated');
await raf();await raf();const before=visible();
A(before.some(p=>p[0]===256&&p[3]),'expected gap not shown');
const cached=reads;
n+=256;f.status.run.totalRows=n;f.status.run.receivedRows=n;f.send('measurement-progress');
await spin(()=>reads>=cached+256,'live append did not reach the renderer');
for(let i=0;i<10;i++)await raf();
const after=visible();
equal(after,before,'detail changed across compaction');
const oldReread=reads-cached-256;equal(oldReread,0,'cached old interval unexpectedly reread');
const csv=app.frameCsv(0),rows=csv.split('\n').length-1;
equal(rows,n-1,'live full CSV omitted valid rows');
console.log('DKTS-LOD-STAGE','compaction.verified',after.length);
f.readState=()=>null;f.status.activeProjectRun=false;ws.plots[0].requestRender('offline fixture ended');
return {before:before.length,after:after.length,appended:256,oldReread,rows,n,deviceUsed:false};
})()

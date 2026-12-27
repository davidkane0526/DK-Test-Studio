// Genuine mounted plot, isolated synthetic cursor, no 4200 instrument.
(async()=>{
'use strict';
const f=window.plotFixture,{app,ws}=f.ui,raf=()=>new Promise(r=>requestAnimationFrame(r)),page=app.active(),rid='offline-old-oversized-block',n=600000;
const A=(value,message)=>{if(!value)throw Error(message);};
const equal=(a,b,message)=>A(JSON.stringify(a)===JSON.stringify(b),message+': '+JSON.stringify({counts:[a?.length,b?.length]}));
const spin=async(predicate,description)=>{const stop=performance.now()+60000;while(performance.now()<stop){await raf();if(predicate())return;}throw Error(description);};
let reads=0;
f.readState=id=>id===rid?{runId:rid,jobId:'fixture-long',committed:n,preview:null,pageId:page.id,routineId:page.routineId}:null;
f.readRows=(id,r)=>{
 A(id===rid&&r.jobId==='fixture-long'&&r.limit<=512,'stale/unbounded read');
 const stop=Math.min(r.start+r.limit,n);reads+=stop-r.start;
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
const visible=(lo,hi)=>plot().filter(p=>p?.rowIndex>=lo&&p.rowIndex<=hi);
await spin(()=>reads>=n&&plot().some(p=>p?.rowIndex===n-1),'initial live overview not displayed');
console.log('DKTS-LOD-STAGE','oversized.initial',reads);
const before=reads;
surf.spec.onRangeSelect({xMin:245,xMax:275,yMin:-1e-7,yMax:2.2e-4});surf.render('offline-user-old-block-zoom');
await spin(()=>visible(245,275).length===30,'old close zoom did not recover all 30 valid original points');
const points=visible(245,275),readForZoom=reads-before;
equal(points.map(p=>p.rowIndex),Array.from({length:31},(_,i)=>245+i).filter(i=>i!==255),'raw sample order');
A(points.some(p=>p.rowIndex===256&&p.breakBefore),'gap between source rows bridged');
A(readForZoom>0&&readForZoom<=32768,'narrow zoom reread too much old history');
console.log('DKTS-LOD-STAGE','oversized.first-window',readForZoom);
surf.spec.onRangeSelect({xMin:500,xMax:550,yMin:-1e-7,yMax:2.2e-4});surf.render('offline-user-old-block-zoom-B');
await spin(()=>visible(500,550).length===51,'old close zoom 2 did not recover all 51 samples');
const second=visible(500,550);
equal(second.map(p=>p.rowIndex),Array.from({length:51},(_,i)=>500+i),'moved old viewport sample order');
console.log('DKTS-LOD-STAGE','oversized.verified',second.length);
f.readState=()=>null;f.status.activeProjectRun=false;ws.plots[0].requestRender('offline fixture ended');
return {rows:n,firstWindow:points.length,secondWindow:second.length,readForZoom,deviceUsed:false};
})()

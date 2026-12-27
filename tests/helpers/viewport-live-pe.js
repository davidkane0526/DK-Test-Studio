// Synthetic raw waveform cursor and explicitly imported synthetic P-E table.
// Use the real editor selection, live plot, and terminal notification.
(async()=>{
 const f=window.plotFixture,{app,ws}=f.ui,model=app.model,ctx=f.ctx,page=app.active(),rid='offline-derived-pe',raf=()=>new Promise(r=>requestAnimationFrame(r));
 const A=(ok,m)=>{if(!ok)throw Error(m);};
 const wait=async(fn,m)=>{for(let i=0;i<60;i++){await raf();if(fn())return;}throw Error(m+' '+JSON.stringify({kind:ws.frameKinds[0],read:reads,last:actual(),status:f.status?.run?.state}));};
 const actual=()=>[...(ws.plots[0]?.target?.querySelectorAll('path.dkds-scientific-curve')||[])].flatMap(el=>(el.__data__||[]).map(p=>[p.raw?.x,p.raw?.y]));
 A(model.templateOf(page)==='pe-loop','real P-E template selected');
 A(ws.frameKinds[0]==='xy|peFieldKVcm|pePolarizationUCcm2','idle page must default to P/E');
 let count=1,reads=0;
 const rows=Array.from({length:5},(_,i)=>({rowIndex:i,sequence:i+1,pageId:page.id,routineId:page.routineId,cycle:1,timeS:(i+1)*.001,
  resource:'PMU1-1',pulse:true,pulseVoltageV:i/10,pulseCurrentA:i?(i+1)*1e-6:NaN,drainCurrentA:i?(i+1)*1e-6:NaN,drainVoltageV:i/10}));
 f.readState=id=>id===rid?{runId:rid,jobId:'offline-derived-pe-job',pageId:page.id,routineId:page.routineId,committed:count,preview:null}:null;
 f.readRows=(id,r)=>{
  A(id===rid&&r.jobId==='offline-derived-pe-job','wrong run');
  const end=Math.min(count,r.start+r.limit);reads+=end-r.start;
  return {start:r.start,nextCursor:end,rows:rows.slice(r.start,end),defaultSignals:null,stageSignals:{}};
 };
 f.status={activeProjectRun:true,runId:rid,shutdownUnknown:false,run:{state:'running',running:true,totalRows:count,receivedRows:count,totalPoints:5,liveRows:[]}};
 ws.runPageId=page.id;app.openRunResults(page,rid,false);f.send('measurement-started');f.send('measurement-progress');
 const overlay=()=>document.querySelector('[data-dkts-plot-progress="1"]');
 await wait(()=>reads>=1&&overlay()&&!overlay().hidden,'missing raw sample must keep the progress indication visible');
 A(actual().length===0,'invalid reading must never create a displayed point');
 count=3;f.status.run.totalRows=count;f.status.run.receivedRows=count;f.send('measurement-progress');
 await wait(()=>actual().length===2&&overlay()?.hidden,'raw P-E acquisition still has no visible data');
 A(ws.frameKinds[0]==='it','live should present raw current versus time, not invented P');
 A(actual().every((pair,i)=>pair[0]===rows[i+1].timeS&&pair[1]===rows[i+1].pulseCurrentA),'raw values changed');
 const before=actual().length;count=5;f.status.run.totalRows=count;f.status.run.receivedRows=count;f.send('measurement-progress');
 await wait(()=>actual().length===4,'more raw samples not drawn');
 f.status.saving=true;f.status.run.running=false;f.status.run.state='completed';f.send('measurement-saving');
 const table=ctx.data.model.createTable({id:'offline:derived-pe',name:'Offline synthetic P-E',semanticType:'science.transport.iv',source:{name:'Imported fixture; not instrument evidence'},
 metadata:{synthetic:true,importedSource:true,rawInstrumentResponse:false,dataAssignments:['com.dkts.keithley-4200'],acquisition:{runId:rid,timestamp:'2026-12-27T00:00:00Z'},dktsRun:{runState:'completed'},dktsScope:{pageId:page.id,pageKind:'pulse',routineId:page.routineId,pageName:page.name}},
 columns:[{key:'peFieldKVcm',name:'E',unit:'kV/cm',role:'x',values:[-2,-1,0,2]},{key:'pePolarizationUCcm2',name:'P',unit:'µC/cm²',role:'y',values:[-5,-3,1,5]}]});
 ctx.data.artifacts.publish(table);
 f.readState=()=>null;f.status.saving=false;f.send('measurement-finished',{rows:4,published:{artifacts:[{artifactId:table.id}]}});
 await wait(()=>ws.frameKinds[0]==='xy|peFieldKVcm|pePolarizationUCcm2'&&actual().length===4,'finished run did not switch to derived axes automatically');
 A(actual()[0][0]===-2&&actual()[0][1]===-5,'derived original values changed');
 return {liveBefore:before,liveAfter:count-1,invalidNotDrawn:true,final:actual().length,axis:ws.frameKinds[0],deviceUsed:false};
})()

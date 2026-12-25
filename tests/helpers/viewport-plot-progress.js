// Real mounted plot Units; only the disposable measurement status/cursor is simulated.
(async()=>{
 const f=window.plotFixture,{app,ws}=f.ui,page=app.active(),rid='synthetic-slow-smu',turn=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
 const assert=(value,label)=>{if(!value)throw Error(label);};
 const overlay=i=>document.querySelector('[data-dkts-plot-progress="'+(i+1)+'"]');
 const meter=i=>overlay(i).querySelector('[role=progressbar]');
 const visible=i=>overlay(i).getClientRects().length>0;
 const curve=i=>ws.plots[i].target.querySelector('path.dkds-scientific-curve[d]');
 const raf=async()=>{await turn();await turn();};
 assert([0,1,2,3].every(i=>!visible(i)),'idle progress should be absent');
 let n=0,rows=[];
 f.readState=id=>id===rid?{runId:rid,jobId:'slow-job',committed:n,preview:null,pageId:page.id,routineId:page.routineId}:null;
 f.readRows=(id,r)=>{
  assert(id===rid&&r.jobId==='slow-job'&&r.limit<=512,'stale or unbounded fixture read');
  const end=Math.min(n,r.start+r.limit);
  return {start:r.start,nextCursor:end,defaultSignals:null,stageSignals:{},rows:rows.slice(r.start,end)};
 };
 const timer={startedAt:Date.now()-4000,points:100,pointMs:200,segmentEnds:[50,100]};
 f.status={activeProjectRun:true,runId:rid,shutdownUnknown:false,run:{state:'running',running:true,totalRows:0,totalPoints:100,receivedRows:0,moduleTimer:timer}};
 ws.runPageId=page.id;app.openRunResults(page,rid);
 app.saveGraphSetting(-1,'count',4);
 app.saveGraphSetting(0,'kind','xy|drainVoltageV|drainCurrentA');
 app.saveGraphSetting(1,'kind','xy|timeS|gateCurrentA');
 app.saveGraphSetting(1,'source','latest');
 app.saveGraphSetting(2,'source','');
 app.saveGraphSetting(3,'kind','raw');
 f.send('measurement-started');f.send('measurement-progress');await raf();
 assert(visible(0)&&visible(1)&&!visible(2)&&!visible(3),'only active-run following graph windows show progress');
 assert(meter(0).dataset.dkdsUnitTemplate==='meter-v2','progress must be the Core Meter Unit');
 assert(overlay(0).querySelector('.dkts-plot-progress-center').dataset.dkdsUnitLayoutRecipe==='overlay-center'&&overlay(0).querySelector('.dkts-plot-progress-content').dataset.dkdsUnitLayoutRecipe==='surface-header-stack','progress must use registered Core layout recipes');
 const estimate=Number(meter(0).getAttribute('aria-valuenow'));
 assert(estimate>=19&&estimate<26&&/预计|est\./.test(overlay(0).textContent),'incorrect or unlabeled planned estimate');
 const chart=ws.framePlotHosts[0].getBoundingClientRect(),bar=meter(0).getBoundingClientRect();
 assert(bar.width>0&&bar.width<=190&&Math.abs(bar.x+bar.width/2-chart.x-chart.width/2)<2,'meter not compact and horizontally centered');
 assert(bar.y>=chart.y&&bar.bottom<=chart.bottom,'meter outside plot');
 // Real timer ticks update the existing unit without requiring a batch/data.
 timer.startedAt=Date.now()-10000;
 await new Promise(r=>setTimeout(r,650));
 assert(Number(meter(0).getAttribute('aria-valuenow'))>=50,'wall-clock estimate did not update');
 timer.startedAt=Date.now()-25000;f.send('measurement-progress');await raf();
 assert(visible(0)&&!meter(0).hasAttribute('aria-valuenow')&&/读回|readback/.test(overlay(0).textContent),'readback must be indeterminate, not fake 100%');
 delete f.status.run.moduleTimer;f.send('measurement-progress');await raf();
 assert(visible(0)&&!meter(0).hasAttribute('aria-valuenow')&&/采集数据|Acquiring data/.test(overlay(0).textContent),'unknown duration must show indeterminate acquisition, not a guessed percentage');
 // One received row without valid selected Y is not a drawable point.
 const base={pageId:page.id,routineId:page.routineId,cycle:1};
 rows=[{...base,rowIndex:0,sequence:1,drainVoltageV:0}];n=1;
 f.status.run.totalRows=n;f.status.run.receivedRows=n;f.send('measurement-progress');await raf();
 assert(visible(0)&&visible(1)&&meter(0).getAttribute('aria-valuenow')==='1'&&!curve(0),'missing Y hid waiting progress');
 rows.push({...base,rowIndex:1,sequence:2,drainVoltageV:.1,drainCurrentA:1e-9});n=2;
 f.status.run.totalRows=n;f.status.run.receivedRows=n;f.send('measurement-progress');await raf();
 assert(!visible(0)&&!!curve(0)&&visible(1),'first finite pair must immediately draw without hiding unrelated waiting graph');
 assert(app.frameCsv(0).split('\n').length-1===1,'progress changed actual measurement projection');
 // No stale progress on a different project, stopping or terminal state.
 f.status.activeProjectRun=false;f.send('measurement-progress');await raf();
 assert([0,1,2,3].every(i=>!visible(i)),'wrong project left stale progress');
 f.status.activeProjectRun=true;f.send('measurement-progress');await raf();
 assert(visible(1),'return to running project lost progress');
 f.status.run.stopRequestedAt=Date.now();f.send('measurement-stopping');await raf();
 assert([0,1,2,3].every(i=>!visible(i)),'stop left progress stuck');
 f.status.run.running=false;f.status.run.state='completed';f.send('measurement-finished',{rows:n});await raf();
 assert([0,1,2,3].every(i=>!visible(i)),'terminal progress stuck');
 return {entry:'actual SDK renderer, native Meter Unit',estimate,firstValidPointImmediatelyDrawn:true,otherFollowingGraphStillWaiting:true,stopAndProjectCleared:true,meterCentered:true,unknownDurationIndeterminate:true,registeredLayoutRecipes:true,deviceUsed:false};
})()

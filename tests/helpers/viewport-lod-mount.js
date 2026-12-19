// Executed in the actual staged app. Only the instrument lifecycle is synthetic.
// Never invokes a device command or publishes the fixture outside the ephemeral browser project.
(async()=>{
 const stage=(name,details='')=>{window.__lodStage=name;console.log('DKTS-LOD-STAGE',name,String(details));};stage('start');
 const A=(v,m)=>{if(!v)throw Error(m);};
 const f=window.plotFixture,{app,ws}=f.ui,ctx=f.ctx,m=app.model,id='offline:viewport-full',rid='synthetic-lod',N=Number(globalThis.DKTS_LOD_TEST_ROWS)||90000,gap=(N/2)|0,peak=gap+17;
 const wait=async(test)=>{const end=performance.now()+16000;do{if(test())return;await new Promise(r=>setTimeout(r,12));}while(performance.now()<end);throw Error('Plot did not settle '+JSON.stringify({slot:ws.lodSlots?.[0]&&[ws.lodSlots[0].pending,ws.lodSlots[0].error],frames:ws.frameKinds,worker:ctx.tasks?.snapshot?.()?.recent?.slice(-4)}));};
 const frame=document.querySelector('[data-dkts-plot-frame="1"]'),domPoints=()=>frame.querySelector('path.dkds-scientific-curve[d]')?.__data__||[];
 stage('page.add');const s=m.add(app.state(),'pulse'),pg=s.pages.at(-1);ws.plotScope='page';
 s.ui.scopedGraphs[pg.id]={count:1,kinds:['iv','it','vt','raw'],sources:['','','','']};stage('page.persist');app.persist(s);stage('page.ready');
 f.status={activeProjectRun:true,runId:rid,run:{...app.measurementRuntime.status().run,running:true,state:'running',liveRows:[]}};
 ws.runPageId=pg.id;stage('run.start');f.send('measurement-started');app.openRunResults(pg,rid);
 if(!globalThis.DKTS_MEASUREMENT_IMMEDIATE)await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
 const existingNav=document.querySelector('[data-dkts-page-item]');f.status.saving=true;f.status.run={...f.status.run,state:'completed',running:false};
 stage('run.opened');const x=Float64Array.from({length:N},(_,i)=>i),y=Float64Array.from(x,i=>Math.sin(i*.77)*1e-6);y[gap]=NaN;y[peak]=81e-6;
 stage('table.build');const fixtureTable=ctx.data.model.createTable({id,name:'Synthetic LOD',semanticType:'science.transport.iv',source:{name:'Synthetic, offline'},metadata:{synthetic:true,importedSource:true,rawInstrumentResponse:false,dataAssignments:['com.dkts.keithley-4200'],acquisition:{runId:rid,timestamp:'2026-12-01T00:00:00Z'},dktsScope:{pageId:pg.id,pageKind:'pulse',routineId:pg.routineId,pageName:pg.name},dktsRun:{runState:'completed'}},
 columns:[{key:'plannedXVoltageV',name:'X',role:'x',dtype:'float64',values:x},{key:'pulseCurrentA',name:'I',role:'y',dtype:'float64',values:y}]});stage('table.publish');const publishStarted=performance.now();ctx.data.artifacts.publish(fixtureTable);const publishMs=performance.now()-publishStarted;stage('table.published');
 f.status.saving=false;const began=performance.now();let tick=performance.now();const delays=[],timer=setInterval(()=>{const now=performance.now();delays.push(now-tick);tick=now;},10);
 stage('finish.start');f.send('measurement-finished',{rows:N,published:{artifacts:[{artifactId:id}]},pointStatus:null});
 const finishReturnMs=performance.now()-began;stage('finish.return',finishReturnMs);
 A(existingNav?.isConnected,'finishing a run rebuilt unrelated navigation nodes');
 await wait(()=>!ws.lodSlots[0]?.pending&&domPoints().some(p=>p.raw?.rowIndex===peak));
 clearInterval(timer);stage('worker.overview.ready');
 const surf=ws.plots[0],home=domPoints(),oldPath=frame.querySelector('path.dkds-scientific-curve[d]').getAttribute('d'),coldMs=performance.now()-began;
 const actual=ctx.tasks.snapshot(),homeRows=home.length,homeBounds=ws.lodSlots[0].rows[0]?.bounds;
 A(homeRows<=4*surf.lastRender.innerW+8,'overview exceeds pixel-column budget');A(home.some(p=>p.raw.y===81e-6),'hidden peak not retained');A((oldPath.match(/M/g)||[]).length===2,'gap bridged');A(home.every((p,i)=>!i||home[i-1].raw.rowIndex<p.raw.rowIndex),'source order');
 A(app.lodEngine.workerEnabled&&actual.recent.some(j=>j.task==='project-plot-rows'&&j.state==='completed'),'Scoped Worker did not complete '+JSON.stringify(actual.recent));
 // Exercise the real navigation button before a rapid pair of real box-zoom callbacks.
 stage('toolbar.zoom');frame.querySelector('[data-action="zoom-in"]').click();await wait(()=>surf.spec.getView().xDomain[0]>0);
 stage('boxes');const zoomBegan=performance.now();surf.spec.onRangeSelect({xMin:305,xMax:352,yMin:-.0001,yMax:.0001});surf.render('offline-box-A');
 surf.spec.onRangeSelect({xMin:gap-12,xMax:gap+23,yMin:-.0001,yMax:.0001});surf.render('offline-box-B');
 const expect=Array.from({length:36},(_,j)=>gap-12+j).filter(i=>i!==gap);
 const visible=()=>domPoints().map(p=>p.raw).filter(p=>p.x>=gap-12&&p.x<=gap+23);
 await wait(()=>!ws.lodSlots[0].pending&&visible().length===expect.length);
 const zoomMs=performance.now()-zoomBegan,q=visible();A(q.every((p,i)=>p.rowIndex===expect[i]&&p.x===x[expect[i]]&&p.y===y[expect[i]]),'zoom did not return original samples');
 A(q.some(p=>p.x===gap+1&&p.breakBefore),'gap row lost after zoom');
 stage('boxes.ready');const original=ctx.data.artifacts.readColumnRange(id,'pulseCurrentA',{start:gap,limit:18}),point=domPoints().find(k=>k.raw.rowIndex===peak);
 const tooltip=surf.spec.formatPointTooltip({point,index:domPoints().indexOf(point),curve:surf.lastRender.curves[0]});
 A(tooltip.some(v=>String(v).includes(String(peak+1))),'relative tooltip index');
 stage('csv.begin');const csv=app.frameCsv(0),lines=csv.split('\n');A(lines.length===N,'full CSV missing rows');A(lines[peak].endsWith(','+peak+','+String(y[peak])),'peak absent from full CSV');
 A(Number.isNaN(original.values[0])&&original.values[17]===y[peak],'raw artifact changed');
 stage('csv.done');frame.querySelector('[data-action="home"]').click();await wait(()=>!ws.lodSlots[0].pending&&domPoints().length>expect.length*2);
 stage('complete');return {rows:N,width:surf.lastRender.innerW,homeRows,zoomRows:q.length,zoomInterval:[gap-12,gap+23],peakRow1:peak+1,peak:y[peak],subpaths:(oldPath.match(/M/g)||[]).length,csvRawRows:lines.length-1,workerCompleted:actual.recent.filter(j=>j.task==='project-plot-rows'&&j.state==='completed').length,homeBounds,publishMs,tablePublishToDrawMs:coldMs+(began-publishStarted),coldMs,finishReturnMs,zoomMs,heartbeatMaxMs:Math.max(0,...delays),tooltip,hardware:false};
})()

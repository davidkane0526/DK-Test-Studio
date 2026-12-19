// The real application's grouped measurement/status handlers, with no instrument session.
(async()=>{
 const f=window.plotFixture,{app,ws}=f.ui,ctx=f.ctx,M=app.model,ids=['off-r5:a','off-r5:b','off-r5:c','off-r5:d'];
 const bar=document.querySelector('[data-dkts-plot-frame="1"]'),A=(x,m)=>{if(!x)throw Error(m);},eq=(a,b,m)=>A(JSON.stringify(a)===JSON.stringify(b),m+': '+JSON.stringify(a));
 const wait=async(t,m)=>{const end=performance.now()+5000;do{if(t())return;await new Promise(r=>setTimeout(r,8));}while(performance.now()<end);throw Error(m);};
 const graph=()=>[...bar.querySelectorAll('path.dkds-scientific-curve[d]')],refs=()=>app.frameSources(0).map(v=>v.artifactId).sort(),turn=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
 const s=M.add(app.state(),'pulse'),page=s.pages.at(-1);
 s.ui.scopedGraphs[page.id]={count:1,kinds:['xy|gateVoltageV|drainCurrentA','it','vt','raw'],sources:['','','','']};ws.plotScope='page';app.persist(s);
 const make=(id,run,value)=>ctx.data.model.createTable({
  id,name:'Synthetic grouped '+id,source:{name:'Offline fixture'},metadata:{importedSource:true,rawInstrumentResponse:false,synthetic:true,
   dataAssignments:['com.dkts.keithley-4200'],acquisition:{runId:run,timestamp:'2026-12-19T08:00:00Z'},
   dktsScope:{pageId:page.id,pageKind:'pulse',routineId:page.routineId,pageName:page.name},dktsRun:{runState:'completed'}},
  columns:[{key:'plannedXVoltageV',role:'x',values:[-1,0,1]},{key:'pulseCurrentA',role:'y',values:[-value,0,value]}]});
 const pub=(id,run,value)=>ctx.data.artifacts.publish(make(id,run+'-PMU1-'+(ids.indexOf(id)%2+1),value));
 const terminal=positions=>({rows:6,published:{artifacts:positions.map(i=>({artifactId:ids[i]}))}});
 const begin=async id=>{
  f.status={activeProjectRun:true,runId:id,run:{...app.measurementRuntime.status({summary:true}).run,running:true,state:'running',liveRows:[]}};
  ws.runPageId=page.id;f.send('measurement-started');app.openRunResults(page,id);await turn();
  f.status.saving=true;f.status.run={...f.status.run,running:false,state:'completed'};
  return document.querySelector('[data-dkts-page-item]');
 };
 A(ws.frameKinds[0]==='iv','the actual initial plot did not pick Pulse axes');
 const run='offline-group-now',nav=await begin(run);
 pub(ids[0],run,2);await turn();eq(refs(),[],'a partial publication must not be shown');A(!graph().length,'an SVG appeared before completion');
 f.status.saving=false;f.send('measurement-finished',terminal([0,1]));await turn();eq(refs(),[],'completion was accepted before members registered');
 A(!graph().length,'completed half-group appeared');pub(ids[1],run,4);
 await wait(()=>graph().length===2,'two curves did not paint after the late artifact');
 A(nav?.isConnected,'terminal refresh replaced the navigation tree');
 eq(refs(),ids.slice(0,2),'normal completion selected wrong originals');
 A(new Set(graph().map(p=>p.getAttribute('d'))).size===2,'two raw channels were confused');
 const restored='offline-group-restore',nextNav=await begin(restored);f.status.saving=false;
 f.send('measurement-finished',{rows:6,publicationDeferred:true});await turn();eq(refs(),[],'deferred confirmation must not show the previous run');
 pub(ids[2],restored,3);f.send('measurement-data-restored',terminal([2,3]));await turn();eq(refs(),[],'deferred completion displayed only the first artifact');A(!graph().length,'restored half-group prematurely drawn');
 pub(ids[3],restored,8);await wait(()=>graph().length===2,'two restored curves did not start without history click');
 eq(refs(),ids.slice(2,4),'restored data replaced the wrong run');
 A(nextNav?.isConnected,'restored result replaced the navigation tree');
 f.send('measurement-data-restored',{...terminal([0,1]),activeProjectRun:false,runId:'old-unrelated'});await turn();eq(refs(),ids.slice(2,4),'stale callback switched the current group');
 const retained=ctx.data.artifacts.readColumnRange(ids[3],'pulseCurrentA',{start:0,limit:3});eq(Array.from(retained.values),[-8,0,8],'presenting measurements changed raw rows');
 return {partialSvgBeforeComplete:0,groups:2,restored2Channels:true,rawRowsUnchanged:true,staleGroupExcluded:true,retainedNavigation:true,historyClicks:0,inputKind:ws.frameKinds[0],hardware:false};
})()

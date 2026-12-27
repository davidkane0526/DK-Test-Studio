// Isolated, synthetic GP replies via production parser/table publisher. Never
// label fixture evidence as raw instrument data; no device/network connection.
(async()=>{
 const appId='com.dkts.keithley-4200', f=window.plotFixture,{app,ws}=f.ui,ctx=f.ctx,m=app.model;
 const root=document.querySelector('#dktsKeithley4200Page'),A=(condition,msg)=>{if(!condition)throw Error(msg);};
 const pause=async()=>{await new Promise(r=>requestAnimationFrame(r));await new Promise(r=>requestAnimationFrame(r));};
 const visible=selector=>[...root.querySelectorAll(selector)].find(el=>el.getClientRects().length);
 const choose=async(role,value)=>{const el=visible('select[aria-label*="('+role+')"]');A(el,'port missing '+role);el.value=value;A(el.value===value,'port unavailable');el.dispatchEvent(new Event('change',{bubbles:true}));await pause();};
 await choose('G','PMU1-1');await choose('B','PMU1-2');await choose('D','SMU3');
 let tpl=visible('[data-action-id="library-pmu-smu-timeline"]');
 if(!tpl){root.querySelector('[data-action-id="library-pmu-smu-timeline"]')?.closest('[data-dkts-template-category]')?.querySelector('button[aria-expanded="false"]')?.click();await pause();tpl=visible('[data-action-id="library-pmu-smu-timeline"]');}
 A(tpl,'timing template missing');tpl.click();await pause();
 app.persist(m.editSteps(app.state(),{rows:[{durationUs:'200000',G:'.5',B:'-.5',D:'-.1',read:'Ig,Ib,Id'}],sampleMs:'50'}));await pause();
 const page=app.active(),compiled=m.resolveSteps(page);A(compiled.template==='pmu-smu-corun','wrong timing route '+compiled.template);
 const native=window.DKDSPluginModules.require(appId,'dkts-kxci-measurement'),d=window.DKDSPluginModules.require(appId,'measurementData');
 const run='offline-co-run-fixture',id=x=>'dkts:kxci:'+run+'-'+x;
 const inputs={pmuA:[[.5,-1e-9,.001,0],[.4,-2e-9,.002,0],[.2,3e-9,.003,0]],pmuB:[[-.5,4e-9,.0015,0],[-.4,5e-9,.0045,0]],smu:[[0,0,.05,.055,1,1,0,-2e-6,1],[0,1,.056,.06,1,1,0,-.1,1],[1,0,.10,.105,1,1,0,3e-6,1],[1,1,.106,.11,1,1,0,-.11,1]],metadata:[1,2]};
 const rows=native.corunRows(inputs,{channels:[{resource:'PMU1-1',role:'gate'},{resource:'PMU1-2',role:'body'}]});
 const runScope={pageId:page.id,routineId:page.routineId,pageName:page.name,pageKind:page.kind,settings:page,corun:{independentTimebases:true}};
 const tables=[];d.publishRun({data:{model:{createTable:t=>ctx.data.model.createTable({...t,name:'Synthetic '+t.name,source:{name:'Offline synthetic GP fixture'},metadata:{...t.metadata,rawInstrumentResponse:false,synthetic:true,importedSource:true,dktsRun:{runState:'completed',provenance:'offline-fixture'}}})},artifacts:{publish:t=>{tables.push(t);return {changed:true}}}}},{runId:run,serial:'offline-fixture',startedAt:'2026-12-28T00:01:00Z',runState:'completed',rows,scope:runScope});
 A(tables.length===3,'not 3 independent tables');
 f.status={activeProjectRun:true,runId:run,run:{...app.measurementRuntime.status().run,running:true,state:'running',totalRows:0,totalPoints:rows.length}};
 ws.runPageId=page.id;f.send('measurement-started');app.openRunResults(page,run);await pause();
 const initial=ws.frameKinds[0];
 f.status={...f.status,saving:true,run:{...f.status.run,running:false,state:'completed'}};
 for(const table of tables.slice(0,2))ctx.data.artifacts.publish(table);
 const partial=app.frameSources(0).map(r=>r.artifactId);f.status.saving=false;
 f.send('measurement-finished',{rows:rows.length,published:{artifacts:tables.map(t=>({artifactId:t.id}))}});await pause();
 const pending=app.frameSources(0).map(r=>r.artifactId);ctx.data.artifacts.publish(tables[2]);await pause();
 const sources=app.frameSources(0),kind=ws.frameKinds[0],allCurves=app.fullFrameRecords(kind,sources),summary=curves=>curves.map(c=>({signal:c.seriesSignal,points:c.points.filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)).map(p=>[p.x,p.y])}));
 const history=app.historyRuns().filter(g=>g.entries||g.runs?.some(r=>r.entries.some(e=>e.ref.artifactId===id('D')))).map(g=>g.runs.map(r=>r.entries.map(e=>e.ref.artifactId)));
 console.log('DKTS-LOD-STAGE','corun.actual',JSON.stringify({initial,kind,partial,pending,sources:sources.map(r=>r.artifactId),curves:summary(allCurves),history}));
 A(!partial.length&&!pending.length,'partially published results shown as complete');
 A(sources.length===3,'all three received artifacts must hydrate the group');
 A(kind==='xy|corunHostBeginS|drainCurrentA,drainVoltageV','wrong automatic clock: '+kind);
 const pairs=summary(allCurves);A(JSON.stringify(pairs.map(c=>c.points))===JSON.stringify([[[.05,-2e-6],[.10,3e-6]],[[.056,-.1],[.106,-.11]]]),'SMU plot must use each call start, values and order');
 const frame=root.querySelector('[data-dkts-plot-frame="1"]');
 for(let i=0;i<30&&!frame.querySelector('path.dkds-scientific-curve[d]');i++)await pause();
 const traceCount=frame.querySelectorAll('path.dkds-scientific-curve[d]').length;A(traceCount>=2,'missing actual SMU SVG data');
 const pmuKind='xy|corunPmuTimeS|gateCurrentA,bodyCurrentA';
 const plotMenu=frame.querySelector('[data-action-id="dkts-frame-kind-1"]');A(plotMenu,'plot axis menu missing');plotMenu.click();await pause();
 const item=document.querySelector('[role="menuitem"][data-item-id="kind-'+pmuKind+'"]');A(item&&item.getClientRects().length,'explicit PMU time option missing');item.click();await pause();
 A(ws.frameKinds[0]===pmuKind,'axis menu did not select PMU clock');
 const pmu=summary(app.fullFrameRecords(pmuKind,app.frameSources(0)));A(JSON.stringify(pmu.map(c=>c.points))===JSON.stringify([[[.001,-1e-9],[.002,-2e-9],[.003,3e-9]],[[.0015,4e-9],[.0045,5e-9]]]),'PMU clocks/data mis-mapped: '+JSON.stringify(pmu));
 for(let i=0;i<30&&frame.querySelectorAll('path.dkds-scientific-curve[d]').length<2;i++)await pause();
 const pmuTraces=frame.querySelectorAll('path.dkds-scientific-curve[d]').length;A(pmuTraces===2,'actual PMU SVG traces missing');
 A(app.plansFor('xy|corunPmuTimeS|drainCurrentA',sources).length===0&&app.plansFor('xy|corunHostBeginS|gateCurrentA',sources).length===0,'mixed time bases');
 A(app.plansFor('it',sources).length===0&&app.plansFor('xy|timeS|gateCurrentA,drainCurrentA',sources).length===0,'ambiguous generic time axis');
 A(history.some(g=>g.length===1&&g[0].length===3),'history split the run');
 return {initial,kind,traceCount,pmuTraces,sources:sources.map(r=>r.artifactId),smu:pairs,pmu,history,deviceUsed:false};
})()

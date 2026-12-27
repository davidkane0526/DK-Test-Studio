'use strict';
// Offline end-to-end: production host, 4200 plugin, Data Center publication events,
// D3 SVG. Only the hardware runtime status/terminal notification is simulated.
// Fixtures are marked as imported synthetic tables, never raw instrument evidence.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),{isolate}=require('../tools/verify-4200-layout.cjs');
const root=path.resolve(__dirname,'..'),host=path.resolve(process.argv[2]),src=path.join(root,'integrations/dkds-native');
const appId='com.dkts.keithley-4200';let base='http://127.0.0.1:4200';
async function run(){
 const {readSource}=require('../tools/native-plugin-source.cjs'),pkg=readSource(root);
 const zip=require(require('../tools/dkds-source.cjs').file('tools/sdk/plugin-package-codec.js')).writePackage(pkg);
 const d3=path.join(host,'node_modules/d3/dist/d3.min.js');
 // The stream mode avoids base64 copies for large unchanged assets on low-memory CI.
 let server;
 const stream=process.env.DKTS_PLOT_STATIC==='1';
 if(stream){
  const resolve=require('../tools/preview-server.cjs').resolveStaticFile;
  server=require('node:http').createServer((req,res)=>{
   const u=new URL(req.url,'http://localhost'),key=u.pathname;
   if(req.method!=='GET'){res.writeHead(405);res.end();return;}
   if(key==='/src/generated/plugins/'+appId+'.dkplugin'){res.writeHead(200,{'Content-Type':'application/zip'});res.end(zip);return;}
   const file=key.startsWith('/src/plugins/dkts-4200a/')?path.join(src,path.basename(key)):key==='/node_modules/d3/dist/d3.min.js'?d3:resolve(host,key);
   if(!file||!fs.existsSync(file)){res.writeHead(404);res.end();return;}
   const type={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'}[path.extname(file)]||'application/octet-stream';
   res.writeHead(200,{'Content-Type':type});fs.createReadStream(file).on('error',()=>res.destroy()).pipe(res);
  });await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
  base='http://127.0.0.1:'+server.address().port;
 }
 const b=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),
  ignoreDefaultArgs:['--disable-dev-shm-usage'],args:['--no-sandbox','--disable-gpu','--no-zygote','--single-process','--js-flags=--max-old-space-size=64']});
 const mobile=process.env.DKTS_PLOT_MOBILE==='1';
 const c=await b.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:800},
  hasTouch:mobile,isMobile:mobile,deviceScaleFactor:1,serviceWorkers:'block'}),blocked=[],errors=[];
 try{
  if(stream){
   await c.route('**/*',r=>new URL(r.request().url()).origin===base&&r.request().method()==='GET'?r.continue():(blocked.push([r.request().method()]),r.abort()));
   await c.routeWebSocket('**/*',ws=>{blocked.push(['WebSocket']);return ws.close();});
  }else{
   await isolate(c,host,blocked);
   await c.route(base+'/node_modules/d3/dist/d3.min.js',r=>r.fulfill({path:d3,contentType:'application/javascript'}));
   await c.route(base+'/src/generated/plugins/'+appId+'.dkplugin',r=>r.fulfill({body:zip,contentType:'application/zip'}));
   await c.route(base+'/src/plugins/dkts-4200a/*',r=>{
    const file=path.join(src,path.basename(new URL(r.request().url()).pathname));return fs.existsSync(file)?r.fulfill({path:file}):r.abort();
   });
  }
  await c.addInitScript(({appId})=>{
   const fixture={};window.plotFixture=fixture;let registry;
   Object.defineProperty(window,'DKDSPluginModules',{configurable:true,get(){return registry;},set(raw){
    registry={...raw,define(id,name,mod,opts){
     if(id===appId&&name==='panelContext'){
      const original=mod;mod={...mod,create(...args){const r=original.create(...args);fixture.ui=r;return r;}};
     }
     if(id===appId&&name==='measurementRuntime'){
      const original=mod;mod={...mod,createRuntime(ctx,options){
       const r=original.createRuntime(ctx,options),status=()=>Object.assign({},r.status(),fixture.status);
       fixture.ctx=ctx;fixture.send=(event,details)=>options.onChange({event,...status(),...details});
       return {...r,status};
      }};
     }
     return raw.define(id,name,mod,opts);
    }};
   }});
  },{appId});
  const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));
  await p.goto(base+'/src/index.html'+(mobile?'?reactNative=1':''));const panel=p.locator('#dktsKeithley4200Page');
  await panel.locator('[data-dkts-template-tree]').first().waitFor({state:'attached',timeout:15000});
  await p.waitForFunction(()=>window.plotFixture?.ui?.ws?.plots?.length===4);
  const before=await p.evaluate(({appId})=>{
   const f=window.plotFixture,{app,ws}=f.ui,model=app.model,ctx=f.ctx;
   const s=model.add(app.state(),'pulse'),page=s.pages.at(-1);f.page=page;f.runId='offline-fixture-pmu';
   s.ui.scopedGraphs[page.id]={count:2,kinds:['xy|gateVoltageV|drainCurrentA','it','vt','raw'],sources:['','','','']};
   ws.plotScope='page';app.persist(s);
   const activate=ws.frameKinds[0],pub=(id,run,n)=>{
    const a=ctx.data.model.createTable({id,name:'Synthetic offline plot ('+id+')',semanticType:'science.transport.iv',
     source:{name:'Synthetic offline fixture; not an instrument'},metadata:{synthetic:true,importedSource:true,rawInstrumentResponse:false,dataAssignments:[appId],
      acquisition:{runId:run,timestamp:'2026-12-01T00:00:00Z'},dktsScope:{pageId:page.id,pageKind:'pulse',routineId:page.routineId,pageName:page.name},
      dktsRun:{runState:'completed'}},columns:[{key:'plannedXVoltageV',name:'Vp set',role:'x',values:[-1,0,1]},
      {key:'pulseVoltageV',name:'Vp read',values:[-.9,0,.9]},{key:'pulseCurrentA',name:'Ip',role:'y',values:[-n*1e-9,0,n*1e-9]}]});
    return ctx.data.artifacts.publish(a);
   };
   f.pub=pub;
   const run=f.runId;f.status={activeProjectRun:true,runId:run,run:{...app.measurementRuntime.status().run,running:true,state:'running',liveRows:[]}};
   const archived='offline:static';pub(archived,'archived-PMU1-1',3);
   app.saveGraphSetting(1,'kind','iv');app.saveGraphSetting(1,'source',archived);
   ws.runPageId=page.id;f.send('measurement-started');app.openRunResults(page,run);
   const redraws=ws.plots.map(()=>0);
   const original=ws.plots.map((plot,index)=>{const fn=plot.requestRender;plot.requestRender=function(reason){
    if(reason==='measurement-batch')redraws[index]++;return fn?.call(this,reason);};return fn;});
   f.status.run.totalRows=1;f.status.run.totalPoints=6;
   try{f.send('measurement-progress');}
   finally{ws.plots.forEach((plot,index)=>{plot.requestRender=original[index];});}
   f.status={...f.status,saving:true,run:{...f.status.run,state:'completed',running:false}};
   pub('off:a',run+'-PMU1-1',1);return {activate,redraws,staticFrames:app.frameSources(1).map(r=>r.artifactId),mid:app.frameSources(0).map(r=>r.artifactId)};
  },{appId});
  assert.equal(before.activate,'iv','actual page activation selects Pulse axes');assert.deepEqual(before.mid,[],'a partial publication must not masquerade as the completed run');
  assert.deepEqual(before.redraws,[1,0,0,0],'the real progress callback repaints only the following visible frame');
  assert.deepEqual(before.staticFrames,['offline:static'],'the pinned historical chart still owns its selected record');
  const finished=await p.evaluate(()=>{
   const f=window.plotFixture,{app,ws}=f.ui;f.status.saving=false;
   f.send('measurement-finished',{rows:6,published:{artifacts:['off:a','off:b'].map(artifactId=>({artifactId}))},pointStatus:null});
   const pending=app.frameSources(0).map(r=>r.artifactId);f.pub('off:b',f.runId+'-PMU1-2',2);
   return {pending,kind:ws.frameKinds[0],records:app.frameSources(0).map(r=>r.artifactId),counts:app.curves(ws.frameKinds[0],app.frameSources(0)).map(row=>row.points.length)};
  });
  assert.deepEqual(finished.pending,[]);assert.equal(finished.kind,'iv');assert.deepEqual(finished.records.sort(),['off:a','off:b']);assert.deepEqual(finished.counts,[3,3]);
  await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const frame=panel.locator('[data-dkts-plot-frame="1"]'),traces=frame.locator('path.dkds-scientific-curve[d]');
  await traces.nth(1).waitFor({state:'attached',timeout:4500});
  const lines=await traces.evaluateAll(rows=>rows.map(r=>r.getAttribute('d')));
  assert.equal(lines.length,2);assert.match(await frame.innerText(),/脉冲电压|Pulse voltage/);
  assert.ok(lines.every(d=>d.includes('L')));assert.equal(new Set(lines).size,2);
  // A real template click and production finish notifier; simulation only. Publish
  // the table as an explicitly imported fixture, never as acquired instrument data.
  const tpl=panel.locator('[data-action-id="library-pe-loop"]');
  // Phones start on a compact rail: open the navigation exactly as a user does.
  const compactRail=panel.locator('[data-dkts-nav-open="false"] [data-dkts-nav-toggle]');
  if(!await tpl.isVisible()&&await compactRail.count())await compactRail.first().click();
  const folded=tpl.locator('xpath=ancestor::*[@data-dkts-template-category][1]').locator('button[aria-expanded="false"]');
  if(!await tpl.isVisible()&&await folded.count())await folded.first().click();
  await tpl.click();
  const quality=await p.evaluate(({appId})=>{
   const f=window.plotFixture,{app,ws}=f.ui,ctx=f.ctx,model=app.model,page=app.state().pages.find(x=>x.id===app.state().activeId);
   const data=window.DKDSPluginModules.require(appId,'measurementData'),kxci=window.DKDSPluginModules.require(appId,'dkts-kxci-measurement');
   const pe={...page.timing.peLoop,rateHz:1e5,windows:model.peProgram(page.timing.peLoop).windows};
   const rows=kxci.parsePulseBlock(Array.from({length:601},(_,i)=>{
    const us=10*i,w=pe.windows.find(w=>us>=w.startUs&&us<=w.stopUs),sg=w?.name==='P'?1:w?.name==='N'?-1:0;
    return [sg, i===125?.005:sg*1e-6,i/1e5,i===125?'00065537':'0'].join(',');
   }).join(';'),{resource:'PMU1-1',role:'gate',waveform:true,arb:true},0);
   const out=data.peLoopSummary(rows,pe),metadata=data.peLoopMetadata(out),run='offline-unverified-pe';
   const table=ctx.data.model.createTable({id:'offline:pe-quality',name:'Synthetic P-E window quality',source:{name:'Offline test fixture; not instrument data'},
    semanticType:'science.transport.iv',metadata:{synthetic:true,importedSource:true,rawInstrumentResponse:false,dataAssignments:[appId],peLoop:metadata,
     acquisition:{runId:run,timestamp:'2026-12-27T00:00:00Z'},dktsScope:{pageId:page.id,pageKind:'pulse',routineId:page.routineId,pageName:page.name},dktsRun:{runState:'completed'}},
    columns:[{key:'peFieldKVcm',name:'E',unit:'kV/cm',role:'x',values:rows.map(r=>out.fieldOf(r)??NaN)},
     {key:'pePolarizationUCcm2',name:'P',unit:'µC/cm²',role:'y',values:rows.map(r=>out.polarizationOf(r)??NaN)},
     {key:'pulseCurrentA',name:'Fixture current',unit:'A',values:rows.map(r=>r.pulseCurrentA)}]});
   ctx.data.artifacts.publish(table);
   f.status={...f.status,runId:run,run:{...f.status.run,state:'completed',running:false}};
   ws.runPageId=page.id;f.send('measurement-finished',{rows:rows.length,published:{artifacts:[{artifactId:table.id}]},peLoop:metadata,pointStatus:null});
   return {selected:model.templateOf(page),rows:table.rowCount,windows:metadata.incompleteWindows,pr:metadata.prUcPerCm2,
    negativeBranchAvailable:Number.isFinite(out.polarizationOf(rows[425])),status:document.getElementById('statusBarMessage')?.textContent};
  },{appId});
  assert.equal(quality.selected,'pe-loop');assert.equal(quality.rows,601);assert.deepEqual(quality.windows,['P']);assert.equal(quality.pr,null);
  assert.ok(quality.negativeBranchAvailable);assert.match(quality.status,/未计算完整回线.*窗口：P|full loop unavailable.*in P/);
  console.log('P-E quality fixture:',JSON.stringify(quality));
  assert.deepEqual(errors,[]);assert.ok(!blocked.some(([method])=>method==='WebSocket'||method==='POST'));
  console.log(JSON.stringify({mobile,before,finished,svgPaths:lines.length,distinctTraces:new Set(lines).size,historyClicks:0,deviceUsed:false}));
 }finally{await c.close();await b.close();server?.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});

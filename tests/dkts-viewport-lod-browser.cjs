'use strict';
// Source-only browser acceptance, after tools/build-same-source-preview.cjs.
// Does not open existing profiles and does not issue device or LAN commands.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright'),{createServer}=require('../tools/preview-server.cjs');
const checkNarrowScientificNavigation=require('./helpers/scientific-navigation-touch.cjs');
(async()=>{
 const root=path.resolve(process.argv[2]||'.');
 assert(fs.existsSync(path.join(root,'src/index.html')),'Pass the staged renderer folder (containing src/index.html).');
 const pkg=JSON.parse(fs.readFileSync(path.join(root,'src/plugins/dkts-4200a/plugin.json'),'utf8'));assert(pkg.tasks.some(t=>t.id==='project-plot-rows'));
 const fixture=name=>fs.readFileSync(path.join(__dirname,'helpers',name),'utf8'),sv=createServer(root,{hardwareOutput:false});
 await new Promise((r,j)=>sv.once('error',j).listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+sv.address().port;
 let browser;try{
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--disable-background-networking','--disable-quic','--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
  for(const mobile of (process.argv.includes('--compaction-only')||process.argv.includes('--oversized-only')||process.argv.includes('--pe-live-only')||process.argv.includes('--timing-budget-only')||process.argv.includes('--idle-hold-only')||process.argv.includes('--corun-only'))?[false]:[false,true])for(const scenario of process.argv.includes('--corun-only')?['corun']:process.argv.includes('--idle-hold-only')?['idle-hold']:process.argv.includes('--timing-budget-only')?['timing-budget']:process.argv.includes('--pe-live-only')?['pe-live']:process.argv.includes('--oversized-only')?['oversized']:process.argv.includes('--compaction-only')?['compaction']:process.argv.includes('--progress-only')?['progress']:mobile?['archive','live']:['archive','live','grouped','progress']){
   const live=scenario==='live',grouped=scenario==='grouped',archive=scenario==='archive';
   const c=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:800},isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'}),errors=[];
   try{
    await c.route('**/*',r=>{const u=new URL(r.request().url());return ['data:','blob:'].includes(u.protocol)||u.origin===origin&&r.request().method()==='GET'?r.continue():r.abort();});
    await c.routeWebSocket('**/*',r=>r.close());
    await c.addInitScript({content:fixture('viewport-instrument-hook.js')});const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.text().startsWith('DKTS-LOD-STAGE'))console.log(m.text());});
    await p.goto(origin+'/src/index.html'+(mobile?'?reactNative=1':''));
    await p.waitForFunction(()=>window.plotFixture?.ui?.ws?.plots?.length===4,null,{timeout:30000});
    if(!process.argv.includes('--startup-overlap')){
     await p.waitForFunction(()=>window.DKDSPlugins?.startupState?.().deferredPending===false,null,{timeout:25000});
     await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    }else await p.evaluate(()=>{window.DKTS_MEASUREMENT_IMMEDIATE=true;});
    if(scenario==='pe-live'){
     const template=p.locator('#dktsKeithley4200Page [data-action-id="library-pe-loop"]');
     const fold=template.locator('xpath=ancestor::*[@data-dkts-template-category][1]').locator('button[aria-expanded="false"]');
     if(!await template.isVisible()&&await fold.count())await fold.first().click();
     await template.click();
    }
    const data=await p.evaluate(fixture(scenario==='corun'?'viewport-corun.js':scenario==='idle-hold'?'mixed-timing-idle-hold.js':scenario==='timing-budget'?'mixed-timing-budget.js':scenario==='pe-live'?'viewport-live-pe.js':scenario==='oversized'?'viewport-live-oversized.js':scenario==='compaction'?'viewport-live-compaction.js':scenario==='progress'?'viewport-plot-progress.js':live?'viewport-live-mount.js':grouped?'viewport-grouped-measurement.js':'viewport-lod-mount.js'));
    if(archive){
     const prior=await p.evaluate(()=>{const x=window.plotFixture.ui.ws.plots[0].spec.getView().xDomain;return x[1]-x[0];});
     if(mobile){
      const cdp=await c.newCDPSession(p);
      try{data.navigation=await checkNarrowScientificNavigation({evaluate:(fn,arg)=>p.evaluate(fn,arg),send:(method,params)=>cdp.send(method,params)});}
      finally{await cdp.detach();}
     }else{
      await p.locator('[data-dkts-plot-frame="1"] [data-action="zoom-in"]').click();
      await p.waitForFunction(prev=>{const x=window.plotFixture.ui.ws.plots[0].spec.getView().xDomain;return x[1]-x[0]<.99*prev;},prior);
     }
    }
    if(archive&&!mobile)data.dataCenter=await p.evaluate(fixture('viewport-data-center-reveal.js'));
    assert.deepEqual(errors,[]);console.log(JSON.stringify({entry:'src/index.html',mobile,scenario,data}));
   }finally{await c.close();}
  }
 }finally{await browser?.close();sv.closeAllConnections();sv.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

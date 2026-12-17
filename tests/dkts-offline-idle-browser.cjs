'use strict';
// DKTS_CHROMIUM=/path/to/chrome node tests/dkts-offline-idle-browser.cjs /path/to/preview/host
// Exercise both hosts beyond the 8-second initial update timer. All network
// requests are intercepted; even an attempted external fetch fails this test.
const {chromium}=require('playwright'),path=require('node:path'),assert=require('node:assert/strict');
const {isolate}=require('../tools/verify-4200-layout.cjs');
const host=path.resolve(process.argv[2]);
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.DKTS_CHROMIUM,args:['--disable-dev-shm-usage']});
 try{
  const all=await Promise.all([false,true].map(async touch=>{
   const context=await browser.newContext({viewport:touch?{width:940,height:627}:{width:1591,height:900},hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
   const blocked=[],errors=[],attempts=[];
   await isolate(context,host,blocked);
   const page=await context.newPage();
   page.on('request',r=>{const u=new URL(r.url());if(u.host!=='127.0.0.1:4200')attempts.push([u.hostname,u.pathname.slice(0,110)]);});
   page.on('pageerror',err=>errors.push(err.message));
   await page.goto('http://127.0.0.1:4200/src/index.html'+(touch?'?reactNative=1':''));
   await page.locator('#dktsKeithley4200Page [data-dkts-template-tree]').first().waitFor({state:'attached',timeout:10000});
   const webClient=await page.evaluate(()=>window.electronAPI?.isWebClient);
   await page.waitForTimeout(10000);
   await context.close();return {touch,webClient,attempts,blocked,errors};
  }));
  console.log(JSON.stringify(all));
  for(const row of all){assert.equal(row.webClient,true);assert.deepEqual(row.errors,[]);assert.deepEqual(row.blocked,[]);}
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

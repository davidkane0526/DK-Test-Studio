'use strict';
// An integration fixture, not native signing evidence. The actual compiled Core,
// active 4200A workbench, eight-second startup timer, public owner-scoped facade,
// registry and visible Plugin Manager card are real. Only the I/O endpoint for
// check/cancel is a held, offline, no-authority test double. No ZIP is created
// by this UI, no host is contacted and no device or release signer is available.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const cwd=process.cwd(),{verify}=require(path.join(cwd,'tests/dkts-offline-replay.cjs'));
const {isolate}=require(path.join(cwd,'tools/verify-4200-layout.cjs'));
const {chromium}=require(require.resolve('playwright',{paths:[cwd]}));
const id='com.dkts.keithley-4200', running=process.env.DKTS_PROOF_RUNNING, target='0.8.999', digest='a'.repeat(64);
function gate(){let release;const wait=new Promise(r=>{release=r;});return {wait,release};}
function until(p,label,ms=20000){
 let timer;return Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('No '+label)),ms);})])
 .finally(()=>clearTimeout(timer));
}
async function exercise(browser,host,mode,expected){
 const context=await browser.newContext({viewport:{width:1591,height:900},serviceWorkers:'block',acceptDownloads:false});
 const reads=[],decisions=[],errors=[],blocked=[];
 const entered=gate(),read=gate(),offered=gate(),decide=gate(),settled=gate();
 try{
  await isolate(context,host,blocked);
  await context.exposeBinding('dktsProofBoundary',async(_,req)=>{
   const scope=req.scope;
   assert.ok(scope&&typeof scope.projectId==='string'&&scope.projectId&&typeof scope.tabId==='string'&&scope.tabId);
   assert.equal(scope.pluginId,id);assert.equal(scope.version,running);assert.equal(scope.activityId,'dkts-keithley-4200');
   if(req.operation==='check'){
    assert.deepEqual(Object.keys(req).sort(),['operation','scope']);reads.push(scope);entered.release();
    await read.wait;if(mode==='fault')throw Error('FIXTURE_SIGNATURE_UNAVAILABLE');
    return {id,version:target,sha256:digest,pendingVersion:''};
   }
   assert.equal(req.operation,'install');assert.deepEqual(Object.keys(req).sort(),['operation','scope','sha256','version']);
   assert.equal(req.version,target);assert.equal(req.sha256,digest);assert.deepEqual(scope,reads[0]);
   decisions.push({version:req.version,scope:scope.activityId});offered.release();await decide.wait;settled.release();
   return {cancelled:true}; // never install and never approve
  });
  await context.addInitScript(()=>{
   const messages=[];Object.defineProperty(window,'dktsProofMessages',{value:messages});
   document.addEventListener('DOMContentLoaded',()=>{
    const node=document.getElementById('statusBarMessage');
    if(node)new MutationObserver(()=>messages.push(node.textContent)).observe(node,{childList:true,subtree:true,characterData:true});
   },{once:true});
   Object.defineProperty(window,'electronAPI',{configurable:true,get:()=>undefined,set:browserAPI=>{
    // Keep the standard inert browser file/measurement/network implementation.
    // This fixture specifically mounts the desktop card, while providing no
    // Electron/Tauri/ReactNative process, disk selector, installer or shell.
    const transport={...browserAPI,isWebClient:false,officialDktsUpdateAvailable:()=>true,officialDktsUpdate:req=>window.dktsProofBoundary(req)};
    Object.defineProperty(window,'electronAPI',{value:transport,writable:false,configurable:false});
   }});
  });
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:4200/src/index.html',{waitUntil:'load'});
  await page.locator('#dktsKeithley4200Page [data-dkts-template-tree]').first().waitFor({state:'attached',timeout:20000});
  // The real manager navigation may be in the overflow at this viewport;
  // its published open entry point routes to the same real page. All update
  // decisions themselves must come from trusted browser pointer clicks.
  const opener=page.locator('#pluginManagerBtn');
  if(await opener.isVisible())await opener.click();else await page.evaluate(()=>window.DKDSPluginManagerUI.open());
  const card=page.locator('.plugin-manager-card[data-plugin-id="com.dkts.keithley-4200"]');
  const button=card.locator('button[data-plugin-action$="check-update"]');
  await button.waitFor({state:'visible',timeout:12000});assert.equal(await button.count(),1);
  assert.ok((await card.locator('.plugin-card-id').innerText()).endsWith('v'+running),'visible card version mismatch');
  await until(entered.wait,'actual timed background lookup');assert.equal(reads.length,1);
  assert.equal(decisions.length,0);
  if(mode!=='automatic'){await button.click();await button.click();assert.equal(reads.length,1);assert.equal(decisions.length,0);}
  read.release();
  const status=(re)=>page.waitForFunction(needle=>window.dktsProofMessages.some(s=>new RegExp(needle,'i').test(s))||
    new RegExp(needle,'i').test(document.getElementById('statusBarMessage').textContent),re,{timeout:6000});
  if(mode==='fault'){
   await status('FIXTURE_SIGNATURE_UNAVAILABLE');assert.equal(decisions.length,0);
  }else if(mode==='overlap'&&expected==='promoted'){
   await until(offered.wait,'single native decision request',6000);
   // A third trusted click while that one pending decision is open must
   // not spawn a second native request or replay the later cancellation.
   await button.click();assert.equal(decisions.length,1);
   decide.release();await until(settled.wait,'explicit cancelled result');
  }else{
   await status('有新版本|update available');assert.equal(decisions.length,0);
  }
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  assert.equal(reads.length,1);
  assert.equal(decisions.length,mode==='overlap'&&expected==='promoted'?1:0);
  assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
  console.log('PASS ACTUAL BROWSER CARD: '+JSON.stringify({expected,mode,owner:id,running,reads:reads.length,decisions:decisions.length,
   nativeAuthority:false,externalTraffic:blocked.length,source:'compiled pinned Core + real plugin; I/O cancellation fixture'}));
 }finally{read.release();decide.release();await context.close();}
}
async function main(){
 const [dir,expected]=process.argv.slice(2);
 assert.ok(expected==='lost'||expected==='promoted');
 const host=verify(path.resolve(dir));
 assert.deepEqual(fs.readFileSync(path.join(host,'src/plugins/dkts-4200a/plugin-update.js')),
  fs.readFileSync(path.join(cwd,'integrations/dkds-native/plugin-update.js')));
 const browser=await chromium.launch({headless:true,executablePath:process.env.DKTS_CHROMIUM||undefined,args:['--disable-background-networking','--disable-sync','--no-first-run']});
 try{
  if(expected==='lost'){await exercise(browser,host,'overlap',expected);}
  else for(const mode of ['automatic','overlap','fault'])await exercise(browser,host,mode,expected);
 }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});

'use strict';
// Same-source browser UI only. The project and bytes below are explicit
// fixtures. All requests are intercepted; no device or model is connected.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {isolate}=require('../tools/verify-4200-layout.cjs'),{verify}=require('./dkts-offline-replay.cjs');
const runId='offline-bench-fixture',selector='#dktsKeithley4200Page [data-action-id="dkts-history-bench-evidence"]';
async function seed(runId){
 const owner='com.dkts.keithley-4200',kernel=window.DKDSKernel;
 const plugin=window.DKDSPluginModules,model=plugin.require(owner,'model'),original=plugin.require(owner,'measurementData'),bench=plugin.require(owner,'benchEvidence');
 const info=await kernel.call('dkts.list'),page=info.pages[0],published=[];
 const ctx={data:{model:window.DKDSData,artifacts:{publish:a=>{published.push(a);return {changed:true};}}}};
 const raw='+.12345678901234567,1.0000000000000003E-9,0,00007,-.001,-1E-9,.000003,0x00000004';
 const count=4097, rows=plugin.require(owner,'dkts-kxci-measurement').parsePulseBlock(
  Array(count).fill(raw).join(';'),{fields:'VH,IH,TH,SH,VL,IL,TL,SL',resource:'PMU1-1',role:'drain'},0);
 const scope={pageId:page.id,pageName:'OFFLINE FIXTURE (not acquired)',routineId:page.routineId,pageKind:'pulse',savedColumns:['pulseCurrentA']};
 const {artifactId}=original.publishRun(ctx,{runId,benchRunId:runId,rows,serial:'SIMULATED',runState:'completed',scope,
  startedAt:'2026-12-18T00:00:00.000Z',finishedAt:'2026-12-18T00:01:00.000Z'});
 const recorder=bench.createRecorder();
 const bytes=btoa('SIMULATED REJECTED '+String.fromCharCode(0,255));
 recorder.observe({sequence:1,command:'SP',sentAt:'2026-12-18T00:00:02.000Z',durationMs:10,transport:'rejected-prefix',wire:bytes,byteCount:21});
 bench.publish(ctx,bench.finish({runId,description:{name:'OFFLINE FIXTURE (not acquired)'},
  run:{state:'failed',shutdown:'commands-sent',error:'SIMULATED failure',totalRows:count,totalPoints:count+1,
   startedAt:'2026-12-18T00:00:00.000Z',finishedAt:'2026-12-18T00:01:00.000Z'},scope,equipment:bench.equipment(null),
  recorder,pluginVersion:'OFFLINE browser fixture'}),[artifactId]);
 for(const artifact of published){
  const result=await kernel.call('data.artifacts.upsert',{artifact,label:'OFFLINE FIXTURE (not acquired)'});
  if(result?.ok===false)throw Error(JSON.stringify(result));
 }
 return {id:artifactId,raw,bytes,count,report:bench.artifactId(runId),modelName:model.initial().pages[0].kind};
}
async function roundTrip(){
 const kernel=window.DKDSKernel;let saved=null;
 const handle={name:'Bench offline fixture.dkds.json',async createWritable(){
  return {async write(bytes){saved=new File([bytes],handle.name,{type:'application/json'});},async close(){}};
 },async getFile(){return saved;}};
 window.showSaveFilePicker=async()=>handle;window.showOpenFilePicker=async()=>[handle];
 const saving=kernel.call('project.save');
 for(let i=0;i<30&&document.querySelector('#projectSaveChoiceDialog').classList.contains('hidden');i++)
  await new Promise(resolve=>requestAnimationFrame(resolve));
 document.querySelector('#projectSaveCurrentBtn').click();await saving;
 if(!saved?.size||!await kernel.call('project.open'))throw Error('Project archive failed');
 return saved.size;
}
async function exportOne(page,touch){
 const button=page.locator(selector).first();
 await button.waitFor({state:'visible',timeout:8000});
 const download=page.waitForEvent('download',{timeout:8000});
 if(touch)await button.tap();else await button.click();
 const file=await download;
 const bytes=await fs.readFile(await file.path());
 const receipt=JSON.parse(bytes.toString('utf8'));assert.ok(bytes.byteLength>=800000);
 assert.match(file.suggestedFilename(),/_evidence\.json$/);
 return {receipt,bytes:bytes.byteLength};
}
async function main(){
 if(process.argv.length!==3)throw Error('Usage: node tests/dkts-bench-evidence-browser.cjs PREVIEW_DIR');
 const host=verify(path.resolve(process.argv[2])),{chromium}=require('playwright');
 const browser=await chromium.launch({executablePath:process.env.DKTS_CHROMIUM||undefined,
  args:['--disable-dev-shm-usage','--disable-gpu','--renderer-process-limit=1','--disable-background-networking','--disable-sync']});
 try{
  for(const touch of [false,true]){
   const blocked=[],ctx=await browser.newContext({viewport:touch?{width:960,height:640}:{width:1440,height:900},
    hasTouch:touch,isMobile:touch,serviceWorkers:'block',acceptDownloads:true});
   try{
    await isolate(ctx,host,blocked);
    const page=await ctx.newPage();
    await page.goto('http://127.0.0.1:4200/src/index.html'+(touch?'?reactNative=1':''),{waitUntil:'load'});
    await page.locator('#dktsKeithley4200Page [data-dkts-template-tree]').first().waitFor({state:'attached',timeout:16000});
    const fixture=await page.evaluate(seed,runId);
    const {receipt:first,bytes}=await exportOne(page,touch);
    assert.equal(first.runId,runId);assert.equal(first.coverage.rowsExported,fixture.count);assert.equal(first.diagnostics.entries[0].responseBase64,fixture.bytes);
    assert.equal(first.shutdown.physicalConfidence,'unknown');assert.ok(first.tables[0].rawCsv.includes(fixture.raw));
    const projectBytes=await page.evaluate(roundTrip),{receipt:second}=await exportOne(page,touch);assert.ok(projectBytes>0);
    for(const key of ['runId','coverage','settings','tables','diagnostics','shutdown']){
     if(key==='tables')assert.deepEqual(first.tables.map(({revision,...t})=>t),second.tables.map(({revision,...t})=>t));
     else assert.deepEqual(first[key],second[key]);
    }
    const state=await page.evaluate(()=>window.DKDSKernel.call('dkts.status'));
    assert.equal(state.connection,'disconnected');assert.equal(state.run,null);assert.deepEqual(blocked,[]);
    console.log(JSON.stringify({touch,actualClick:true,actualDownload:true,projectBytes,evidenceBytes:bytes,rowCount:first.coverage.rowsExported,blocked:blocked.length}));
   }finally{await ctx.close();}
  }
 }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});

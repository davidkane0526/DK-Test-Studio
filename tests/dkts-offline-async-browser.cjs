'use strict';
// Synthetic pages only. No listener, device session, real Agent, or remote MCP.
// Reuse the exact staged host check and block requests outside its local assets.
const assert=require('node:assert/strict'),path=require('node:path');
const {verify}=require('./dkts-offline-replay.cjs');
const {isolate}=require('../tools/verify-4200-layout.cjs');

async function proof(browser,host,source){
 const touch=source==='ai-agent',blocked=[],errors=[];
 const context=await browser.newContext({viewport:touch?{width:940,height:627}:{width:1591,height:900},
  hasTouch:touch,isMobile:touch,serviceWorkers:'block',acceptDownloads:false});
 try{
  await isolate(context,host,blocked);
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:4200/src/index.html'+(touch?'?reactNative=1':''),{waitUntil:'load'});
  await page.locator('#dktsKeithley4200Page [data-dkts-template-tree]').first().waitFor({state:'attached',timeout:9000});
  const evidence=await page.evaluate(async source=>{
   const kernel=window.DKDSKernel,base='dkts.offline_simulation_',owner='com.dkts.keithley-4200';
   const check=(ok,message)=>{if(!ok)throw Error(message);};
   const denied=async fn=>{try{await fn();}catch{return;}throw Error('unexpectedly accepted a stale or unauthorized request');};
   const delay=ms=>new Promise(done=>setTimeout(done,ms));
   let serial=0;
   const ask=async(key,args={},channel=source)=>{
    if(channel!=='mcp'||!key.startsWith('dkts.'))return kernel.call(key,args,{source:channel});
    const reply=await window.DKDSMcpRuntime.handle(JSON.stringify({id:++serial,jsonrpc:'2.0',method:'tools/call',
     params:{name:kernel.get(key).mcpName,arguments:args}}));
    if(reply.error||reply.result.isError)throw Error(reply.error?.message||reply.result.content[0].text);
    return reply.result.structuredContent;
   };
   const cursor=({tabId,revision})=>({tabId,revision}),ref=o=>({...cursor(o.basis),simulationId:o.simulationId});
   const snapshot=()=>JSON.stringify(window.DKDSPlugins.project.serialize()[owner]);
   const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
   const begin=args=>ask(base+'begin',args),status=id=>ask(base+'status',id),cancel=id=>ask(base+'cancel',id);
   const poll=async(id,ready)=>{
    const start=performance.now();
    do{
     await delay(50);const result=await status(id);
     if(ready(result))return result;
     check(result.state==='running','premature terminal');
    }while(performance.now()-start<6000);
    throw Error('no timer progress');
   };
   for(const action of ['begin','status','cancel']){
    const tool=kernel.get(base+action);
    check(tool.readOnly===(action==='status')&&tool.destructive!==tool.readOnly&&!tool.network&&!tool.filesystem,'tool scope');
   }
   await ask('project.new',{title:'Synthetic timeline fixture'});
   const initial=await ask('dkts.device_list');
   const d=await ask('dkts.device_create',{...cursor(initial),name:'Synthetic fixture',templateId:'output'});
   const p=await ask('dkts.page_create',{...cursor(d),routineId:d.routineId,templateId:'dc'});
   const saved=snapshot(),output={...cursor(p),pageId:d.pageId},dc={...cursor(p),pageId:p.pageId};
   const expected=args=>ask('dkts.offline_simulate',{...args,scenario:'full'});
   const oracle=await expected(output),first=await begin(output),id=ref(first);
   check(first.received===0&&first.expected===33&&first.state==='running'&&!first.canExecute,'begin');
   await denied(()=>begin(output));
   await denied(()=>ask(base+'cancel',id,source==='mcp'?'ai-agent':'mcp'));
   const middle=await poll(id,row=>row.received>0);
   check(middle.state==='running'&&middle.received<33,'did not observe asynchronous progress');
   const stopped=await cancel(id);
   check(stopped.state==='cancelled'&&stopped.received>=middle.received&&stopped.received<33&&
    stopped.missing===33-stopped.received&&same(stopped.samples,oracle.samples.slice(0,stopped.received)),'prefix not preserved');
   await delay(550);check(same(await status(id),stopped)&&same(await cancel(id),stopped),'late delivery or duplicate cancel');
   const next=ref(await begin(dc));
   await denied(()=>status(id));await denied(()=>cancel(id));
   const completed=await poll(next,row=>row.state==='completed');
   check(completed.received===11&&!completed.missing&&same(completed.samples,(await expected(dc)).samples),'natural completion');
   check(same(await cancel(next),completed),'cancel modified a completed result');
   check(saved===snapshot()&&same(cursor(await ask('dkts.device_list')),cursor(p)),'task state reached the project');
   const beforeEdit=ref(await begin(output));
   const edit=await ask('dkts.page_create',{...cursor(p),routineId:d.routineId,templateId:'time'});
   await denied(()=>cancel(beforeEdit));await denied(()=>status(beforeEdit));
   const beforeSwitch=ref(await begin({...cursor(edit),pageId:d.pageId}));
   await ask('project.new',{title:'Other synthetic project'});
   await denied(()=>status(beforeSwitch));await denied(()=>cancel(beforeSwitch));
   await ask('project.switch',{id:edit.tabId});
   await denied(()=>status(beforeSwitch));await denied(()=>cancel(beforeSwitch));
   const logs=(await ask('commands.history',{limit:128})).filter(row=>row.command.id.startsWith(base));
   check(logs.some(row=>row.command.id===base+'cancel'&&row.status==='completed')&&
    logs.every(row=>!row.replayable&&row.destructive===(row.command.id!==base+'status')&&!row.outputs.length),
    'unexpected history or replay access');
   check(!/fixtureIdA|simulationId|offline-simulation-task/.test(snapshot()),'persisted simulation');
   const s=await ask('dkts.status'),artifacts=(await ask('data.artifacts.list')).length;
   check(s.connection==='disconnected'&&!s.run&&!s.authorization.active&&!artifacts,'created a run, authorization, or measurement');
   return {source,empty:first.received,inProgress:middle.received,cancelled:stopped.received,missing:stopped.missing,
    full:completed.received,terminalStable:true,editRevoked:true,switchRevoked:true,grant:false,artifacts};
  },source);
  assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
  return {...evidence,errors,blocked};
 }finally{await context.close();}
}
async function main(){
 if(process.argv.length!==3)throw Error('Usage: node tests/dkts-offline-async-browser.cjs PREVIEW_DIR');
 const host=verify(path.resolve(process.argv[2])),{chromium}=require('playwright');
 const browser=await chromium.launch({headless:true,executablePath:process.env.DKTS_CHROMIUM||undefined,
  args:['--disable-background-networking','--disable-features=Translation','--disable-sync','--disable-breakpad','--no-first-run']});
 try{
  const evidence=[];
  for(const source of ['mcp','ai-agent'])evidence.push(await proof(browser,host,source));
  console.log(JSON.stringify({chromium:browser.version(),evidence},null,2));
 }finally{await browser.close();}
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});

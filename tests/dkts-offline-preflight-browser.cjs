'use strict';
// Genuine DKDS Agent dispatch and MCP JSON-RPC on an isolated same-source preview.
// Only synthetic project fixtures; no transport, instrument, uploader or file write.
const assert=require('node:assert/strict'),path=require('node:path');
const {verify}=require('./dkts-offline-replay.cjs');
const {isolate}=require('../tools/verify-4200-layout.cjs');
const owner='com.dkts.keithley-4200',key='dkts.offline_routine_compile',mcpName='dkts_offline_routine_compile';
async function exercise(browser,host,source){
 const mobile=source==='ai-agent',blocked=[],errors=[];
 const ctx=await browser.newContext({viewport:mobile?{width:960,height:640}:{width:1591,height:900},
  hasTouch:mobile,isMobile:mobile,serviceWorkers:'block',acceptDownloads:false});
 try{
  await isolate(ctx,host,blocked);
  const page=await ctx.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:4200/src/index.html'+(mobile?'?reactNative=1':''),{waitUntil:'load'});
  await page.locator('#dktsKeithley4200Page [data-dkts-template-tree]').first().waitFor({state:'attached',timeout:12000});
  const result=await page.evaluate(async({owner,key,mcpName,source})=>{
   const check=(condition,reason)=>{if(!condition)throw Error(reason);};
   const kernel=window.DKDSKernel,tools=window.DKDSMcpRuntime,project=window.DKDSPlugins.project,format=window.DKDSProjectFormat;
   let id=0;
   const rpc=async(method,params={})=>{
    const r=await tools.handle(JSON.stringify({id:++id,jsonrpc:'2.0',method,params}));
    if(r.error||r.result?.isError)throw Error(r.error?.message||r.result?.content?.[0]?.text||'MCP rejected');
    return r.result;
   };
   const ask=async(command,args={})=>source==='mcp'&&command.startsWith('dkts.')?
    (await rpc('tools/call',{name:kernel.get(command).mcpName,arguments:args})).structuredContent:kernel.call(command,args,{source});
   const cursor=({tabId,revision})=>({tabId,revision}),list=()=>ask('dkts.device_list');
   const select=(p,routineId)=>({...cursor(p),routineId});
   const denied=async args=>{
    try{await ask(key,args);}catch{return true;}
    return false;
   };
   const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
   const spec=kernel.get(key);
   check(spec?.readOnly&&!spec.destructive&&spec.mcpName===mcpName&&spec.inputSchema.properties.diagnoseAll?.type==='boolean'&&
    !spec.inputSchema.required.includes('diagnoseAll'),'Missing optional read-only diagnostics');
   if(source==='mcp'){
    const tool=(await rpc('tools/list')).tools.find(x=>x.name===mcpName);
    check(tool&&same(tool.inputSchema,spec.inputSchema),'MCP advertises a different schema');
   }
   await ask('project.new',{title:'Synthetic saved-routine diagnostics'});
   const initial=await list(),deviceId=initial.devices[0].id;
   const mixed=await ask('dkts.routine_create',{...cursor(initial),deviceId,name:'Fixture mixed',templateId:'dc',loops:4});
   const extra=[];
   let updated=mixed;
   for(const templateId of ['time','pund','output','transfer']){
    updated=await ask('dkts.page_create',{...select(updated,mixed.routineId),templateId});
    extra.push(updated);
   }
   const healthy=await ask('dkts.routine_create',{...cursor(updated),deviceId,name:'Fixture valid',templateId:'dc',loops:3});
   const tail=await ask('dkts.page_create',{...select(healthy,healthy.routineId),templateId:'output'});
   // No use of page_edit or live prepare. As with reopening a saved project,
   // restore a structured copy with ordinary stored fields; only mock input fixtures.
   const snapshot=structuredClone(project.serialize()),state=snapshot[owner].settings;
   const first=state.pages.find(row=>row.id===mixed.pageId),bad=state.pages.find(row=>row.id===extra[2].pageId);
   first.name='PRIVATE_CAPTURE_LABEL';first.note='PRIVATE_CAPTURE_NOTE';first.dc.terminals.D.segments[0].step='0.3';
   bad.dc.terminals.D.segments[0].stop='PRIVATE_CAPTURE_EXPRESSION +';
   const saved=format.serializeProject({format:format.FORMAT,schemaVersion:format.SCHEMA_VERSION,plugins:snapshot});
   const roundTrip=format.parseProjectBytes(new TextEncoder().encode(saved)).project;
   project.restore(roundTrip.plugins);
   const current=await list(),mixedArgs=select(current,mixed.routineId),healthyArgs=select(current,healthy.routineId);
   check(current.revision>tail.revision&&current.tabId===tail.tabId,'fixture snapshot did not commit in the current tab');
   const stored=()=>JSON.stringify(project.serialize()[owner].settings),before=stored();
   const artifacts=()=>ask('data.artifacts.list'),originalArtifacts=await artifacts();
   check(await denied({...select(tail,mixed.routineId),diagnoseAll:true}),'accepted a stale revision');
   check(await denied({...mixedArgs,diagnoseAll:'true'}),'coerced an invalid boolean');
   check(await denied({...mixedArgs,diagnoseAll:true,stages:[]}),'accepted caller-supplied stages');
   const legacy=await ask(key,mixedArgs),diagnosis=await ask(key,{...mixedArgs,diagnoseAll:true});
   const negative=diagnosis.issues?.map(r=>[r.stageIndex,r.savedPageId,r.code,r.path]);
   check(legacy.issue?.stageIndex===2&&!Object.hasOwn(legacy,'issues'),'legacy failure changed');
   check(same(negative,[[1,mixed.pageId,'COMPILE_REJECTED','dc.terminals.D.segments.0.step'],
    [2,extra[0].pageId,'UNSUPPORTED','templateId'],[3,extra[1].pageId,'UNSUPPORTED','templateId'],
    [4,extra[2].pageId,'MODEL_CHECK','dc.terminals.D.segments.0.stop']]),'wrong saved-stage diagnosis');
   check(diagnosis.issues.every(r=>r.suggestion&&r.reason)&&same(diagnosis.issue,diagnosis.issues[0])&&!diagnosis.compiled&&
    !diagnosis.hardwareVerified&&!diagnosis.canExecute&&diagnosis.syntheticTopology&&diagnosis.estimatedRunTimeS===null&&
    !['totalPoints','pointsPerLoop','stages','x','p','fixed'].some(k=>Object.hasOwn(diagnosis,k)), 'wrong failed-plan boundary');
   check(!/PRIVATE_CAPTURE|"(runId|planId|command|samples|rows|authorization|token)"/i.test(JSON.stringify(diagnosis)),'leaked internal state');
   const normal=await ask(key,healthyArgs),complete=await ask(key,{...healthyArgs,diagnoseAll:true});
   check(same(complete,normal)&&complete.compiled&&complete.pointsPerLoop===44&&complete.totalPoints===132&&
    same(complete.stages.map(x=>[x.savedPageId,x.points]),[[healthy.pageId,11],[tail.pageId,33]]),'valid routine changed');
   check(stored()===before&&same(await list(),current)&&same(await artifacts(),originalArtifacts),'read-only tool mutated the project');
   const hist=(await ask('commands.history',{limit:128})).filter(x=>x.command.id===key&&x.status==='completed');
   check(hist.length===4&&hist.every(r=>!r.destructive&&!r.replayable&&!r.outputs.length&&
    r.source==='studio-'+source),'unexpected command audit');
   const status=await ask('dkts.status');
   check(status.connection==='disconnected'&&!status.run&&!status.authorization.active,'unexpected device work');
   await ask('project.new',{title:'Second synthetic tab'});
   check(await denied({...mixedArgs,diagnoseAll:true}),'old tab leaked a diagnostic');
   return {source,negative,legacyStage:legacy.issue.stageIndex,valid:{perLoop:complete.pointsPerLoop,total:complete.totalPoints},
    noProjectOrArtifactWrites:true,audit:hist.length,staleDenied:true};
  },{owner,key,mcpName,source});
  assert.deepEqual(blocked,[]);assert.deepEqual(errors,[]);
  return {...result,blocked,errors};
 }finally{await ctx.close();}
}
async function main(){
 assert.equal(process.argv.length,3,'Usage: node tests/dkts-offline-preflight-browser.cjs PREVIEW_DIR');
 const host=verify(path.resolve(process.argv[2])),{chromium}=require('playwright');
 const browser=await chromium.launch({headless:true,executablePath:process.env.DKTS_CHROMIUM||undefined,
  args:['--disable-background-networking','--disable-sync','--disable-breakpad','--no-first-run']});
 try{
  const evidence=[];
  for(const source of ['mcp','ai-agent'])evidence.push(await exercise(browser,host,source));
  assert.deepEqual(evidence[0].negative,evidence[1].negative);
  console.log(JSON.stringify({chromium:browser.version(),evidence},null,2));
 }finally{await browser.close();}
}
main().catch(err=>{console.error(err);process.exitCode=1;});

'use strict';
// Run against tools/build-same-source-preview.cjs, never a mock model, a
// writable user project or an instrument. See also the multi-page and
// cancellation regressions in dkts-offline-routine-browser.cjs.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {verify}=require('./dkts-offline-replay.cjs');
const {isolate,openTest}=require('../tools/verify-4200-layout.cjs');
const owner='com.dkts.keithley-4200';
// The model path and its actual editor control need not have the same name.
const cases={
 dc:['dc.terminals.D.segments.0.stop',0.8,'V','D.segments.0.stop'],
 transfer:['dc.terminals.G.segments.0.stop',0.8,'V','G.segments.0.stop'],
 output:['dc.terminals.D.segments.0.stop',0.8,'V','D.segments.0.stop'],
 dualgate:['dc.terminals.G.segments.0.stop',1.5,'V','G.segments.0.stop'],
 'dualgate-sync':['dc.terminals.G.segments.0.stop',1.5,'V','G.segments.0.stop'],
 time:['timing.cycles',2,'count','cycles'],
 pulse:['timing.stop',0.8,'V','smu.stop'],
 retention:['timing.points',5,'count','points'],
 pund:['timing.pund.vp',2,'V','pund.vp'],
 endurance:['timing.endurance.vPlus',1.5,'V','endurance.vPlus'],
 'pe-loop':['timing.peLoop.vMax',4,'V','peLoop.vMax'],
 'prog-erase':['timing.endurance.vPlus',1.5,'V','endurance.vPlus'],
 arb:['timing.arb.blocks.0.loops',2,'count','arb.loops'],
 cv:['sweep.xSegments.0.stop',1,'V','X.0.stop'],
 stress:['stress.points',5,'count','stress.points'],
 bti:['stress.points',5,'count','stress.points'],
 hci:['stress.points',5,'count','stress.points']
};
async function exercise({source,templateId,change,owner,ids}){
 const [path,value,unit,control]=change,kernel=window.DKDSKernel;
 const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
 const ok=(flag,msg)=>{if(!flag)throw Error(templateId+': '+msg);};
 const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 async function reject(fn){
  try{const r=await fn();if(r?.issue&&!r.edited)return;}catch{return;}
  throw Error(templateId+': invalid request accepted');
 }
 let serial=0;
 async function call(id,args={}){
  if(source!=='mcp'||!id.startsWith('dkts.'))return kernel.call(id,args,{source});
  const {result,error}=await window.DKDSMcpRuntime.handle(JSON.stringify({jsonrpc:'2.0',id:++serial,method:'tools/call',
   params:{name:kernel.get(id).mcpName,arguments:args}}));
  if(error||result.isError)throw Error(error?.message||result.content[0].text);
  return result.structuredContent;
 }
 const ask=(name,args)=>call('dkts.'+name,args);
 const study=(name,args)=>ask('offline_routine_'+name,args);
 const list=()=>ask('device_list');
 const cursor=async()=>{const {tabId,revision}=await list();return {tabId,revision};};
 const saved=()=>window.DKDSPlugins.project.serialize()[owner].settings;
 const registered=await ask('test_types');
 ok(equal(registered.templates.map(t=>t.id).sort(),ids),'unexpected discovery list');
 ok(equal(registered.offlineRoutine.templates.sort(),ids)&&!registered.hardwareVerified,'offline capability list');
 if(templateId==='dc'){
  // Old I–V pages survive a project load but are not a new template.
  const model=window.DKDSPluginModules.require(owner,'model'),format=window.DKDSProjectFormat;
  const preset=model.editPage(model.initial(),{kind:'iv'});
  const file=format.serializeProject({format:format.FORMAT,schemaVersion:format.SCHEMA_VERSION,plugins:{[owner]:{settings:preset}}});
  window.DKDSPlugins.project.restore(format.parseProjectBytes(new TextEncoder().encode(file)).project.plugins);
  const pageId=preset.activeId,legacy=await ask('page_schema',{pageId});
  ok(legacy.kind==='iv'&&equal(saved().pages.find(p=>p.id===pageId).sweep,preset.pages.find(p=>p.id===pageId).sweep),'legacy I–V load');
  await reject(async()=>ask('device_create',{...await cursor(),name:'old',templateId:'iv'}));
 }
 await call('project.new',{title:'Synthetic '+templateId});
 const schema=await ask('page_schema',{templateId,limit:1});
 ok(schema.templateId===templateId&&schema.offlineEditor?.fields.some(f=>f.path===path),'no typed template schema: '+path);
 const virtual=templateId.startsWith('dualgate'),before=await list();
 const create={...await cursor(),templateId,name:'Fixture '+templateId};
 if(virtual)await reject(()=>ask('device_create',create));
 const {routineId,pageId,created,canExecute}=await ask('device_create',{...create,...(virtual?{virtualBody:true}:{})});
 ok(created&&!canExecute&&equal((await list()).ports,before.ports),'shared ports mutated');
 const pageArgs=async()=>({...await cursor(),pageId});
 const routineArgs=async()=>({...await cursor(),routineId});
 const get=async()=>{
  const args=await pageArgs(),fields=[];
  let offset=0,first;
  do{
   const batch=await ask('offline_page_get',{...args,offset,limit:24});
   first??=batch;
   ok(batch.offset===fields.length&&batch.fields.length<=24&&batch.total===first.total,'parameter paging moved');
   fields.push(...batch.fields);offset=batch.nextOffset;
   ok(offset===null||offset===fields.length&&batch.fields.length>0,'parameter cursor failed to advance');
  }while(offset!==null);
  ok(fields.length===first.total&&new Set(fields.map(f=>f.path)).size===fields.length,'duplicate or omitted fields');
  return {...first,fields};
 };
 const current=()=>saved().pages.find(p=>p.id===pageId);
 const field=()=>path.split('.').reduce((node,k)=>node[k],current());
 const editor=document.querySelector('#dktsKeithley4200Page');
 const input=()=>editor.querySelector('[data-dkts-parameter-path="'+control+'"]');
 const display=async expected=>{
  if(!editor.querySelector('[data-dkts-editor]').getBoundingClientRect().width)
   editor.querySelector('[data-action-id="dkts-page-view-'+pageId+'"]').click();
  await frame();
  ok(input()?.getBoundingClientRect().width&&Number(input().value)===Number(expected),
   'editor '+control+' expected '+expected+', displayed '+input()?.value);
  ok(Number(field())===Number(expected),'wrong stored field '+path);
 };
 const doc=await get(),typed=doc.fields.find(f=>f.path===path);
 ok(doc.supported&&typed?.active&&typed.unit===unit&&Number(typed.value)!==value,'unavailable or no-op edit: '+JSON.stringify(typed));
 await display(typed.value);
 const edit={path,value,unit},request=await pageArgs(),old=current();
 await reject(()=>ask('offline_page_edit',{...request,edits:[{...edit,unit:unit==='V'?'s':'V'}]}));
 ok(equal(current(),old)&&equal(await pageArgs(),request),'failed edit changed data or revision');
 const ref=j=>({tabId:j.basis.tabId,simulationId:j.simulationId});
 const read=async job=>{
  const rows=[];
  let offset=0,first;
  do{
   const batch=await study('read',{...ref(job),limit:128,offset,...(offset?{}:{settingsStage:1})});
   ok(batch.synthetic&&batch.readback==='none'&&batch.offset===offset&&batch.rows.length>0&&batch.rows.length<=128,'invalid read cursor');
   rows.push(...batch.rows);first??=batch;
   offset=batch.nextOffset;
   ok(offset===null||offset===rows.length,'invalid next cursor');
  }while(offset!==null);
  ok(rows.length===job.processed&&rows.every((r,i)=>r.synthetic&&r.pageId===pageId&&r.index===i+1),'missing or misplaced rows');
  return {rows,stage:first.stageSnapshot,units:first.units};
 };
 async function simulate(requestId){
  const validation=await ask('validate',{pageId,compareHardware:true}),args=await routineArgs();
  const plan=await study('estimate',args);
  if(virtual||templateId==='cv')ok(validation.fixtureOnly&&validation.modelValid&&validation.hardwareMatch==='unavailable'&&
   validation.reason===(virtual?'VIRTUAL_BACK_GATE':'NO_CVU_EXECUTION_ADAPTER'),'virtual model mistaken for available hardware');
  ok(!validation.canExecute&&!plan.canExecute&&plan.compiled&&plan.withinFixtureCapacity,
   'plan unavailable: '+JSON.stringify(plan.issue));
  const request={...args,requestId,seed:17,scenario:'quality'};
  const started=await study('begin',request);
  ok(started.simulationId&&started.simulationId===(await study('begin',request)).simulationId,'duplicate or rejected replay');
  const deadline=performance.now()+15000+plan.totalPoints;
  for(;;){
   const status=await study('status',ref(started));
   if(status.state!=='running'){
    ok(status.state==='completed'&&status.processed===plan.totalPoints&&status.synthetic&&!status.hardwareVerified,'truncated fixture');
    return status;
   }
   ok(performance.now()<deadline,'stalled fixture');
   await new Promise(resolve=>setTimeout(resolve,35));
  }
 }
 const first=await simulate('initial'),prior=await read(first);
 const original=await study('analyze',{...ref(first),stageIndex:1});
 ok(original.synthetic&&original.available>0,'no initial analysis');
 const updated=await ask('offline_page_edit',{...request,edits:[edit]});
 ok(updated.edited,'rejected valid edit '+JSON.stringify(updated.issue));
 await display(value);
 await reject(()=>ask('offline_page_edit',{...request,edits:[edit]}));
 await call('history.undo');await display(typed.value);
 await call('history.redo');await display(value);
 ok(Number((await get()).fields.find(f=>f.path===path).value)===value,'typed readback');
 const second=await simulate('revised'),revised=await read(second);
 ok(!equal(prior.stage.settings,revised.stage.settings),'rerun ignored saved settings');
 const comparison={stageIndex:1,compareWith:first.simulationId};
 const analysis=await study('analyze',{...ref(second),...comparison});
 ok(analysis.comparison.sameFixture&&analysis.available>0&&equal(prior,await read(first)),'comparison or initial data changed');
 if(['stress','bti','hci'].includes(templateId)){
  const hold=revised.rows.find(row=>row.stageKey==='s1'),signal='I'+hold.monitor.toLowerCase();
  ok(equal(hold.observations,[signal])&&(signal==='Id'||hold.fixtureIdA===null),'wrong stress monitor');
  const view=await study('analyze',{...ref(second),stageIndex:1,stageKey:'s1',signal});
  ok(view.available>0&&equal(view.signals,[signal]),'monitor mixed with measurement');
 }
 if(templateId==='cv'){
  ok(analysis.signal==='C'&&analysis.yUnit==='F'&&analysis.xUnit==='V'&&analysis.models.length===2&&
   analysis.models.every(m=>Number.isFinite(m.slopeFperV)&&Number.isFinite(m.rmseF)),'wrong C–V fit');
  await reject(()=>study('analyze',{...ref(second),stageIndex:1,signal:'Id'}));
 }
 // Exercise the real Core CSV codec for every recorded probe independently of
 // graph labels. A null/missing observation cannot silently become a zero.
 const observations=[...new Set(revised.rows.flatMap(r=>r.observations))];
 const columns=observations.map(signal=>{
  const unit=signal==='C'?'F':signal[0]==='I'?'A':'V';
  const name=signal==='C'?'fixtureCapacitanceF':'fixture'+signal+unit;
  ok(revised.units[name]===unit,'wrong units: '+name);
  const values=revised.rows.map(row=>{
   const raw=row[name];
   if(!row.observations.includes(signal)||['not-acquired','missing','parse-error'].includes(row.fixtureStatus))
    ok(raw==null,'filled missing signal '+signal);
   else ok(Number.isFinite(raw),'non-numeric '+signal);
   return raw;
  });
  return {name,unit,values};
 });
 ok(columns.length>0&&columns.some(c=>c.values.some(Number.isFinite)),'no observations');
 const csv=window.DKDSIO.csv,body=csv.table({columns},{includeUnits:true,lossless:true});
 const [head,...records]=csv.parseRows(body);
 ok(equal(head,columns.map(c=>c.name+' ['+c.unit+']'))&&records.length===revised.rows.length&&records.every((row,i)=>
  row.length===columns.length&&row.every((n,k)=>{
   const expected=columns[k].values[i];
   return expected==null?n==='':n!==''&&Object.is(expected,Number(n));
  })),'CSV precision loss');
 const artifacts=()=>call('data.artifacts.list');
 ok(!(await artifacts()).length,'automatically committed an artifact');
 const toSave={...ref(second),comparison};
 const {resultArtifactId:id}=await study('archive',toSave),record=()=>call('data.artifacts.get',{id});
 ok(id&&id===(await study('archive',toSave)).resultArtifactId&&(await artifacts()).length===1,'non-idempotent archive');
 const stored=await record();
 ok(stored.kind==='result.analysis'&&stored.metadata.synthetic&&!stored.metadata.rawInstrumentResponse&&
  equal(stored.tables[0].rows,revised.rows)&&equal(stored.payload.analysis,analysis),'archive lost rows, provenance or analysis');
 await reject(()=>study('archive',ref(second)));
 const back={...edit,value:Number(typed.value)};
 ok((await ask('offline_page_edit',{...await pageArgs(),edits:[back]})).edited,'post-archive edit');
 ok(equal(stored,await record()),'saved result mutated');
 await call('history.undo');await display(value);
 // Real serializer and open path, in-memory file handle. No user files.
 let file=null;
 const handle={name:'fixture-'+templateId+'.dkds.json',async createWritable(){
  return {async write(bytes){file=new File([bytes],handle.name,{type:'application/json'});},async close(){}};
 },async getFile(){return file;}};
 window.showSaveFilePicker=async()=>handle;window.showOpenFilePicker=async()=>[handle];
 const saving=call('project.save');
 for(let i=0;i<20&&document.querySelector('#projectSaveChoiceDialog').classList.contains('hidden');i++)await frame();
 document.querySelector('#projectSaveCurrentBtn').click();await saving;
 ok(file?.size>0&&await call('project.open'),'archive open failed');
 const reopened=await record();
 ok(equal(stored.tables,reopened.tables)&&equal(stored.payload,reopened.payload)&&Number(field())===value,'saved settings or archive changed');
 const state=await ask('status');
 ok(!state.run&&!state.authorization.active&&state.connection==='disconnected'&&
  !(await study('list',{tabId:(await cursor()).tabId})).length,'started hardware or resumed a simulation');
 ok(equal((await list()).ports,before.ports),'restored virtual port into hardware settings');
 return {templateId,fields:doc.fields.length,path,edited:value,unit,before:first.processed,after:second.processed,
  matched:analysis.comparison.matched,paired:analysis.comparison.paired,observations,csvRows:records.length,archiveBytes:file.size,
  ...(templateId==='cv'?{fit:analysis.models}:{})};
}
// Confirm the real page is editable without a device or an AI call.
async function manualBias(page,touch){
 await openTest(page,'cv');
 const root=page.locator('#dktsKeithley4200Page [data-dkts-editor]');
 const field=key=>root.locator('[data-dkts-parameter-path="'+key+'"]');
 const press=async locator=>touch?locator.tap({timeout:3500}):locator.click({timeout:3500});
 const read=()=>page.evaluate(owner=>{
  const s=window.DKDSPlugins.project.serialize()[owner].settings;
  const current=s.pages.find(p=>p.id===s.activeId);
  return {sweep:current.sweep,kind:current.kind,ports:s.portMapping};
 },owner);
 const input=async(key,value)=>{
  const control=field(key);
  assert.ok(await control.isVisible(),key);
  if(!touch)await control.fill(value,{timeout:3500});
  else await control.evaluate((e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));},value);
 };
 const before=await read();
 assert.equal(before.kind,'cv');
 assert.ok((await root.innerText()).includes('CVU'));
 assert.equal(await root.locator('[data-dkts-dc-field="outputs"]').inputValue(),'C (F)');
 await input('X.0.stop','1.25'); // cannot be reached in 0.1 V steps
 assert.deepEqual(await read(),before);
 await input('X.0.stop','1.2');
 await input('X.0.delayMs','0.12345678901234567');
 const first=(await read()).sweep.xSegments[0];
 assert.equal(first.stop,'1.2');assert.equal(first.delayMs,'0.12345678901234567');
 await press(root.locator('[data-action-id="add-segment-X"]'));
 assert.equal(await field('X.1.start').inputValue(),'1.2');
 await input('X.1.stop','0');await input('X.1.step','-0.1');
 const back=(await read()).sweep.xSegments[1];
 assert.deepEqual([back.start,back.stop,back.step],['1.2','0','-0.1']);
 await press(root.locator('.dkts-psweep-enable'));
 assert.ok(await field('P.0.stop').isVisible());
 await input('P.0.stop','0.4');
 const changed=await read();
 assert.equal(changed.sweep.pSegments[0].stop,'0.4');
 assert.deepEqual(changed.ports,before.ports);
 const source=touch?'ai-agent':'mcp';
 const history=name=>page.evaluate(([id,source])=>window.DKDSKernel.call(id,{},{source}),['history.'+name,source]);
 await history('undo');assert.notDeepEqual(await read(),changed);
 await history('redo');assert.deepEqual(await read(),changed);
 const reopened=await page.evaluate(owner=>{
  const format=window.DKDSProjectFormat,project=window.DKDSPlugins.project;
  const text=format.serializeProject({format:format.FORMAT,schemaVersion:format.SCHEMA_VERSION,plugins:project.serialize()});
  project.restore(format.parseProjectBytes(new TextEncoder().encode(text)).project.plugins);
  const s=project.serialize()[owner].settings;
  return s.pages.find(p=>p.id===s.activeId).sweep;
 },owner);
 assert.deepEqual(reopened,changed.sweep);
 return {axes:['X','P'],segments:reopened.xSegments.length,delayMs:first.delayMs,roundTrip:true};
}
async function proof(browser,host,source){
 const touch=source==='ai-agent',blocked=[],errors=[],results=[];
 const ctx=await browser.newContext({viewport:touch?{width:940,height:627}:{width:1591,height:900},
  hasTouch:touch,isMobile:touch,serviceWorkers:'block',acceptDownloads:false});
 try{
  await isolate(ctx,host,blocked);
  const ids=Object.keys(cases).sort();
  let cvEditor;
  for(const [templateId,change] of Object.entries(cases)){
   const page=await ctx.newPage();
   page.on('pageerror',e=>errors.push(e.message));
   try{
    await page.goto('http://127.0.0.1:4200/src/index.html'+(touch?'?reactNative=1':''),{waitUntil:'load'});
    await page.locator('#dktsKeithley4200Page [data-dkts-template-tree]').first().waitFor({state:'attached',timeout:15000});
    results.push(await page.evaluate(exercise,{source,templateId,change,owner,ids}));
    if(templateId==='cv')cvEditor=await manualBias(page,touch);
   }finally{await page.close();}
  }
  assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
  return {source,results,cvEditor,errors,blocked};
 }finally{await ctx.close();}
}
async function main(){
 if(process.argv.length!==3)throw Error('Usage: node tests/dkts-17-offline-browser.cjs PREVIEW_DIR');
 const {chromium}=require('playwright'),host=verify(path.resolve(process.argv[2]));
 const src=path.resolve(__dirname,'../integrations/dkds-native');
 const manifest=JSON.parse(fs.readFileSync(path.join(src,'plugin.json')));
 for(const file of ['plugin.json',...manifest.scripts])
  assert.deepEqual(fs.readFileSync(path.join(host,'src/plugins/dkts-4200a',file)),fs.readFileSync(path.join(src,file)),file);
 const browser=await chromium.launch({headless:true,executablePath:process.env.DKTS_CHROMIUM||undefined,
  args:['--disable-background-networking','--disable-features=Translation','--disable-sync','--disable-breakpad','--no-first-run']});
 try{
  const evidence=await Promise.all(['mcp','ai-agent'].map(source=>proof(browser,host,source)));
  console.log(JSON.stringify({chromium:browser.version(),version:manifest.version,evidence},null,2));
 }finally{await browser.close();}
}
if(require.main===module)main().catch(error=>{console.error(error);process.exitCode=1;});

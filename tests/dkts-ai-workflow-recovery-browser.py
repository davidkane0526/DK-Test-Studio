#!/usr/bin/env python3
"""Full offline Core UI, actual IndexedDB recovery and DKTS history restart.
The fixture uses only synthetic rows. No native/device/network or live project.
Set DKTS_PREVIEW_HOST to an existing exact Core desktop staged renderer.
"""
import json, os, subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import unquote, urlsplit
from playwright.sync_api import sync_playwright

candidate=Path(__file__).resolve().parents[1]/'integrations/dkds-native'
base=Path(os.environ['DKTS_AI_HISTORY_BASE'])/'integrations/dkds-native'
host=Path(os.environ['DKTS_PREVIEW_HOST']).resolve()
core=Path(os.environ['DKTS_DKDS_SOURCE'])
origin='http://127.0.0.1:18768'
chromium=os.environ['CHROMIUM']
plugin='com.dkts.keithley-4200'
# Same exact generated Core catalog structure and digest. Only replace the
# selected plugin manifest/script paths for this local, unsignable fixture.
index_js=r'''const fs=require('fs'),path=require('path'),vm=require('vm'),crypto=require('crypto');const [host,src]=process.argv.slice(1),window={};vm.runInNewContext(fs.readFileSync(path.join(host,'src/generated/plugin-index.js'),'utf8'),{window});const rows=window.DKDS_BUILTIN_PLUGINS,id='com.dkts.keithley-4200',row=rows.find(x=>x.id===id),m=JSON.parse(fs.readFileSync(path.join(src,'plugin.json')));row.manifest=m;row.scripts=m.scripts.map(x=>'plugins/dkts-4200a/'+x);row.styleSources=m.styles.map(file=>({file,css:fs.readFileSync(path.join(src,file),'utf8')}));for(const file of Object.keys(row.taskSources))row.taskSources[file]=fs.readFileSync(path.join(src,file),'utf8');const meta={...window.DKDS_BUILTIN_PLUGIN_INDEX_META,catalogDigest:crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex')};process.stdout.write(`Object.defineProperty(window,'DKDS_EXTERNAL_UPGRADES',{value:Object.freeze([])});window.DKDS_BUILTIN_PLUGIN_INDEX_META=Object.freeze(${JSON.stringify(meta)});window.DKDS_BUILTIN_PLUGINS=${JSON.stringify(rows)};window.DKDS_BUILTIN_PLUGIN_ENTRIES=${JSON.stringify(rows.map(r=>r.entry))};`);'''
fixture=r'''async()=>{
 const journal=await mods.acquisitionChunks.openChunkJournal(indexedDB),recovery=mods.workspaceRecovery.attach(DKDSRecovery),db=recovery.create(recovery.indexedDbStorage(indexedDB)),data=mods.measurementData,model=mods.model;
 const projectId='project-'+'1'.repeat(32),bucket='dkts-device',routineId='routine-1',stamp='2026-12-28T04:00:00.000Z',rows=[],artifactIds=[];
 const store=DKDSData.createStore();
 for(const token of ['1','2']){
  const runId='dkts-routine-paired-'+token.repeat(32),raw=[],stages=[];
  for(let c=1;c<=2;c++)for(let s=1;s<=2;s++){
   stages.push({routineId,pageId:'page-1',pageKind:'dc',pageName:'Original fixture',settings:{kind:'dc'},routineCycle:c,stageIndex:s,rows:2,state:'completed',shutdown:'commands-sent',savedColumns:['timeS','drainCurrentA','drainVoltageV','rawKxciResponse','point']});
   for(let i=1;i<=2;i++)raw.push({routineId,pageId:'page-1',routineCycle:c,stageIndex:s,stageSequence:i,sequence:raw.length+1,timeS:(raw.length+1)/1000,source:'4200A-KXCI-TI',measurementCompleteness:'complete',rawKxciResponse:'NAI'+i,drainCurrentA:i*1e-6,drainVoltageV:.1*i});
  }
  const serial='synthetic',scope={routineSequence:true,routineId,stageScopes:stages.slice(0,2)},source={name:'KI4200A synthetic',serial};
  await journal.begin({projectId:bucket,runId,ownerProjectId:projectId,requireReceipt:true,serial,startedAt:stamp,scope,source});
  await journal.append(bucket,runId,0,raw);await journal.finalize(bucket,runId,{state:'completed',shutdown:'commands-sent',totalRows:raw.length,finishedAt:stamp,stageResults:stages});
  const acquired=await journal.recover(bucket,runId),result=recovery.recoveredResult(acquired);result.recovered=false;
  const published=data.publishSequence({data:{model:DKDSData,artifacts:store}},result),ids=published.artifacts.map(a=>a.artifactId);
  if(published.errors.length||ids.length!==4)throw Error('real synthetic table publication failed');
  await db.savePublication({runId,kind:'sequence',artifactIds:ids,result,projectId});
  await journal.markArchived(bucket,runId,ids,{projectId,runId,totalRows:raw.length,tables:published.artifacts.map(a=>({id:a.artifactId,rows:a.rows}))});
  artifactIds.push(...ids);
  rows.push({id:runId,source:'paired-selected-routine',routineId,pageId:null,planId:null,deviceId:null,state:'completed',shutdown:'commands-sent',shutdownEvidence:'commands-sent',rows:raw.length,artifactIds:ids,publicationDeferred:false,instrumentError:'',error:'',continuation:false,traceTruncated:false,trace:[{command:'synthetic fixture read',response:'NAI1',truncated:false}],at:stamp});
 }
 // Seed a legacy snapshot with the raw history but no independent AI slice.
 await db.saveSnapshot({state:model.validate(model.initial()),artifactIds,projectId});
 const startReceipts=Array.from({length:137},(_,i)=>({requestId:'historical-'+i,key:'original-'+i,source:'studio-mcp',id:'historical-run-'+i,planId:null,state:'completed',publicationDeferred:false,rows:0,artifactCount:0}));
 const workflow={turns:[],plans:[],runs:rows,analyses:[],patches:[],inherited:[],checkpoint:'old context',startReceipts};
 localStorage.setItem('qa-workflow',JSON.stringify(workflow));journal.close();
 return {projectId,rows:rows.length,tables:artifactIds.length};
}'''
inspect=r'''async()=>{
 const k=(id,args={})=>DKDSKernel.call(id,args,{source:'view'}),id='com.dkts.keithley-4200';
 const descriptors=(await k('data.artifacts.list',{kind:'data.table'})).filter(x=>x.id.startsWith('dkts:kxci:dkts-routine-paired-'));
 const canonical=v=>v===null?['null']:typeof v==='number'?['number',Object.is(v,-0)?'-0':String(v)]:typeof v==='string'||typeof v==='boolean'?[typeof v,v]:Array.isArray(v)||ArrayBuffer.isView(v)?['sequence',Array.from(v,canonical)]:v&&typeof v==='object'?['object',Object.keys(v).sort().map(k=>[k,canonical(v[k])])]:['undefined'];
 const raw=[];for(const d of descriptors.sort((a,b)=>a.id.localeCompare(b.id))){const {createdAt,updatedAt,...table}=await k('data.artifacts.get',{id:d.id});raw.push(canonical(table));}
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(raw)))),v=>v.toString(16).padStart(2,'0')).join('');
 const slices=DKDSPlugins.project.serialize({}, {onlyPlugin:id})[id],list=await k('project.list');
 const expected=JSON.parse(localStorage.getItem('qa-workflow'));
 let records=[];for(let i=0;i<expected.runs.length;i++){
  const result=await DKDSMcpRuntime.handle(JSON.stringify({jsonrpc:'2.0',id:i+1,method:'tools/call',params:{name:'dkts_run_record',arguments:{runId:expected.runs[i].id}}}));records.push(result?.result?.structuredContent??null);
 }
 return {projectId:DKDSPlugins.host.getActiveProjectTab()?.projectId,tableCount:descriptors.length,totalRows:descriptors.reduce((n,d)=>n+d.rowCount,0),digest,slice:slices?.['ai-workflow'],settings:slices?.settings,list,records};
}'''
with sync_playwright() as pw:
 for mode,src in [('before',base),('after',candidate)]:
  generated=subprocess.check_output(['node','-e',index_js,str(host),str(src)])
  # Profile belongs to this one fixture and is retired after its exact restart.
  with TemporaryDirectory(dir=os.environ.get('DKTS_BROWSER_TMP',str(candidate.parent.parent))) as profile:
   def launch():
    ctx=pw.chromium.launch_persistent_context(profile,executable_path=chromium,headless=True,offline=True,service_workers='block',args=['--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--disk-cache-size=1048576'])
    page=ctx.pages[0]; blocked=[]; errors=[]
    def respond(r):
     u=urlsplit(r.request.url)
     if u.netloc!='127.0.0.1:18768' or r.request.method!='GET':blocked.append(u.netloc);return r.abort()
     if u.path=='/fixture':return r.fulfill(status=200,content_type='text/html',body='<html></html>')
     if u.path=='/src/generated/plugin-index.js':return r.fulfill(status=200,content_type='application/javascript',body=generated)
     if u.path.startswith('/src/plugins/dkts-4200a/'):
      f=(src/unquote(u.path.split('/src/plugins/dkts-4200a/',1)[1])).resolve()
      if f.is_relative_to(src) and f.is_file():return r.fulfill(path=str(f))
     f=(host/unquote(u.path).lstrip('/')).resolve()
     if f.is_file() and (f.is_relative_to(host) or str(f).startswith('/tmp/dkds-kult-rust-host/node_modules/')):return r.fulfill(path=str(f))
     return r.fulfill(status=404,body='missing fixture file')
    page.route('**/*',respond);page.route_web_socket('**/*',lambda ws:ws.close());page.on('pageerror',lambda e:errors.append(str(e)))
    return ctx,page,blocked,errors
   ctx,page,blocked,errors=launch()
   page.goto(origin+'/fixture');page.evaluate('window.mods={};window.DKDSPluginModules={define:(_,name,value)=>mods[name]=value}')
   for f in [core/'src/core/data/model.js',core/'src/core/project/recovery-runtime.js',src/'hardware-capabilities.js',src/'measurement-plan.js',src/'model.js',src/'acquisition-chunks.js',src/'measurement-data.js',src/'workspace-recovery.js']:
    page.add_script_tag(path=str(f))
   expected=page.evaluate(fixture);assert expected['tables']==8;print(mode,'seeded actual IDB raw archives')
   def ready():
    page.goto(origin+'/src/index.html',wait_until='load',timeout=30000)
    page.locator('#dktsKeithley4200Page [data-dkts-template-tree]').first.wait_for(state='attached',timeout=30000)
    for _ in range(120):
     try:
      count=page.evaluate("""async()=>((await DKDSKernel.call('data.artifacts.list',{kind:'data.table'},{source:'view'})).filter(x=>x.id.startsWith('dkts:kxci:dkts-routine-paired-')).length)""")
      if count==8:page.wait_for_timeout(350);return
     except Exception:pass
     page.wait_for_timeout(250)
    raise AssertionError('actual raw recovery did not complete: '+str(errors))
   ready(); before=page.evaluate(inspect);assert before['tableCount']==8 and before['totalRows']==16
   page.evaluate('''async()=>{
    const id='com.dkts.keithley-4200',saved=DKDSPlugins.project.serialize({}, {onlyPlugin:id})[id];
    const workflow=JSON.parse(localStorage.getItem('qa-workflow'));
    DKDSPlugins.project.restore({[id]:{settings:saved.settings,'ai-workflow':workflow}});
    // Use the genuine production journal mutation, then its actual recovery
    // save scheduler. For old source the latter never included the AI slice.
    const result=await DKDSMcpRuntime.handle(JSON.stringify({jsonrpc:'2.0',id:101,method:'tools/call',params:{name:'dkts_checkpoint',arguments:{summary:'updated fixture checkpoint'}}}));
    if(result.error||result.result?.isError)throw Error('actual journal mutation failed');
    window.dispatchEvent(new CustomEvent('dkds:project-changed'));
   }''')
   page.wait_for_timeout(1700)
   current=page.evaluate(inspect);assert current['slice']['checkpoint']=='updated fixture checkpoint';assert len(current['slice']['runs'])==2 and len(current['slice']['startReceipts'])==137
   saved=page.evaluate('''async()=>{const store=DKDSRecovery.indexedDbStorage(indexedDB,'dkts-workspace-recovery-v1');return store.get('snapshot')}''')
   carrier=saved['state'].get('__dktsAiWorkflowRecoveryV1');assert bool(carrier)==(mode=='after')
   if carrier:assert carrier['projectId']==expected['projectId'] and carrier['slice']==current['slice']
   assert saved['projectId']==expected['projectId'];assert not blocked and not errors,(blocked,errors)
   ctx.close()
   ctx,page,blocked,errors=launch();ready();after=page.evaluate(inspect)
   assert after['tableCount']==8 and after['totalRows']==16 and before['digest']==after['digest']==current['digest'],(mode,before['digest'],after['digest'],after['tableCount'],after['totalRows'],errors)
   assert expected['projectId']==after['projectId']==before['projectId'],('wrong durable owner',after['projectId'])
   assert '__dktsAiWorkflowRecoveryV1' not in after['settings']
   if mode=='after':
    assert after['slice']==current['slice'];assert len(after['records'])==2 and all(x and x.get('rows')==8 for x in after['records']),after['records']
    assert len(after['slice']['startReceipts'])==137
   else:assert not after['slice']['runs'] and not after['slice'].get('startReceipts')
   assert not blocked and not errors,(blocked,errors)
   print(mode,'actual full UI restart',json.dumps({'sameOriginalProject':True,'rawTables':after['tableCount'],'rawRows':after['totalRows'],'rawDigestUnchanged':True,'detailedRuns':len(after['slice']['runs']),'compactReceipts':len(after['slice'].get('startReceipts',[]))}))
   ctx.close()

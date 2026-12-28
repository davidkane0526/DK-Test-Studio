#!/usr/bin/env python3
"""Real Chromium IDB + actual Core original DataStore + private archive verifier.
Synthetic local profile only. No hardware, native MCP or outside network.
"""
from pathlib import Path
from tempfile import TemporaryDirectory
import os
from playwright.sync_api import sync_playwright

src=Path(__file__).resolve().parents[1]/'integrations/dkds-native'
core=Path(os.environ['DKTS_DKDS_SOURCE'])/'src/core/data/model.js'
with TemporaryDirectory() as profile,sync_playwright() as playwright:
    def open_page():
        ctx=playwright.chromium.launch_persistent_context(profile,executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),
            headless=True,offline=True,service_workers='block',args=['--no-sandbox','--disable-dev-shm-usage','--disable-background-networking'])
        page=ctx.pages[0]
        external=[]
        def route(r):
            if r.request.url.startswith('http://127.0.0.1:18766/'):r.fulfill(status=200,content_type='text/html',body='<html></html>')
            else:external.append(r.request.url);r.abort()
        page.route('**/*',route)
        page.route_web_socket('**/*',lambda ws:ws.close())
        page.goto('http://127.0.0.1:18766/')
        page.evaluate('window.mods={};window.DKDSPluginModules={define:(o,n,a)=>mods[n]=a}')
        for f in [core,src/'acquisition-chunks.js',src/'measurement-data.js',src/'workspace-recovery.js',src/'paired-archive-recovery.js']:
            page.add_script_tag(path=str(f))
        page.evaluate('''window.recovery=mods.workspaceRecovery.attach({});window.data=mods.measurementData;
          window.bucket='dkts-device';window.project={id:'tab-original',projectId:'durable-original',history:{}};
          window.other={id:'tab-other',projectId:'foreign',history:{}};window.active=project;
          window.scopeEpoch=0;window.mountListeners=new Set();window.check=(v,msg)=>{if(!v)throw Error(msg)};
          window.setStore=s=>{
           window.store=s;
           const readOnly=Object.create(s);for(const name of ['publish','upsert','add','remove','clear','batch'])Object.defineProperty(readOnly,name,{value:()=>{throw Error('Verifier tried writing '+name)}});
           window.ctx={data:{model:DKDSData,artifacts:readOnly},runtime:{hotUpdateStaged:false},project:{current:()=>active,capture:()=>{throw Error('Unexpected verifier capture')}},
             events:{on:(name,fn)=>{check(name==='project:restored','owner event');mountListeners.add(fn);return ()=>mountListeners.delete(fn);}}};
          };
          window.setOwner=p=>{active=p;scopeEpoch++;for(const fn of mountListeners)fn()};
          window.owner=()=>{const epoch=scopeEpoch;return {projectId:project.projectId,tabId:project.id,history:project.history,stillCurrent:()=>epoch===scopeEpoch}};
          window.verifier=j=>mods.pairedArchiveRecovery.createOriginalArchiveVerifier({ctx,journal:j,bucket,data,recovery});
          window.build=async(j,id,stageCount,empty=false,recovered=false)=>{
           const raw=[],stages=[],serial='synthetic',stamp='2026-12-28T04:00:00.000Z',routineId='saved-local-routine';
           for(let cycle=1;!empty&&cycle<=stageCount;cycle++){
            stages.push({routineId,pageId:'page-1',pageKind:'dc',pageName:'Original DC',settings:{kind:'dc'},routineCycle:cycle,stageIndex:1,
             rows:2,state:'completed',shutdown:'commands-sent',savedColumns:['timeS','drainCurrentA','drainVoltageV','rawKxciResponse','point']});
            for(let i=1;i<=2;i++)raw.push({routineId,pageId:'page-1',routineCycle:cycle,stageIndex:1,stageSequence:i,sequence:raw.length+1,timeS:(raw.length+1)/1000,
             source:'4200A-KXCI-TI',measurementCompleteness:'complete',rawKxciResponse:'NAI'+i,drainCurrentA:i*1e-6,drainVoltageV:.1*i});
           }
           const final={state:empty?'stopped':'completed',shutdown:empty?'not-started':'commands-sent',totalRows:raw.length,finishedAt:stamp,stageResults:stages};
           await j.begin({projectId:bucket,runId:id,ownerProjectId:project.projectId,requireReceipt:true,serial,startedAt:stamp,
            scope:{routineSequence:true,routineId,stageScopes:stages.slice(0,1)},source:{name:'KI4200A synthetic',serial}});
           for(let from=0;from<raw.length;from+=250)await j.append(bucket,id,from,raw.slice(from,from+250));
           await j.finalize(bucket,id,final);
           if(empty){await j.markEmptyTerminal(bucket,id,{projectId:project.projectId,runId:id,totalRows:0,state:final.state,shutdown:final.shutdown});return;}
           const stored=await j.recover(bucket,id),result=recovery.recoveredResult(stored);result.recovered=recovered;
           const published=data.publishSequence({data:{model:DKDSData,artifacts:store}},{...result,capture:false});
           check(!published.errors.length,'actual Core table publication');
           const artifactIds=published.artifacts.map(a=>a.artifactId);
           await j.markArchived(bucket,id,artifactIds,{projectId:project.projectId,runId:id,totalRows:raw.length,tables:published.artifacts.map(a=>({id:a.artifactId,rows:a.rows}))});
          };
          window.ids={long:'dkts-routine-paired-'+'7'.repeat(32),empty:'dkts-routine-paired-'+'8'.repeat(32),recovered:'dkts-routine-paired-'+'9'.repeat(32)};''')
        return ctx,page,external
    ctx,page,external=open_page()
    page.evaluate('''async()=>{
      setStore(DKDSData.createStore());
      store.publish(DKDSData.createTable({id:'unrelated-original',name:'untouched synthetic source',columns:[{key:'raw',dtype:'float64',values:[-0,12,NaN]}]}));
      const j=await mods.acquisitionChunks.openChunkJournal(indexedDB);
      await build(j,ids.long,137);await build(j,ids.empty,0,true);await build(j,ids.recovered,2,false,true);
      const verify=verifier(j),proofs={};
      const prior=store.list().map(x=>({id:x.id,revision:store.artifactRevision(x.id)}));
      for(const [kind,id] of Object.entries(ids)){
       const proof=await verify({runId:id},owner());
       check(proof&&proof.runId===id&&/^[a-f0-9]{64}$/.test(proof.proofDigest),'valid proof '+kind);
       check(Object.keys(proof).sort().join(',')==='artifactCount,projectId,proofDigest,rows,runId,schema,shutdown,state','exact compact output');
       check(JSON.stringify(await verify({runId:id},owner()))===JSON.stringify(proof),'same digest reread');
       proofs[kind]=proof;
      }
      check(proofs.long.rows===274&&proofs.long.artifactCount===137&&proofs.empty.rows===0&&proofs.empty.artifactCount===0,'long and true empty rows');
      check(prior.every(x=>x.revision===store.artifactRevision(x.id)),'verifier never wrote the actual original store');
      localStorage.setItem('synthetic-project-storage',JSON.stringify(DKDSData.serializeStore(store)));
      localStorage.setItem('proofs',JSON.stringify(proofs));
      j.close();
    }''')
    print('PASS actual IDB and real DataStore original live/recovered/zero archives; 137 tables and repeatable digest; no writes')
    assert not external,external
    ctx.close()
    ctx,page,external=open_page()
    page.evaluate('''async()=>{
      setStore(DKDSData.restoreStore(JSON.parse(localStorage.getItem('synthetic-project-storage'))));
      const expected=JSON.parse(localStorage.getItem('proofs')),j=await mods.acquisitionChunks.openChunkJournal(indexedDB),verify=verifier(j);
      for(const [kind,id] of Object.entries(ids))check(JSON.stringify(await verify({runId:id},owner()))===JSON.stringify(expected[kind]),'digest unchanged after actual browser/project restart '+kind);
      const run=await j.recover(bucket,ids.long),target=run.artifactIds[0],original=store.get(target),unrelated=store.get('unrelated-original');
      // Optional local marker is not part of the original digest. Test-only
      // ACK input in this isolated browser profile (not a real native claim).
      await j.markPairedArchiveAcknowledged(bucket,ids.long,{runId:ids.long,projectId:project.projectId,rows:run.cursor,
       artifactIds:run.artifactIds,state:run.final.state,shutdown:run.final.shutdown});
      check(JSON.stringify(await verify({runId:ids.long},owner()))===JSON.stringify(expected.long),'later local ACK does not change original proof');
      setOwner(other);check(await verify({runId:ids.long},owner())===null,'foreign project refused');setOwner(project);
      const changed=store.get(target);changed.columns.find(c=>c.key==='drainCurrentA').values[0]=987;store.upsert(changed);
      check(await verify({runId:ids.long},owner())===null,'user-changed original table refused');
      check(store.get(target).columns.find(c=>c.key==='drainCurrentA').values[0]===987,'never overwrites modified original');
      store.upsert(original);store.remove(target);
      check(await verify({runId:ids.long},owner())===null,'missing original table refused');
      check(store.get(target)===null,'no unauthorized restore');
      check(data.sameAppendArtifact(store.get('unrelated-original'),unrelated),'unrelated original protected');
      store.upsert(original);
      // Real IDB read underneath the explicit native challenge, blocked
      // deliberately until the exact same tab was left and restored.
      let resolveRead,entered=false;const gate=new Promise(r=>resolveRead=r);
      const delayed={recover:async(...args)=>{const r=await j.recover(...args);entered=true;await gate;return r;}};
      let callback=null;const sdk={bind:async verify=>{callback=verify;return {dispose(){callback=null;}}}};
      const binding=await mods.pairedArchiveRecovery.bindOriginalArchiveRecovery({ctx,recovery,sdk,verify:verifier(delayed)});
      const control=new AbortController(),promise=callback(Object.freeze({runId:ids.long,signal:control.signal}));
      for(let i=0;i<300&&!entered;i++)await new Promise(r=>setTimeout(r,2));
      check(entered,'original actual IDB challenge started');setOwner(other);setOwner(project);resolveRead();
      check(await promise===null,'actual owner ABA permanently refused');
      await binding.dispose();check(mountListeners.size===0,'owner listener cleaned');
      j.close();
    }''')
    print('PASS actual browser/project restart; fixed digest, later ACK unchanged, tamper/missing/foreign/ABA refused; original data untouched')
    assert not external,external
    ctx.close()

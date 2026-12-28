#!/usr/bin/env python3
"""Real Chromium IndexedDB regression; needs Python playwright + Chromium."""
from pathlib import Path
from tempfile import TemporaryDirectory
import os
from playwright.sync_api import sync_playwright

src=Path(__file__).resolve().parents[1]/'integrations/dkds-native/acquisition-chunks.js'
with TemporaryDirectory() as profile, sync_playwright() as p:
    def open_page():
        ctx=p.chromium.launch_persistent_context(profile,executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
        page=ctx.pages[0]
        page.route('http://127.0.0.1:18765/**',lambda route:route.fulfill(status=200,content_type='text/html',body='<html></html>'))
        page.goto('http://127.0.0.1:18765/')
        page.evaluate('window.DKDSPluginModules={define:(owner,name,api)=>{if(name==="acquisitionChunks")window.journalApi=api;else if(name==="workspaceRecovery")window.recoveryApi=api.attach({})}}')
        page.add_script_tag(path=str(src))
        page.add_script_tag(path=str(src.with_name('workspace-recovery.js')))
        page.evaluate('''window.row=n=>({sequence:n,timeS:n/1000,source:'4200A-KXCI-PMU',measurementCompleteness:'complete',rawKxciResponse:'1,4.74E-7,0,0',pulseVoltageV:1,pulseCurrentA:4.74e-7});window.meta=(projectId='p1',runId='r1')=>({projectId,runId,serial:'fixture',startedAt:'2026-11-30T00:00:00Z'});window.check=(v,m)=>{if(!v)throw Error(m)};window.reject=async(fn,pattern)=>{let caught=false;try{await fn()}catch(e){caught=pattern.test(e.message)}if(!caught)throw Error('Expected rejection '+pattern)};true''')
        return ctx,page
    ctx,page=open_page()
    first=page.evaluate('''async()=>{const j=await journalApi.openChunkJournal(indexedDB);await j.begin(meta());await j.begin(meta('p2'));const rows=Array.from({length:250},(_,i)=>row(i+1));await j.append('p1','r1',0,rows);await j.append('p1','r1',250,[row(251)]);await j.append('p1','r1',0,rows);await reject(()=>j.append('p1','r1',0,[row(1)]),/Conflicting/);await reject(()=>j.append('p1','r1',252,[row(253)]),/gap/);await reject(()=>j.append('p1','r1',251,[{...row(252),source:'preview'}]),/Invalid/);check((await j.recover('p2','r1')).cursor===0,'project isolation');let r=await j.recover('p1','r1');check(r.cursor===251&&r.chunkCount===2,'chunk count');await reject(()=>j.finalize('p1','r1',{state:'completed',shutdown:'commands-sent',totalRows:252}),/Uncommitted/);j.close();return 5}''')
    print('PASS: first session, 5 checks (chunks, replay, gap, preview, project isolation/finalize)')
    ctx.close()
    ctx,page=open_page()
    second=page.evaluate('''async()=>{const j=await journalApi.openChunkJournal(indexedDB);let r=await j.recover('p1','r1');check(r.cursor===251&&r.rows[250].rawKxciResponse===row(251).rawKxciResponse&&r.recoveryState==='interrupted'&&r.shutdown==='unknown','reopen recovery');await j.finalize('p1','r1',{state:'interrupted',shutdown:'unknown',totalRows:251});await reject(()=>j.append('p1','r1',251,[row(252)]),/finalized/);await j.markArchived('p1','r1',['artifact1']);check((await j.listPending('p1')).length===0&&(await j.recover('p1','r1')).rows.length===251,'archive receipt');await reject(()=>j.markArchived('p1','r1',['other']),/Conflicting/);await j.begin(meta('p1','race'));const other=await journalApi.openChunkJournal(indexedDB);await Promise.all([j.append('p1','race',0,[row(1)]),other.append('p1','race',0,[row(1)])]);check((await j.recover('p1','race')).chunkCount===1,'two connections same chunk');other.close();j.close();return 5}''')
    print('PASS: browser restart, 5 checks (recovery, finalized lock, archive, receipt conflict, concurrent connection)')
    zero=page.evaluate('''async()=>{const j=await journalApi.openChunkJournal(indexedDB);const p='paired-proof',owner='original';const proof={projectId:owner,runId:'zero',totalRows:0,state:'stopped',shutdown:'commands-sent'};await j.begin({...meta(p,'zero'),ownerProjectId:owner,requireReceipt:true});await reject(()=>j.markEmptyTerminal(p,'zero',proof),/mismatched/);await j.finalize(p,'zero',{state:'stopped',shutdown:'commands-sent',totalRows:0});await reject(()=>j.markEmptyTerminal(p,'zero',{...proof,projectId:'wrong'}),/mismatched/);await reject(()=>j.markArchived(p,'zero',[]),/artifact IDs/);const original={id:'tab-a',projectId:owner,history:{}};const ctx={project:{current:()=>original}};const origin=recoveryApi.owner(ctx.project);
await reject(()=>recoveryApi.persistEmptyTerminal({ctx,journal:j,bucket:p,origin:{...origin,projectId:'wrong'},runId:'zero',state:'stopped',shutdown:'commands-sent'}),/Original project/);
const emptyProof=await recoveryApi.persistEmptyTerminal({ctx,journal:j,bucket:p,origin,runId:'zero',state:'stopped',shutdown:'commands-sent'});check(!emptyProof.artifactIds.length,'actual recovery facade empty proof');
const old=await j.markEmptyTerminal(p,'zero',proof);check(old.archived&&old.cursor===0&&!old.artifactIds.length,'actual empty terminal');check(JSON.stringify(await j.markEmptyTerminal(p,'zero',proof))===JSON.stringify(old),'exact terminal replay');await j.begin({...meta(p,'nonempty'),ownerProjectId:owner,requireReceipt:true});await j.append(p,'nonempty',0,[row(1)]);await j.finalize(p,'nonempty',{state:'stopped',shutdown:'commands-sent',totalRows:1});await reject(()=>j.markEmptyTerminal(p,'nonempty',{...proof,runId:'nonempty'}),/mismatched/);await j.begin({...meta(p,'unknown'),ownerProjectId:owner,requireReceipt:true});await j.finalize(p,'unknown',{state:'stopped',shutdown:'unknown',totalRows:0});await reject(()=>j.markEmptyTerminal(p,'unknown',{...proof,runId:'unknown'}),/mismatched/);j.close();return 7}''')
    print('PASS: actual browser exact empty terminal, rejects nonempty/unknown/foreign/partial')
    ctx.close()
    ctx,page=open_page()
    third=page.evaluate('''async()=>{const j=await journalApi.openChunkJournal(indexedDB);const p='paired-proof';const empty=await j.recover(p,'zero');check(empty.archived&&empty.rows.length===0&&empty.emptyTerminalReceipt.projectId==='original'&&!empty.artifactIds.length,'empty terminal persisted');const pending=await j.listPending(p);check(pending.length===2&&pending.some(r=>r.runId==='nonempty')&&pending.some(r=>r.runId==='unknown'),'unsafe/nonempty still pending');check((await j.recover(p,'nonempty')).rows[0].rawKxciResponse===row(1).rawKxciResponse,'original raw unchanged');j.close();return 3}''')
    print('PASS: second browser restart, empty terminal persisted; existing nonempty and unknown journals retained')
    ctx.close()
    # Native durable ACK is separate from the local raw archive. Use a real
    # dedicated IDB, exact stable IDs and a disposable strict transaction.
    ctx,page=open_page()
    marker=page.evaluate('''async()=>{
      const j=await journalApi.openChunkJournal(indexedDB),p='paired-ack-proof',owner='durable-original';
      const stable=i=>'dkts-routine-paired-'+i.toString(16).padStart(32,'b');
      async function make(i,rows=3){
       const r=stable(i),state=rows?'completed':'stopped',shutdown=rows?'commands-sent':'not-started';
       const artifactIds=rows?['dkts:kxci:'+r+'-c1-s1']:[];
       await j.begin({...meta(p,r),ownerProjectId:owner,requireReceipt:true});
       if(rows)await j.append(p,r,0,Array.from({length:rows},(_,k)=>row(k+1)));
       await j.finalize(p,r,{state,shutdown,totalRows:rows});
       if(rows)await j.markArchived(p,r,artifactIds,{projectId:owner,runId:r,totalRows:rows,tables:[{id:artifactIds[0],rows}]});
       else await j.markEmptyTerminal(p,r,{projectId:owner,runId:r,totalRows:0,state,shutdown});
       return {runId:r,projectId:owner,rows,artifactIds,state,shutdown};
      }
      const acked=await make(1),unacknowledged=await make(2),empty=await make(3,0),failed=await make(4);
      const before=await j.recover(p,unacknowledged.runId),failedBefore=await j.recover(p,failed.runId);
      check(await j.pruneArchived(p,Date.now()+8*864e5)===0,'unacknowledged paired archives all retained');
      for(const delta of [{projectId:'wrong'},{rows:1},{state:'stopped'},{shutdown:'unknown'},{artifactIds:['wrong']}])
       await reject(()=>j.markPairedArchiveAcknowledged(p,unacknowledged.runId,{...unacknowledged,...delta}),/mismatch/);
      check(JSON.stringify(await j.recover(p,unacknowledged.runId))===JSON.stringify(before),'invalid proof no mutation');
      // Force an actual strict IDB transaction to abort after the marker
      // put is queued (not fake successful RAM state). No real user database.
      const original=IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put=function(value,...args){
       const request=original.call(this,value,...args);
       if(value?.runId===failed.runId&&value.pairedNativeArchiveAck){this.transaction.abort();}
       return request;
      };
      try{await reject(()=>j.markPairedArchiveAcknowledged(p,failed.runId,failed),/abort/i);}
      finally{IDBObjectStore.prototype.put=original;}
      check(JSON.stringify(await j.recover(p,failed.runId))===JSON.stringify(failedBefore),'aborted strict write retained original manifest/raw');
      check(await j.markPairedArchiveAcknowledged(p,acked.runId,acked)===true,'exact nonempty ACK');
      check(await j.markPairedArchiveAcknowledged(p,acked.runId,acked)===true,'exact ACK replay');
      check(await j.markPairedArchiveAcknowledged(p,empty.runId,empty)===true,'exact empty ACK');
      const ordinary='ordinary-owned-archive';await j.begin(meta(p,ordinary));await j.append(p,ordinary,0,[row(1)]);
      await j.finalize(p,ordinary,{state:'completed',shutdown:'commands-sent',totalRows:1});await j.markArchived(p,ordinary,['ordinary-data']);
      j.close();return {acked,unacknowledged,empty,failed,before,failedBefore,ordinary};
    }''')
    print('PASS: actual paired ACK strict owner/rows/artifacts/terminal, aborted IDB transaction leaves original manifest and raw rows')
    ctx.close()
    ctx,page=open_page()
    page.evaluate('''async marker=>{
      const j=await journalApi.openChunkJournal(indexedDB),p='paired-ack-proof';
      for(const key of ['acked','empty']){
       const saved=await j.recover(p,marker[key].runId);
       const proof={...saved.pairedNativeArchiveAck};delete proof.schema;
       check(JSON.stringify(proof)===JSON.stringify(marker[key]),'exact local native flag persisted across browser restart');
       check(saved.rows.length===marker[key].rows,'raw row count unchanged');
      }
      check(JSON.stringify(await j.recover(p,marker.unacknowledged.runId))===JSON.stringify(marker.before),'unacked original persisted across browser restart');
      check(JSON.stringify(await j.recover(p,marker.failed.runId))===JSON.stringify(marker.failedBefore),'aborted marker did not survive restart');
      check(await j.pruneArchived(p,Date.now()-7*864e5)===0,'normal recent retention');
      check(await j.pruneArchived(p,Date.now()+8*864e5)===3,'only ACKed pair/zero and ordinary aged journal eligible');
      for(const id of [marker.acked.runId,marker.empty.runId,marker.ordinary])await reject(()=>j.recover(p,id),/Invalid acquisition manifest/);
      check(JSON.stringify(await j.recover(p,marker.unacknowledged.runId))===JSON.stringify(marker.before),'original unacked raw kept after aged cutoff');
      check(JSON.stringify(await j.recover(p,marker.failed.runId))===JSON.stringify(marker.failedBefore),'failed ACK raw kept after aged cutoff');
      j.close();
    }''',marker)
    print('PASS: actual browser restart + seven-day cutoff; exact native ACK permits only existing prune, unacknowledged/failed ones retained')
    ctx.close()

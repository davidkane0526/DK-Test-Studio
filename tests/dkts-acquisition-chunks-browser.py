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

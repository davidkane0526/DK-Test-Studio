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
        page.evaluate('window.DKDSPluginModules={define:(owner,name,api)=>window.journalApi=api}')
        page.add_script_tag(path=str(src))
        page.evaluate('''window.row=n=>({sequence:n,timeS:n/1000,source:'4200A-KXCI-PMU',measurementCompleteness:'complete',rawKxciResponse:'1,4.74E-7,0,0',pulseVoltageV:1,pulseCurrentA:4.74e-7});window.meta=(projectId='p1',runId='r1')=>({projectId,runId,serial:'fixture',startedAt:'2026-11-30T00:00:00Z'});window.check=(v,m)=>{if(!v)throw Error(m)};window.reject=async(fn,pattern)=>{let caught=false;try{await fn()}catch(e){caught=pattern.test(e.message)}if(!caught)throw Error('Expected rejection '+pattern)};true''')
        return ctx,page
    ctx,page=open_page()
    first=page.evaluate('''async()=>{const j=await journalApi.openChunkJournal(indexedDB);await j.begin(meta());await j.begin(meta('p2'));const rows=Array.from({length:250},(_,i)=>row(i+1));await j.append('p1','r1',0,rows);await j.append('p1','r1',250,[row(251)]);await j.append('p1','r1',0,rows);await reject(()=>j.append('p1','r1',0,[row(1)]),/Conflicting/);await reject(()=>j.append('p1','r1',252,[row(253)]),/gap/);await reject(()=>j.append('p1','r1',251,[{...row(252),source:'preview'}]),/Invalid/);check((await j.recover('p2','r1')).cursor===0,'project isolation');let r=await j.recover('p1','r1');check(r.cursor===251&&r.chunkCount===2,'chunk count');await reject(()=>j.finalize('p1','r1',{state:'completed',shutdown:'commands-sent',totalRows:252}),/Uncommitted/);j.close();return 5}''')
    print('PASS: first session, 5 checks (chunks, replay, gap, preview, project isolation/finalize)')
    ctx.close()
    ctx,page=open_page()
    second=page.evaluate('''async()=>{const j=await journalApi.openChunkJournal(indexedDB);let r=await j.recover('p1','r1');check(r.cursor===251&&r.rows[250].rawKxciResponse===row(251).rawKxciResponse&&r.recoveryState==='interrupted'&&r.shutdown==='unknown','reopen recovery');await j.finalize('p1','r1',{state:'interrupted',shutdown:'unknown',totalRows:251});await reject(()=>j.append('p1','r1',251,[row(252)]),/finalized/);await j.markArchived('p1','r1',['artifact1']);check((await j.listPending('p1')).length===0&&(await j.recover('p1','r1')).rows.length===251,'archive receipt');await reject(()=>j.markArchived('p1','r1',['other']),/Conflicting/);await j.begin(meta('p1','race'));const other=await journalApi.openChunkJournal(indexedDB);await Promise.all([j.append('p1','race',0,[row(1)]),other.append('p1','race',0,[row(1)])]);check((await j.recover('p1','race')).chunkCount===1,'two connections same chunk');other.close();j.close();return 5}''')
    print('PASS: browser restart, 5 checks (recovery, finalized lock, archive, receipt conflict, concurrent connection)')
    ctx.close()

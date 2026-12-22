#!/usr/bin/env python3
"""Full offline DKTS startup regression; set DKTS_PREVIEW_HOST to a staged preview's host/."""
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import unquote, urlsplit

from playwright.sync_api import sync_playwright

host = Path(os.environ['DKTS_PREVIEW_HOST']).resolve()
plugin = host / 'src/plugins/dkts-4200a'
origin = 'http://127.0.0.1:18765'
assert (host / 'src/index.html').is_file()


def serve(route):
    """Only files in the test preview; never open a network socket."""
    ref = urlsplit(route.request.url)
    if ref.netloc != '127.0.0.1:18765':
        return route.abort()
    if ref.path == '/fixture':
        return route.fulfill(status=200, content_type='text/html', body='<html></html>')
    file = (host / unquote(ref.path).lstrip('/')).resolve()
    if file.is_relative_to(host) and file.is_file():
        return route.fulfill(path=str(file))
    return route.fulfill(status=404, body='not found')


with TemporaryDirectory() as profile, sync_playwright() as pw:
    def launch(mode=None):
        ctx = pw.chromium.launch_persistent_context(
            profile, executable_path=os.getenv('CHROMIUM', '/usr/bin/chromium'),
            headless=True, args=['--no-sandbox'])
        page = ctx.pages[0]
        page.route('**/*', serve)
        if mode:
            page.add_init_script(f'window.__restoreTestMode={mode!r};' + '''(() => {
              const mode=window.__restoreTestMode;
              if(!mode)return;
              const test=window.__recoverEvidence={raw:0,sawState:false,eager:0,deferred:0,release:null};
              let api;
              Object.defineProperty(window,'DKDSRecovery',{configurable:true,get:()=>api,set:written=>{
                api=Object.freeze({...written,create(storage,options){
                  const get=async key=>{
                    if(key.startsWith('run:')){
                      if(++test.raw===1){
                        test.sawState=document.querySelector('[data-dkts-recovery-preview]')?.innerText.includes('Deferred-start unique pane')===true;
                        if(mode!=='eager')await new Promise(resolve=>{test.release=resolve;});
                      }
                    }
                    return storage.get(key);
                  };
                  const result=written.create({...storage,get},options);
                  return Object.freeze({...result,
                    load(){test.eager++;return result.load();},
                    loadDeferred:mode==='eager'?undefined:()=>{test.deferred++;return result.loadDeferred();}
                  });
                }});
              }});
            })()''')
        return ctx, page

    def fixture(code):
        ctx, page = launch()
        try:
            page.goto(origin + '/fixture')
            page.evaluate('window.modules={};window.DKDSPluginModules={define:(_,k,v)=>modules[k]=v}')
            for path in [host / 'src/core/project/recovery-runtime.js',
                         plugin / 'hardware-capabilities.js', plugin / 'measurement-plan.js', plugin / 'model.js', plugin / 'workspace-recovery.js']:
                page.add_script_tag(path=str(path))
            page.evaluate("""async () => {

              const api = modules.workspaceRecovery.attach(DKDSRecovery);
              const storage=api.indexedDbStorage(indexedDB); const recovery = api.create(storage);
              const projectId = 'project-' + '1'.repeat(32);
              const bucket = 'dkts-device', runId = 'dkts-kxci-42-1';
            """ + code + '}')
        finally:
            ctx.close()


    fixture("""
      const state=modules.model.initial(); state.pages[0].name='Deferred-start unique pane';
      const ids=['defer-a','defer-b'];
      for(const runId of ids) await recovery.savePublication({
        runId,kind:'run',projectId,artifactIds:['dkts:kxci:'+runId],
        result:{runId,startedAt:'2026-12-12T02:00:00Z',finishedAt:'2026-12-12T02:00:01Z',
          serial:'KI-fixture',runState:'completed',scope:{pageId:state.pages[0].id,routineId:'base',pageKind:'pulse'},
          rows:[{sequence:1,timeS:0.01,source:'4200A-KXCI-PMU',measurementCompleteness:'complete',
            pulseResource:'PMU1-1',pulseChannelSequence:1,pulseMode:'waveform',pulseProgram:'segment-arb',
            pulseVoltageV:0.1,pulseCurrentA:1e-6,pulseStatusRaw:'0',rawKxciResponse:'0.1,1e-6,0,0'}]}});
      await recovery.saveSnapshot({state,artifactIds:ids.map(id=>'dkts:kxci:'+id),projectId});
    """)
    for mode in ['deferred','eager','switched','broken']:
        if mode=='broken':
            fixture("await storage.delete('run:defer-b');")
        ctx, page=launch(mode)
        if mode=='broken':page.add_init_script("Object.defineProperty(window,'showSaveFilePicker',{value:undefined,configurable:true})")
        try:
            page.on('console',lambda m: print(m.type,m.text[:450],flush=True) if m.text.startswith(('DKTS recovery','REC-GUARD')) else None)
            page.on('pageerror',lambda e:print('PAGEERR', e,flush=True))
            page.goto(origin+'/src/index.html')
            if mode!='eager':
                page.wait_for_function('!!window.__recoverEvidence?.release',timeout=30000)
                assert page.evaluate('__recoverEvidence.sawState')
                assert page.evaluate("""async()=>!(await DKDSKernel.call('data.artifacts.list',{kind:'data.table'},{source:'view'})).some(x=>String(x.id).startsWith('dkts:kxci:defer-'))""")
                if mode=='broken':
                    page.locator('#saveProjectBtn').click()
                    with page.expect_download(timeout=10000) as output:
                        page.locator('#projectSaveAsBtn').click()
                    content=Path(output.value.path()).read_text()
                    assert 'Deferred-start unique pane' not in content
                    assert 'dkts:kxci:defer-' not in content
                    saved=json.loads(content)
                    assert saved['host']['projectId']!='project-'+'1'*32
                    assert not saved['dataModel']['artifacts']
                if mode=='switched':
                    page.locator('#newProjectTabBtn').click()
                page.evaluate('__recoverEvidence.release()')
            if mode in ('deferred','eager'):
                page.wait_for_function("""async()=> (await DKDSKernel.call('data.artifacts.list',{kind:'data.table'},{source:'view'}))?.filter(x=>String(x.id).startsWith('dkts:kxci:defer-')).length===2""",timeout=15000)
            else:
                page.locator('[data-dkts-recovery-preview]').wait_for(state='detached',timeout=15000)
                assert page.evaluate("""async()=>!(await DKDSKernel.call('data.artifacts.list',{kind:'data.table'},{source:'view'})).some(x=>String(x.id).startsWith('dkts:kxci:defer-'))""")
            if mode=='eager':
                assert page.evaluate('__recoverEvidence.eager===1 && __recoverEvidence.deferred===0')
            print('PASS',mode,flush=True)
        finally:
            ctx.close()

        fixture("""
          const saved=await storage.get('snapshot'),first=await storage.get('run:defer-a');
          if(saved?.projectId!==projectId||saved.artifactIds.length!==2||!first||first.result.rows.length!==1)
            throw Error('Original snapshot lost or overwritten');
        """)

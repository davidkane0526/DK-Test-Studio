#!/usr/bin/env python3
"""Full offline DKTS startup regression; set DKTS_PREVIEW_HOST to a staged preview's host/."""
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
    def launch():
        ctx = pw.chromium.launch_persistent_context(
            profile, executable_path=os.getenv('CHROMIUM', '/usr/bin/chromium'),
            headless=True, args=['--no-sandbox'])
        page = ctx.pages[0]
        page.route('**/*', serve)
        return ctx, page

    def fixture(code):
        ctx, page = launch()
        try:
            page.goto(origin + '/fixture')
            page.evaluate('window.modules={};window.DKDSPluginModules={define:(_,k,v)=>modules[k]=v}')
            for path in [host / 'src/core/project/recovery-runtime.js',
                         plugin / 'acquisition-chunks.js', plugin / 'workspace-recovery.js']:
                page.add_script_tag(path=str(path))
            page.evaluate("""async () => {
              const journal = await modules.acquisitionChunks.openChunkJournal(indexedDB);
              const api = modules.workspaceRecovery.attach(DKDSRecovery);
              const recovery = api.create(api.indexedDbStorage(indexedDB));
              const projectId = 'project-' + '1'.repeat(32);
              const bucket = 'dkts-device', runId = 'dkts-kxci-42-1';
            """ + code + '}')
        finally:
            ctx.close()

    fixture("""
      const rows = [1,2].map(n => ({sequence:n,timeS:n/1000,source:'4200A-KXCI-PMU',
        measurementCompleteness:'complete',pulseResource:'PMU1-'+n,pulseChannelSequence:1,
        pulseMode:'waveform',pulseProgram:'segment-arb',pulseVoltageV:n,pulseCurrentA:n*1e-6,
        pulseStatusRaw:'0',rawKxciResponse:n+','+n+'E-6,0,0'}));
      await journal.begin({projectId:bucket, runId, serial:'KI-1', ownerProjectId:projectId,
        startedAt:'2026-12-12T02:00:00Z', requireReceipt:true,
        scope:{pageId:'a',routineId:'base',pageKind:'pulse'}});
      await journal.append(bucket,runId,0,rows);
    """)

    for initial in [True, False]:
        ctx, page = launch()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text[:240])
                if m.type == 'error' or m.text.startswith('DKTS recovery') else None)
        try:
            page.goto(origin + '/src/index.html')
            if initial:
                page.get_by_text('待恢复的测量记录', exact=True).first.wait_for(timeout=30000)
                page.locator('button[data-dialog-action="confirm"]').filter(has_text='导入').click(timeout=30000)
                page.wait_for_function("""async () => {
                  const db = await new Promise((resolve,reject)=>{
                    const q = indexedDB.open('dkts-raw-acquisition-v1');
                    q.onsuccess = () => resolve(q.result); q.onerror = () => reject(q.error);
                  });
                  try {
                    return await new Promise((resolve,reject)=>{
                      const q = db.transaction('runs').objectStore('runs').getAll();
                      q.onsuccess = () => resolve(q.result.length === 1 && q.result[0].archived);
                      q.onerror = () => reject(q.error);
                    });
                  } finally { db.close(); }
                }""", timeout=30000)
            page.get_by_text('2 条记录', exact=False).first.wait_for(timeout=30000)
            body = page.locator('body').inner_text()
            assert '待恢复的测量记录' not in body and body.count('中断') == 2, body[-500:]
            assert not errors, errors
        finally:
            ctx.close()

        fixture("""
          const saved = await recovery.load(), run = await journal.recover(bucket,runId);
          if(saved?.projectId !== projectId || saved.runs.length !== 1 || saved.artifactIds.length !== 2)
            throw Error('Wrong project or missing child tables');
          if(!run.archived || run.receipt.tables.length !== 2 || run.final.shutdown !== 'unknown')
            throw Error('Missing receipt or false shutdown status');
        """)
        print('PASS: first import' if initial else 'PASS: full UI restart, no repeat prompt',
              '— two interrupted child tables and matching stable project')

#!/usr/bin/env python3
"""Offline journal / DKDS recovery crash boundaries. No transport or instrument."""
import os
from pathlib import Path
from subprocess import check_output
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
native = root / 'integrations/dkds-native'
core = Path(check_output(['node', 'tools/dkds-source.cjs'], cwd=root, text=True).strip()) / 'src/core'
scripts = [core / 'data/model.js', core / 'project/recovery-runtime.js',
           native / 'measurement-data.js', native / 'acquisition-chunks.js',
           native / 'workspace-recovery.js']

BOOT = """async () => {
  const api = modules.workspaceRecovery.attach(DKDSRecovery);
  const workspace = api.create(api.indexedDbStorage(indexedDB));
  const journal = await modules.acquisitionChunks.openChunkJournal(indexedDB);
  const artifacts = DKDSData.createStore();
  const projectId = 'project-' + '1'.repeat(32);
  const ctx = {data: {model:DKDSData, artifacts},
    project: {current: () => ({id:'tab', projectId})}};
  const bucket = 'dkts-device', runId = 'dkts-kxci-42-1';
  const ids = () => artifacts.listMetadata().map(x => x.id);
  const check = (ok, msg) => {if (!ok) throw Error(msg)};
  const reject = async (fn, match) => {
    try {await fn()} catch(e) {if (match.test(e.message)) return; throw e}
    throw Error('Expected rejection: ' + match);
  };
  Object.assign(window, {api, workspace, journal, artifacts, projectId, ctx, bucket, runId, ids, check, reject,
    pending: async () => (await journal.listPending(bucket)).length,
    recover: () => journal.recover(bucket, runId),
    replay: (result,write = false) => api.restoreTables(ctx, modules.measurementData, result, {write}),
    persist: (result, published, overrides = {}) => api.persist({
      ctx, result, published, recovery:workspace, journal, bucket, kind:'run', origin:api.owner(ctx.project),
      snapshot:() => ({state:{pages:[{id:'a'}]}, projectId, artifactIds:ids()}), ...overrides})});
}"""

with TemporaryDirectory() as profile, sync_playwright() as pw:
    def session(code):
        context = pw.chromium.launch_persistent_context(
            profile, executable_path=os.getenv('CHROMIUM', '/usr/bin/chromium'),
            headless=True, args=['--no-sandbox'])
        try:
            page = context.pages[0]
            page.route('**/*', lambda route: route.fulfill(
                status=200, content_type='text/html', body='<html></html>'))
            page.goto('http://127.0.0.1:18765/')
            page.evaluate('window.modules={};window.DKDSPluginModules={define:(_,key,api)=>modules[key]=api}')
            for script in scripts:
                page.add_script_tag(path=str(script))
            page.evaluate(BOOT)
            page.evaluate(code)
        finally:
            context.close()

    session("""async () => {
      const meta = {projectId:bucket, runId, serial:'KI-1', ownerProjectId:projectId,
        startedAt:'2026-12-12T02:00:00Z', requireReceipt:true,
        scope:{pageId:'a',routineId:'base',pageKind:'pulse'}};
      const rows = [1,2].map(n => ({sequence:n,timeS:n/1000,source:'4200A-KXCI-PMU',
        measurementCompleteness:'complete',pulseResource:'PMU1-'+n,pulseChannelSequence:1,
        pulseMode:'waveform',pulseProgram:'segment-arb',pulseVoltageV:n,pulseCurrentA:n*1e-6,
        pulseStatusRaw:'0',rawKxciResponse:n+','+n+'E-6,0,0'}));
      await journal.begin(meta);
      await journal.append(bucket,runId,0,rows);
      check(await pending() === 1,'pending raw acquisition missing');
      await reject(() => journal.markArchived(bucket,runId,['child1']), /unfinalized/);
    }""")
    print('PASS: unfinalized dual-channel measurement survives without a false receipt')
    session("""async () => {
      const run = await recover(), result = api.recoveredResult(run);
      check(run.shutdown === 'unknown' && run.rows.length === 2,'interruption not retained');
      const first = replay(result,true), [a,b] = ids();
      check(first.inserted === 2,'expected two PMU child tables');
      artifacts.remove(b);
      const rev = artifacts.artifactRevision(a);
      await reject(() => persist(result,first.published), /Missing or conflicting/);
      check((await workspace.load()) === null && await pending() === 1,'partial falsely archived');
      const again = replay(result,true);
      check(again.inserted === 1 && artifacts.artifactRevision(a) === rev,'existing child overwritten');
      await reject(() => persist(result,again.published,{interrupted:true,journal:{
         finalize:journal.finalize,markArchived:async () => {throw Error('lost receipt')}}}), /lost receipt/);
      check(await pending() === 1,'journal must survive loss after durable snapshot');
    }""")
    print('PASS: partial child rejected; only missing table restored; lost final receipt stays pending')
    session("""async () => {
      const saved = await workspace.load(), run = await recover();
      check(saved.projectId === projectId && saved.runs.length === 1,'snapshot project lost');
      check(run.final.state === 'interrupted' && run.final.shutdown === 'unknown','unsafe status');
      const result = api.recoveredResult(run);
      replay(saved.runs[0].result,true);
      const verified = replay(result);
      check(verified.inserted === 0 && ids().length === 2,'duplicate replay');
      await reject(() => journal.markArchived(bucket,runId,ids()),/mismatched/);
      const proof = await persist(result,verified.published);
      const receipt = (await recover()).receipt;
      await journal.markArchived(bucket,runId,proof.artifactIds,receipt);
      await reject(() => journal.markArchived(bucket,runId,proof.artifactIds,
        {...receipt,projectId:'project-'+'2'.repeat(32)}), /mismatched/);
      check(await pending() === 0, 'not archived after retry');
    }""")
    print('PASS: committed snapshot replay is idempotent; incomplete and wrong-owner receipts rejected')
    session("""async () => {
      const saved = await workspace.load(), run = await recover();
      check(await pending() === 0 && run.archived && run.receipt.totalRows === 2,'missing archive');
      check(run.receipt.tables.length === 2 && run.receipt.tables.every(t=>t.rows===1),'bad table proof');
      check(saved.runs[0].result.rows[1].rawKxciResponse === '2,2E-6,0,0','raw response changed');
      check(JSON.stringify(saved.artifactIds)===JSON.stringify(run.artifactIds),'orphan receipt');
    }""")
    print('PASS: restart retains matching raw payload, durable project references and per-table receipt')

'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createJournal}=require('../integrations/dkds-native/acquisition-journal.js');
// Test-only disk adapter. Atomic rename + fsync, single writer serialized here.
function backend(dir){
 let queue=Promise.resolve();
 const file=id=>path.join(dir,Buffer.from(id).toString('hex')+'.json');
 const read=async id=>fs.existsSync(file(id))?JSON.parse(fs.readFileSync(file(id),'utf8')):null;
 return {read,list:async()=>fs.readdirSync(dir).filter(x=>x.endsWith('.json')).map(x=>JSON.parse(fs.readFileSync(path.join(dir,x),'utf8'))),transact(id,update){
  const job=queue.then(async()=>{const value=update(await read(id));const tmp=file(id)+'.tmp';const fd=fs.openSync(tmp,'w');try{fs.writeFileSync(fd,JSON.stringify(value));fs.fsyncSync(fd);}finally{fs.closeSync(fd);}fs.renameSync(tmp,file(id));const d=fs.openSync(dir,'r');try{try{fs.fsyncSync(d);}catch(e){if(process.platform!=='win32'||e.code!=='EPERM')throw e;}}finally{fs.closeSync(d);}return JSON.parse(JSON.stringify(value));});queue=job.catch(()=>{});return job;
 }};
}
const row=n=>({sequence:n,timeS:n/1000,source:'4200A-KXCI-PMU',measurementCompleteness:'complete',rawKxciResponse:'1.0007,4.74E-7,0,0',pulseVoltageV:1.0007,pulseCurrentA:4.74e-7});
const meta=(p='p1',r='r1')=>({projectId:p,runId:r,serial:'fixture',scope:{pageId:'page'},startedAt:'2026-11-30T00:00:00Z'});
const final=n=>({state:'completed',shutdown:'commands-sent',totalRows:n});
function fixture(fn){return async()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dkts-journal-'));try{await fn(createJournal(backend(dir)),dir);}finally{fs.rmSync(dir,{recursive:true,force:true});}};}
test('committed batches survive closing and reopening the storage',fixture(async(j,d)=>{await j.begin(meta());await j.append('p1','r1',0,[row(1),row(2)]);await j.append('p1','r1',2,[row(3)]);const r=await createJournal(backend(d)).recover('p1','r1');assert.deepEqual(r.rows,[row(1),row(2),row(3)]);assert.equal(r.shutdown,'unknown');assert.equal(r.recoveryState,'interrupted');}));
test('same run id in two projects does not mix raw records',fixture(async j=>{await j.begin(meta());await j.begin(meta('p2'));await j.append('p1','r1',0,[row(1)]);assert.equal((await j.recover('p2','r1')).cursor,0);assert.equal((await j.listPending('p1')).length,1);}));
test('exact retry is idempotent; changed retry and gap rejected',fixture(async j=>{await j.begin(meta());await j.append('p1','r1',0,[row(1)]);await j.append('p1','r1',0,[row(1)]);await assert.rejects(j.append('p1','r1',0,[{...row(1),rawKxciResponse:'different'}]),/Conflicting/);await assert.rejects(j.append('p1','r1',2,[row(3)]),/gap/);assert.equal((await j.recover('p1','r1')).cursor,1);}));
test('concurrent batch requests serialize without overwriting',fixture(async j=>{await j.begin(meta());await Promise.all([j.append('p1','r1',0,[row(1)]),j.append('p1','r1',1,[row(2)])]);assert.equal((await j.recover('p1','r1')).cursor,2);}));
test('reject synthetic preview or missing raw response',fixture(async j=>{await j.begin(meta());await assert.rejects(j.append('p1','r1',0,[{...row(1),source:'preview'}]),/Invalid/);await assert.rejects(j.append('p1','r1',0,[{...row(1),rawKxciResponse:''}]),/Invalid/);}));
test('final state requires all rows committed; no append afterward',fixture(async j=>{await j.begin(meta());await j.append('p1','r1',0,[row(1)]);await assert.rejects(j.finalize('p1','r1',final(2)),/Uncommitted/);await j.finalize('p1','r1',final(1));await assert.rejects(j.append('p1','r1',1,[row(2)]),/finalized/);assert.equal((await j.recover('p1','r1')).recoveryState,'completed');}));
test('archive receipt preserves raw data and excludes pending list',fixture(async j=>{await j.begin(meta());await j.append('p1','r1',0,[row(1)]);await assert.rejects(j.markArchived('p1','r1',['a1']),/unfinalized/);await j.finalize('p1','r1',final(1));await j.markArchived('p1','r1',['a1']);assert.equal((await j.listPending('p1')).length,0);assert.deepEqual((await j.recover('p1','r1')).rows,[row(1)]);}));
test('storage commit failure never advances durable cursor',fixture(async(j,d)=>{await j.begin(meta());const b=backend(d),bad=createJournal({...b,transact:async()=>{throw Error('disk full');}});await assert.rejects(bad.append('p1','r1',0,[row(1)]),/disk full/);assert.equal((await j.recover('p1','r1')).cursor,0);await j.append('p1','r1',0,[row(1)]);assert.equal((await j.recover('p1','r1')).cursor,1);}));
test('missing stable identity and duplicate begin fail closed',fixture(async j=>{await assert.rejects(j.begin(meta('')),/Stable/);await j.begin(meta());await assert.rejects(j.begin(meta()),/already exists/);}));
test('corrupt cursor is not silently repaired',fixture(async(j,d)=>{await j.begin(meta());await j.append('p1','r1',0,[row(1)]);const b=backend(d);await b.transact(JSON.stringify(['p1','r1']),r=>({...r,cursor:8}));await assert.rejects(j.recover('p1','r1'),/Corrupt/);}));

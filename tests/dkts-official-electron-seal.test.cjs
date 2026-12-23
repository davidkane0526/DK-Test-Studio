'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {historyFor}=require('../tools/dkts-official-electron-seal.cjs');
const old={version:'0.8.264',sha256:'a'.repeat(64)},current={version:'0.8.265',sha256:'b'.repeat(64)};
test('packaged baseline history includes only exact immutable lower verified records and requires current record',()=>{
 assert.deepEqual(historyFor([old],old.version,old.sha256),[]);
 assert.deepEqual(historyFor([old,current],current.version,current.sha256),[old]);
 assert.throws(()=>historyFor([old],current.version,current.sha256),/Record the exact current SDK baseline/);
 assert.throws(()=>historyFor([old,current],current.version,'c'.repeat(64)),/history entry/);
 assert.throws(()=>historyFor([old,current],old.version,old.sha256),/history entry/);
 assert.throws(()=>historyFor([old,{...old,sha256:'c'.repeat(64)},current],current.version,current.sha256),/history entry/);
 assert.throws(()=>historyFor([old,{...current,version:'invalid'}],current.version,current.sha256),/Invalid baseline version/);
});

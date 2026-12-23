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

test('canonical committed SDK archive matches the immutable baseline history on every checkout platform',()=>{
 const {readSource}=require('../tools/native-plugin-source.cjs');
 const {file}=require('../tools/dkds-source.cjs');
 const {writePackage}=require(file('tools/sdk/plugin-package-codec.js'));
 const {createHash}=require('node:crypto');
 const model=readSource(),archive=writePackage(model);
 const digest=createHash('sha256').update(archive).digest('hex');
 const history=require('../updates/plugin-recovery/baseline-history.json');
 assert.doesNotThrow(()=>historyFor(history,model.manifest.version,digest));
});

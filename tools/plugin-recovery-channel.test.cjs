'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {validDescriptor,validatePackage,verifiedDirectory,sha,filename,base,exactKey,minimumCoreVersionFor}=require('./plugin-recovery-channel.cjs');
const bytes=Buffer.from('synthetic ZIP bytes');const file=filename('0.8.259');
const row={schema:'dkts-plugin-channel-v1',id:'com.dkts.keithley-4200',version:'0.8.259',apiVersion:'1.19.0',minimumCoreVersion:'3.72.87',packageFormat:2,bytes:bytes.length,sha256:sha(bytes),file,url:base+file,commit:'a'.repeat(40),publishedAt:'2026-12-22T00:00:00.000Z'};
const raw=x=>Buffer.from(JSON.stringify(x,null,2)+'\n');const manifest={...row,pluginType:'workbench',workspace:{activity:'dkts-keithley-4200'},window:{activity:'dkts-keithley-4200'}};const reader=()=>({manifest});
test('only compatible lane exact canonical descriptor accepted',()=>{assert.deepEqual(validDescriptor(raw(row)),row);exactKey();for(const change of [{version:'0.8.258'},{minimumCoreVersion:'3.72.83'},{url:'http://example.com'},{file:'../abc'},{apiVersion:'1.20.0'},{bytes:10*1024*1024+1},{commit:'main'},{sha256:'A'.repeat(64)},{extra:true}])assert.throws(()=>validDescriptor(raw({...row,...change})));assert.throws(()=>validDescriptor(Buffer.concat([raw(row),Buffer.from('\n')])));assert.throws(()=>validDescriptor(Buffer.from(raw(row).toString().replace('"schema":','"schema":"zz", "schema":'))));});
test('digest mismatches and embedded package identity rejected',()=>{assert.equal(validatePackage(row,bytes,reader),row);assert.throws(()=>validatePackage(row,Buffer.from('bad'),reader));assert.throws(()=>validatePackage(row,bytes,()=>({manifest:{...manifest,version:'0.8.258'}})));assert.throws(()=>validatePackage(row,bytes,()=>({manifest:{...manifest,systemCritical:true}})));});
test('verified release always requires detached verifier, exact inventory and bytes',()=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'recovery-channel-test-'));try{fs.writeFileSync(path.join(d,'latest-recovery.json'),raw(row));fs.writeFileSync(path.join(d,file),bytes);const fake=()=>{};assert.throws(()=>verifiedDirectory(d,reader,fake));fs.writeFileSync(path.join(d,'latest-recovery.json.sig'),'synthetic verifier fixture');assert.throws(()=>verifiedDirectory(d,reader,()=>{throw Error('bad signature')}),/bad signature/);let calls=0;const out=verifiedDirectory(d,reader,()=>calls++);assert.equal(calls,1);assert(out.archive.equals(bytes));fs.writeFileSync(path.join(d,'surprise.js'),'x');assert.throws(()=>verifiedDirectory(d,reader,fake));}finally{fs.rmSync(d,{recursive:true,force:true})}});

test('immutable historical floors are preserved and .287 requires two compatible desktop cores',()=>{
 const descriptor=(version,minimumCoreVersion)=>({...row,version,minimumCoreVersion,file:filename(version),url:base+filename(version)});
 for(let patch=259;patch<=286;patch++){
  const version='0.8.'+patch,historical=descriptor(version,'3.72.87');
  assert.equal(minimumCoreVersionFor(version),'3.72.87');
  assert.deepEqual(validDescriptor(raw(historical)),historical);
  assert.throws(()=>validDescriptor(raw(descriptor(version,'3.72.126'))));
 }
 for(const version of ['0.8.287','0.8.288','0.8.289','0.8.290']){
  const next=descriptor(version,'3.72.126');
  assert.equal(minimumCoreVersionFor(version),'3.72.126');
  assert.deepEqual(validDescriptor(raw(next)),next);
  assert.throws(()=>validDescriptor(raw(descriptor(version,'3.72.87'))));
  assert.throws(()=>validDescriptor(raw(descriptor(version,'3.72.125'))));
 }
 assert.throws(()=>minimumCoreVersionFor('0.8.258'));
 assert.throws(()=>minimumCoreVersionFor('0.8.0287'));
});

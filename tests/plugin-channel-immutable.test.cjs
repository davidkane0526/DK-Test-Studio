'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {publish}=require('../tools/publish-plugin-channel.cjs');
const {nativeZip}=require('./plugin-zip-fixture.cjs');
const {source,bytes,info}=nativeZip();
function make(t){
 const dist=fs.mkdtempSync(path.join(os.tmpdir(),'dkts-zip-')),out=path.join(dist,'plugin-2');
 t.after(()=>fs.rmSync(dist,{recursive:true,force:true}));
 const input=path.join(dist,info.file),previous=path.join(dist,'prior.json');
 fs.writeFileSync(input,bytes);
 return {dist,out,input,previous,stage:prior=>publish(dist,out,'b'.repeat(40),prior)};
}
test('A retry preserves the published ZIP, commit and date; clean staging has the same outcome',t=>{
 const f=make(t),first=publish(f.dist,f.out,'a'.repeat(40));
 assert.deepEqual(f.stage(),first);
 fs.copyFileSync(path.join(f.out,'latest.json'),f.previous);
 assert.deepEqual(publish(f.dist,path.join(f.dist,'second'),'c'.repeat(40),f.previous),first);
 assert.deepEqual(fs.readdirSync(f.out).sort(),[info.file,'latest.json'].sort());
 assert.deepEqual(fs.readFileSync(path.join(f.out,info.file)),bytes);
});
test('A newer snapshot or a same-version digest change cannot be replaced',t=>{
 const f=make(t);
 for(const patch of [{version:'99.0.0'},{id:'other'},{version:'?'},{packageFormat:1},{sha256:'f'.repeat(64)},{file:'alternate.dkplugin'}]){
  fs.writeFileSync(f.previous,JSON.stringify({...info,...patch}));
  assert.throws(()=>f.stage(f.previous),/older|Invalid|immutable/);
  assert.equal(fs.existsSync(f.out),false);
 }
});
test('JSON payloads and damaged ZIPs never replace a published descriptor',t=>{
 const f=make(t),first=f.stage(),corrupt=Buffer.from(bytes);
 corrupt[32]^=1;
 for(const rejected of [JSON.stringify(source),corrupt,bytes.subarray(0,bytes.length-8)]){
  fs.writeFileSync(f.input,rejected);assert.throws(()=>f.stage());
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(f.out,'latest.json'))),first);
  assert.deepEqual(fs.readFileSync(path.join(f.out,info.file)),bytes);
 }
});
test('A destination with different bytes is never silently overwritten',t=>{
 const f=make(t);fs.mkdirSync(f.out);fs.writeFileSync(path.join(f.out,info.file),'changed');
 assert.throws(()=>f.stage(),/immutable/);
 assert.deepEqual(fs.readdirSync(f.out),[info.file]);
});

'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createHash}=require('node:crypto');
const {publish}=require('../tools/publish-plugin-channel.cjs');
const {readSource}=require('../tools/native-plugin-source.cjs');
const digest=body=>createHash('sha256').update(body).digest('hex');
function setup(t){
 const dist=fs.mkdtempSync(path.join(os.tmpdir(),'dkts-pair-'));
 t.after(()=>fs.rmSync(dist,{recursive:true,force:true}));
 const pkg=readSource(),{version}=pkg.manifest;
 const file='DKTS-4200A-native-v'+version+'.dkplugin',payload=JSON.stringify(pkg,null,2)+'\n';
 const out=path.join(dist,'plugin-2'),previous=path.join(dist,'prior.json');
 fs.writeFileSync(path.join(dist,file),payload);
 const stage=(options={})=>publish(dist,out,'f'.repeat(40),{withFormat2:true,...options});
 const inventory=()=>Object.fromEntries(fs.readdirSync(out).sort().map(name=>[name,digest(fs.readFileSync(path.join(out,name)))]));
 return {dist,out,previous,file,payload,stage,inventory};
}
test('paired channel keeps immutable files and reruns without changing the descriptor',t=>{
 const {out,dist,file,payload,stage,inventory}=setup(t);
 const primary=stage({withFormat2:false}),first=stage();
 assert.equal(first.sha256,primary.sha256);assert.equal(first.file,file);
 const original=inventory();
 assert.deepEqual(publish(dist,out,'d'.repeat(40),{withFormat2:true}),first);
 assert.throws(()=>stage({withFormat2:false}),/Format 2/);
 fs.writeFileSync(path.join(dist,file),payload+'\n');
 assert.throws(()=>stage(),/immutable/);
 assert.deepEqual(inventory(),original);
});
test('clean output checks previous snapshot; mixed, stale and downgraded descriptors fail before writing',t=>{
 const {out,dist,previous,stage}=setup(t);
 const first=stage(),fresh=path.join(dist,'fresh');
 const prepare=row=>{
  fs.writeFileSync(previous,JSON.stringify(row));
  return publish(dist,fresh,'a'.repeat(40),{withFormat2:true,previousChannel:previous});
 };
 for(const change of [
   {commit:null},{commit:'a'.repeat(41)},{publishedAt:[]},{publishedAt:'wrong'},{schema:'unknown'},{id:'some.other.id'},{apiVersion:'99.0.0'},{version:'0.0.x'},{version:'0.8.106'},
   {sha256:'0'.repeat(64)},{bytes:first.bytes+1},{file:'no.dkplugin'},
   {format2:null},...['apiVersion','version','id','packageFormat','file','sha256','bytes'].map(k=>({format2:{...first.format2,[k]:k==='sha256'?'a'.repeat(64):'wrong'}}))
 ]){
  assert.throws(()=>prepare({...first,...change}));assert.equal(fs.existsSync(path.join(fresh,'latest.json')),false);
 }
 const rowAt=version=>({...first,version,file:'DKTS-4200A-native-v'+version+'.dkplugin',format2:undefined});
 assert.throws(()=>prepare(rowAt('99.0.0')),/older/);
 assert.equal(fs.existsSync(path.join(fresh,'latest.json')),false);
 const newer=prepare(rowAt('0.8.110'));assert.equal(newer.sha256,first.sha256);
 assert.deepEqual(newer.format2,first.format2);
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(out,'latest.json'))),first);
});
test('failed pair publication keeps existing descriptor and assets intact, with no staged targets left',t=>{
 const {out,stage,inventory}=setup(t);
 const primary=stage({withFormat2:false}),before=inventory(),latest=path.join(out,'latest.json');
 const original=fs.renameSync;
 let tripped=false;
 try{
  fs.renameSync=function(from,to){if(to===latest){tripped=true;throw Error('fixture: descriptor rename refused');}return original(from,to);};
  assert.throws(()=>stage(),/fixture: descriptor/);assert(tripped);
 }finally{fs.renameSync=original;}
 assert.deepEqual(inventory(),before);
 const occupied=path.join(out,primary.file.replace('.dkplugin','-format2.dkplugin'));
 fs.writeFileSync(occupied,'reserved');
 const snapshot=inventory();
 assert.throws(()=>stage(),/immutable/);assert.deepEqual(inventory(),snapshot);
});

test('a missing, corrupt or substituted retained pair cannot publish a new index or disturb the last rollback files',t=>{
 const {dist,out,previous,stage,inventory}=setup(t);
 const current=stage(),old='DKTS-4200A-native-v0.8.195.dkplugin';
 // Use a separate pre-pair descriptor so failures exercise the input bytes
 // rather than being rejected earlier by the .196 descriptor guard.
 fs.writeFileSync(previous,JSON.stringify({...current,file:old,version:'0.8.195',format2:undefined}));
 fs.writeFileSync(path.join(out,old),'already staged rollback');
 const saved=inventory(),dir=path.join(dist,'retained');
 fs.mkdirSync(dir);
 const install=()=>stage({previousChannel:previous,retain196From:dir});
 const reject=reason=>{assert.throws(install,reason);assert.deepEqual(inventory(),saved);};
 reject(/ENOENT|Missing or changed/);
 const json=path.join(dir,'DKTS-4200A-native-v0.8.196.dkplugin');
 fs.writeFileSync(json,'truncated');reject(/Missing or changed/);
 fs.writeFileSync(json,Buffer.alloc(1490559));reject(/Missing or changed/);
 fs.writeFileSync(previous,JSON.stringify({...current,file:path.basename(json),version:'0.8.196',format2:undefined}));
 reject(/Invalid previous/);
 assert.throws(()=>stage({retain196From:dir}),/require/i);
 assert.throws(()=>stage({retain196From:dir,previousChannel:previous,withFormat2:false}),/require/i);
 assert.deepEqual(inventory(),saved);
});

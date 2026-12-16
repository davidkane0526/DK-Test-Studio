'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createHash}=require('node:crypto');
const {publish}=require('../tools/publish-plugin-channel.cjs');
const {readSource}=require('../tools/native-plugin-source.cjs');
const digest=body=>createHash('sha256').update(body).digest('hex');
// Exercise the historical .195/.196/.197 rejection paths independently of
// today's manifest. A later build MUST be rejected before those reads.
// This descriptor-only probe never stages a positive package or re-labels
// current bytes as older releases. Load the unmodified, private staging routine rather
// than exporting a second publication entry point just for tests.
function published201(row){
 const version='0.8.201',base='DKTS-4200A-native-v'+version;
 return {...row,version,file:base+'.dkplugin',bytes:1502764,
  sha256:'eb3c27ccc24c5e8b4d2c70d33049d0de4266001432be8b304f5598dd9d82b84e',
  format2:{...row.format2,version,file:base+'-format2.dkplugin',bytes:1479708,
   sha256:'3cdb33904684df547beb196545b831ca6e36dc0eb1365979b1f59cd48715f96e'}};
}
function published204(row){
 const version='0.8.204',base='DKTS-4200A-native-v'+version;
 return {...row,version,file:base+'.dkplugin',bytes:1502865,
  sha256:'3d3d12bfe64808a21e18b797b15cedb27580e1f92a91aa223895e31e3f54c32e',
  format2:{...row.format2,version,file:base+'-format2.dkplugin',bytes:1479809,
   sha256:'3c5ddc5b5d85cd1585547dcb5a33ee6156b8f6660af197e3550f19af1b66d37d'}};
}
function historicalRejection(out,row,projection){
 const file=require.resolve('../tools/publish-plugin-channel.cjs');
 const load=require('node:vm').compileFunction(fs.readFileSync(file,'utf8')+'\nreturn stageFiles;',
  ['require','module','__dirname'],{filename:file});
 const stageFiles=load(require('node:module').createRequire(file),{exports:{}},path.dirname(file));
 const name='DKTS-4200A-native-v0.8.198',version='0.8.198';
 const held={...row,version,file:name+'.dkplugin',bytes:1499265,
  sha256:'87289813357b3323bd4135353e14bb51b0e4954995bef58631aec972f522b4fa',
  format2:{...row.format2,version,file:name+'-format2.dkplugin',bytes:1476299,
   sha256:'08fd7363d8b7d2431f95e38b26463a2af19cef3b81cc3da083163144aebe3c4d'}};
 return ({previousChannel,retain196From,retain197From,retain198From,retain201From})=>
  stageFiles(out,projection||held,[],previousChannel,retain196From,retain197From,retain198From,retain201From);
}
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
 const probe=historicalRejection(out,current);
 const install=()=>probe({previousChannel:previous,retain196From:dir});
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

test('cached .197 requires both pinned packages before creating a new index',t=>{
 const {dist,out,previous,stage,inventory}=setup(t);
 const row=stage(),saved=inventory();
 const version='0.8.197',file='DKTS-4200A-native-v'+version;
 const old={...row,version,file:file+'.dkplugin',bytes:1498155,
  sha256:'ac138af3466e946d31a900ea60e481ae7b36b1e0703067fb4c0e1212cce71f3c',
  format2:{...row.format2,version,file:file+'-format2.dkplugin',bytes:1475209,
   sha256:'57b12a68741ae8a3ea319081963b0a48f06b09089f205a545c17c7594f12898a'}};
 const retain196From=path.join(dist,'196'),retain197From=path.join(dist,'197');
 fs.mkdirSync(retain196From);fs.mkdirSync(retain197From);
 const options={previousChannel:previous,retain196From,retain197From};
 const write=value=>fs.writeFileSync(previous,JSON.stringify(value));
 const probe=historicalRejection(out,row);
 const reject=(reason,opts)=>{assert.throws(()=>opts?stage(opts):probe(options),reason);assert.deepEqual(inventory(),saved);};
 write(old);
 // Live deployment cannot jump from a genuine .197 descriptor to a later pair.
 reject(/Cannot advance beyond 0\.8\.198/,options);
 reject(/require/i,{previousChannel:previous,retain197From});
 reject(/require/i,{retain196From,retain197From});
 reject(/require/i,{...options,withFormat2:false});
 for(const change of [{format2:undefined},{bytes:old.bytes-1},{sha256:'0'.repeat(64)},
  {format2:{...old.format2,bytes:old.format2.bytes+1}},{format2:{...old.format2,sha256:'2'.repeat(64)}}]){
  write({...old,...change});reject(/Invalid previous/);
 }
 // Use a pre-pair input here so unrelated same-number test bytes do not
 // trigger immutability before the archived files themselves are read.
 write({...old,version:'0.8.195',file:'DKTS-4200A-native-v0.8.195.dkplugin',format2:undefined});
 reject(/ENOENT.*0\.8\.197/);
 const json=path.join(retain197From,old.file);
 fs.writeFileSync(json,'short');reject(/Missing or changed retained plugin.*0\.8\.197/);
 fs.writeFileSync(json,Buffer.alloc(old.bytes));reject(/Missing or changed retained plugin.*0\.8\.197/);
});

test('the .198 archive activation depends on previous published metadata, not the planned bundle',t=>{
 const {dist,out,previous,stage,inventory}=setup(t);
 const {archive198Needed}=require('../tools/publish-plugin-channel.cjs');
 const row=stage(),saved=inventory(),json=fs.readFileSync(path.join(dist,row.file));
 const params=version=>({...row,version,file:'DKTS-4200A-native-v'+version+'.dkplugin',
  format2:{...row.format2,version,file:'DKTS-4200A-native-v'+version+'-format2.dkplugin'}});
 const pin={...params('0.8.198'),bytes:1499265,sha256:'87289813357b3323bd4135353e14bb51b0e4954995bef58631aec972f522b4fa',
  format2:{...params('0.8.198').format2,bytes:1476299,sha256:'08fd7363d8b7d2431f95e38b26463a2af19cef3b81cc3da083163144aebe3c4d'}};
 const set=p=>{fs.writeFileSync(previous,JSON.stringify(p));return archive198Needed(previous);};
 const dirs={retain196From:path.join(dist,'196'),retain197From:path.join(dist,'197'),retain198From:path.join(dist,'198')};
 for(const dir of Object.values(dirs))fs.mkdirSync(dir);
 assert.equal(set(params('0.8.197')),false);
 assert.equal(set({...params('0.8.20'),format2:undefined}),false); // numeric comparison
 assert.equal(set(pin),true);
 assert.equal(set(params('0.8.199')),true);
 assert.equal(set(params('0.10.0')),true);
 for(const bad of [{...pin,version:'0.8.0198'},{...pin,id:'different'},{...pin,apiVersion:'1.18.0'},
  {...pin,format2:undefined},{...pin,sha256:'0'.repeat(64)},{...pin,bytes:pin.bytes+1},
  {...pin,format2:{...pin.format2,sha256:'1'.repeat(64)}},{...params('0.8.199'),format2:undefined},
  {...pin,file:'../foreign'},{...pin,publishedAt:[]},{...pin,format2:{...pin.format2,file:'https://invalid.example/asset'}}]){
  assert.throws(()=>set(bad),/Invalid previous/);
 }
 assert.equal(set(params('0.8.197')),false);
 assert.throws(()=>stage({previousChannel:previous,...dirs}),/not yet advertised/);
 assert.equal(set(pin),true);
 assert.throws(()=>stage({previousChannel:previous,retain196From:dirs.retain196From,retain197From:dirs.retain197From}),/requires both retained 0\.8\.198/);
 assert.throws(()=>stage({previousChannel:previous,retain198From:dirs.retain198From}),/requires the older/);
 // Freeze the first .201 projection so .198 I/O negatives remain reachable after later bumps.
 const probe=historicalRejection(out,row,published201(row));
 if(row.version!=='0.8.201')
  assert.throws(()=>stage({previousChannel:previous,...dirs}),/Cannot advance beyond 0\.8\.201/);
 assert.throws(()=>probe({previousChannel:previous,...dirs}),/ENOENT.*0\.8\.198/);
 const file=path.join(dirs.retain198From,pin.file);
 fs.writeFileSync(file,'short');assert.throws(()=>probe({previousChannel:previous,...dirs}),/changed retained plugin.*0\.8\.198/);
 fs.writeFileSync(file,Buffer.alloc(pin.bytes));assert.throws(()=>probe({previousChannel:previous,...dirs}),/changed retained plugin.*0\.8\.198/);
 assert.deepEqual(inventory(),saved);assert.deepEqual(fs.readFileSync(path.join(dist,row.file)),json);
});

test('published .201 requires its exact JSON and ZIP before any staging, including a rerun',t=>{
 const {dist,out,previous,stage,inventory}=setup(t),row=stage(),before=inventory();
 const live=published201(row),version=live.version;
 const dir=path.join(dist,'cached');fs.mkdirSync(dir);
 const old={previousChannel:previous,retain196From:dir,retain197From:dir,retain198From:dir};
 const all={...old,retain201From:dir};
 const probe=historicalRejection(out,row,published204(row));
 const reject=(re,meta=live,opts=all)=>{
  fs.writeFileSync(previous,JSON.stringify(meta));
  assert.throws(()=>probe(opts),re);
  assert.deepEqual(inventory(),before);
 };
 reject(/requires both retained 0\.8\.201/,live,old);
 reject(/requires the older 0\.8\.198/,live,{...all,retain198From:undefined});
 reject(/Invalid previous/,{...live,format2:undefined});
 reject(/Invalid previous/,{...live,sha256:'a'.repeat(64)});
 reject(/Invalid previous/,{...live,format2:{...live.format2,bytes:live.format2.bytes-1}});
 fs.writeFileSync(previous,JSON.stringify(live));
 if(row.version!=='0.8.204')assert.throws(()=>stage(all),/Cannot advance beyond 0\.8\.204/);
 reject(/ENOENT.*0\.8\.201\.dkplugin/);
 const file=path.join(dir,live.file);
 fs.writeFileSync(file,Buffer.alloc(live.bytes));
 reject(/changed retained plugin.*0\.8\.201\.dkplugin/);
 // No historical binary fixture is needed: when building .201, use the real pair.
 if(row.version===version){
  assert.equal(row.sha256,live.sha256);assert.deepEqual(row.format2,live.format2);
  fs.copyFileSync(path.join(dist,live.file),file);
  reject(/ENOENT.*0\.8\.201-format2/);
  const zip=path.join(dir,live.format2.file),data=fs.readFileSync(path.join(dist,'plugin-2',live.format2.file));
  data[data.length-1]^=1;fs.writeFileSync(zip,data);
  reject(/changed retained plugin.*0\.8\.201-format2/);
  data[data.length-1]^=1;fs.writeFileSync(zip,data);
  reject(/ENOENT.*0\.8\.198/); // .201 never substitutes for an older pair.
 }
});

test('cached .204 requires its exact pair and every older archive before writing',t=>{
 const {dist,previous,stage,inventory}=setup(t),row=stage(),before=inventory(),live=published204(row);
 const dir=path.join(dist,'cached');fs.mkdirSync(dir);
 const dirs={previousChannel:previous,retain196From:dir,retain197From:dir,retain198From:dir,retain201From:dir,retain204From:dir};
 const reject=(re,meta=live,opts=dirs)=>{
  fs.writeFileSync(previous,JSON.stringify(meta));assert.throws(()=>stage(opts),re);assert.deepEqual(inventory(),before);
 };
 reject(/requires both retained 0\.8\.204/,live,{...dirs,retain204From:undefined});
 reject(/requires the older 0\.8\.201/,live,{...dirs,retain201From:undefined});
 reject(/Invalid previous/,{...live,format2:undefined});
 reject(/Invalid previous/,{...live,sha256:'a'.repeat(64)});
 reject(/Invalid previous/,{...live,format2:{...live.format2,bytes:live.format2.bytes-1}});
 reject(/ENOENT.*0\.8\.204\.dkplugin/);
 fs.writeFileSync(path.join(dir,live.file),Buffer.alloc(live.bytes));
 reject(/changed retained plugin.*0\.8\.204\.dkplugin/);
});

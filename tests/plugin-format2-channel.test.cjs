'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const {newerVersion,sha256Hex}=require(require('../tools/dkds-source.cjs').file('src/core/plugins/package-check-runtime.js'));
const {channelSession}=require('./plugin-channel-session.cjs');
const id='com.dkts.keithley-4200',apiVersion='1.19.0',manifest={id,apiVersion,version:'0.8.195'};
const next={...manifest,version:'0.8.196'},pkg={schema:1,manifest:next,files:{}};
const json=Buffer.from(JSON.stringify(pkg)),binary=Buffer.from('opaque bytes for routing tests only');
const hash=b=>createHash('sha256').update(b).digest('hex');
const describe=(file,bytes)=>({...next,file,bytes:bytes.length,sha256:hash(bytes)});
const legacy=describe('legacy.dkplugin',json),partner={...describe('next.dkplugin',binary),packageFormat:2};
const feed={schema:'dkts-plugin-channel-v1',...legacy,format2:partner};
// A reader spy tests selection and handoff, not ZIP validity. The separate
// SDK integration uses a real 4200 package, the SDK and the Desktop host.
function fixture({reader=true,info=feed,serve,decode,decision}={}){
 const calls=[],writes=[];
 const packages={newerVersion,sha256Hex,install:async (p,o)=>{writes.push([p.manifest.version,o.enable]);return {requiresRestart:true};}};
 const session=channelSession({manifest,info,packages,decision,
  serve:serve||((file)=>new Response(file===legacy.file?json:binary))});
 if(reader)packages.readPackage=async (bytes,expected)=>{
  calls.push({...expected});
  assert.equal(hash(bytes),expected.sha256);assert.equal(bytes.length,expected.bytes);
  assert.equal(expected.id,id);assert.equal(expected.version,next.version);assert.equal(expected.apiVersion,apiVersion);
  return decode?decode(session.state,bytes,expected):pkg;
 };
 return {...session,calls,writes,packages};
}
test('both interactive and automation installs gate ZIP on an actual reader, not version numbers',async()=>{
 for(const action of ['manual','auto'])for(const reader of [false,true]){
  const s=fixture({reader});await s[action]();
  assert.deepEqual(s.urls,['latest.json',reader?partner.file:legacy.file]);
  assert.deepEqual(s.writes,[[next.version,true]]);assert.equal(s.pending.pending,next.version);
  assert.equal(s.calls.length,reader?1:0);if(reader)assert.equal(s.calls[0].packageFormat,2);
 }
 const only=fixture({info:{...feed,format2:undefined}});await only.auto();
 assert.deepEqual(only.urls,['latest.json',legacy.file]);assert.equal(only.calls[0].packageFormat,1);
 const declined=fixture({decision:'later'});await declined.manual();
 assert.deepEqual(declined.urls,['latest.json']);assert.deepEqual(declined.writes,[]);
});
test('bad paired descriptors never fetch either package or trigger an implicit downgrade',async()=>{
 for(const changed of [null,{},...[
  {id:'other'},{version:'0.8.197'},{apiVersion:'1.18.0'},{file:'../x.dkplugin'},{file:'a\\b.dkplugin'},
  {file:'LEGACY.dkplugin'},{file:'https://bad.invalid/p.dkplugin'},{packageFormat:1},{packageFormat:'2'},
  {sha256:legacy.sha256},{sha256:'0'.repeat(63)},{bytes:1.5},{bytes:'17'},{bytes:0},{bytes:10*1024*1024+1}
 ].map(change=>({...partner,...change}))]){
  const s=fixture({info:{...feed,format2:changed}});await assert.rejects(s.auto(),/更新通道信息无效/);
  assert.deepEqual(s.urls,['latest.json']);assert.deepEqual(s.writes,[]);
 }
 for(const changed of [{bytes:0},{version:'x'},{packageFormat:2},{apiVersion:null},{commit:'x'.repeat(16384)}]){
  const s=fixture({info:{...feed,...changed}});await assert.rejects(s.auto(),/更新通道信息无效|大小超过/);
  assert.deepEqual(s.urls,['latest.json']);assert.deepEqual(s.writes,[]);
 }
});
test('bad content, failed transfer, reader refusal and identity changes stop before install',async()=>{
 for(const opts of [
  {serve:()=>new Response(binary.subarray(1))},{serve:()=>new Response(Buffer.concat([binary,binary]))},
  {serve:()=>new Response(Buffer.alloc(binary.length))},{serve:()=>new Response(null,{status:503})},
  {serve:()=>{throw Error('offline');}},{decode:()=>{throw Error('invalid ZIP');}},
  {decode:()=>({...pkg,schema:2})},...['id','version','apiVersion'].map(key=>({decode:()=>({...pkg,manifest:{...next,[key]:'wrong'}})}))
 ]){
  const s=fixture(opts);await assert.rejects(s.auto());assert.deepEqual(s.urls,['latest.json',partner.file]);
  assert.deepEqual(s.writes,[]);assert.equal(s.pending.pending,undefined);
 }
 let canceled=false;
 const overflow=fixture({serve:()=>new Response(new ReadableStream({
  start(c){c.enqueue(binary);c.enqueue(Uint8Array.of(1));},cancel(){canceled=true;}
 }))});
 await assert.rejects(overflow.auto(),/大小/);assert.equal(canceled,true);assert.equal(overflow.calls.length,0);
 const cut=fixture({serve:()=>new Response(new ReadableStream({
  start(c){c.enqueue(binary.subarray(0,5));},pull(c){c.error(Error('interrupted'));}
 }))});
 await assert.rejects(cut.auto(),/interrupted/);assert.deepEqual(cut.writes,[]);assert.deepEqual(cut.urls,['latest.json',partner.file]);
});
test('both entry points recheck late hardware and install permission after the asynchronous reader',async()=>{
 for(const action of ['auto','manual'])for(const phase of ['busy','unknown','withdrawn']){
  const s=fixture({decode:async state=>{
   await Promise.resolve();
   if(phase==='withdrawn')delete s.packages.install;
   if(phase==='busy')state.idle=false;
   if(phase==='unknown')state.unknown=true;
   return pkg;
  }});
  if(action==='auto')await assert.rejects(s.auto(),/测量进行中|不支持安装/);
  else {await s.manual();assert.match(s.alerts.at(-1).message,/测量进行中|不支持安装/);}
  assert.equal(s.calls.length,1);assert.deepEqual(s.writes,[]);assert.equal(s.pending.pending,undefined);
 }
 const revoked=fixture({serve:()=>{delete revoked.packages.readPackage;return new Response(binary);}});
 await assert.rejects(revoked.auto(),/不再支持读取/);assert.deepEqual(revoked.writes,[]);
});

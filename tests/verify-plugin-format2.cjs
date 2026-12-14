#!/usr/bin/env node
'use strict';
// Run explicitly against a Core that exposes the SDK codec and the Desktop
// read-only bridge. The default DKTS pin intentionally has neither yet.
// No network, device, account, actual installation, or product version change.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const os=require('node:os'),vm=require('node:vm'),{createHash}=require('node:crypto');
const {readSource}=require('../tools/native-plugin-source.cjs');
const {publish}=require('../tools/publish-plugin-channel.cjs');
const {source}=require('../tools/dkds-source.cjs');
const {channelSession}=require('./plugin-channel-session.cjs');
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
async function run(temp){
 const core=source(),host=require(path.join(core,'desktop/plugin-package-reader.js'));
 const check=fs.readFileSync(path.join(core,'src/core/plugins/package-check-runtime.js'),'utf8');
 const pkg=readSource(),{id,version,apiVersion}=pkg.manifest;
 const json=Buffer.from(JSON.stringify(pkg,null,2)+'\n'),name='DKTS-4200A-native-v'+version+'.dkplugin';
 const file=path.join(temp,name),out=path.join(temp,'channel');
 fs.writeFileSync(file,json);
 const primary=publish(temp,out);
 assert.equal(primary.format2,undefined);assert.deepEqual(fs.readFileSync(path.join(out,name)),json);
 const info=publish(temp,out,'',{withFormat2:true});
 const zip=fs.readFileSync(path.join(out,info.format2.file));
 assert.deepEqual(fs.readFileSync(path.join(out,name)),json);
 assert.equal(zip.readUInt32LE(),0x04034b50);assert.equal(info.format2.sha256,digest(zip));
 assert.deepEqual(info.format2,publish(temp,out,'',{withFormat2:true}).format2);
 assert.deepEqual(host.readPluginPackageFile(path.join(out,info.format2.file)),pkg);
 const listing=fs.readFileSync(path.join(out,'latest.json'));
 fs.writeFileSync(file,JSON.stringify({...pkg,files:{...pkg.files,'plugin.js':'stale'}}));
 assert.throws(()=>publish(temp,out,'',{withFormat2:true}),/current sources/);
 assert.deepEqual(fs.readFileSync(path.join(out,'latest.json')),listing);
 assert.deepEqual(fs.readFileSync(path.join(out,name)),json);
 assert.deepEqual(fs.readFileSync(path.join(out,info.format2.file)),zip);
 const setup=(meta,payload)=>{
  const writes=[],reads=[];
  // Use the actual renderer API and production Desktop reader. Replace
  // Electron transport with structured clone and stop at installer handoff.
  const window={electronAPI:{isElectronApp:true,pluginReadPackage(bytes,pin){
   reads.push(pin.packageFormat);return structuredClone(host.readPinnedPluginPackage(bytes,pin));
  }},DKDSPlugins:{external:{installPackage(p,opts){writes.push({p,enable:opts.enable});}}}};
  vm.runInNewContext(check,{window,Uint8Array,crypto:globalThis.crypto});
  const packages=window.DKDSPackageCheck.forPlugin(id);
  assert.equal(typeof packages.readPackage,'function');
  const s=channelSession({manifest:{id,version:'0.0.0',apiVersion},info:meta,packages,serve:()=>new Response(payload)});
  return {...s,writes,reads};
 };
 for(const [meta,payload,format] of [[primary,json,1],[info,zip,2]]){
  const s=setup(meta,payload);await s.auto();
  assert.deepEqual(s.urls,['latest.json',format===2?info.format2.file:name]);
  assert.deepEqual(s.reads,[format]);assert.equal(s.writes.length,1);
  assert.deepEqual(structuredClone(s.writes[0]),{p:pkg,enable:true});
 }
 const corrupt=Buffer.from(zip);corrupt[Math.floor(zip.length/2)]^=1;
 const fake=Buffer.from(JSON.stringify(pkg));
 const rehashed=bytes=>({...info,format2:{...info.format2,bytes:bytes.length,sha256:digest(bytes)}});
 const altered={...info,version:'99.0.1',format2:{...info.format2,version:'99.0.1'}};
 for(const [meta,payload] of [[info,corrupt],[rehashed(corrupt),corrupt],[rehashed(fake),fake],[altered,zip]]){
  const s=setup(meta,payload);await assert.rejects(s.auto());assert.deepEqual(s.writes,[]);
  assert.deepEqual(s.urls,['latest.json',info.format2.file]);assert.equal(s.pending.pending,undefined);
 }
 console.log(JSON.stringify({id,version,apiVersion,files:Object.keys(pkg.files).length,
  legacy:digest(json),zip:digest(zip),deterministic:true,desktopFile:true,readerFormats:[1,2],denied:4,install:'spy only'}));
}
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'dkts-format-pair-'));
run(tmp).catch(error=>{console.error(error.stack);process.exitCode=1;}).finally(()=>fs.rmSync(tmp,{recursive:true,force:true}));

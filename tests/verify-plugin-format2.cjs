#!/usr/bin/env node
'use strict';
// Run the shipped updater and public package API on a real, offline DKTS ZIP.
// Stop at installer handoff; no profile, device or instrument is touched.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const os=require('node:os'),vm=require('node:vm');
const {nativeZip,digest}=require('./plugin-zip-fixture.cjs');
const {publish}=require('../tools/publish-plugin-channel.cjs');
const {file}=require('../tools/dkds-source.cjs');
const {channelSession}=require('./plugin-channel-session.cjs');

async function run(temp){
 const host=require(file('desktop/plugin-package-reader.js'));
 const check=fs.readFileSync(file('src/core/plugins/package-check-runtime.js'),'utf8');
 const {source:pkg,info:expected,bytes:zip}=nativeZip(),{id,version,apiVersion}=expected;
 const archive=path.join(temp,expected.file),out=path.join(temp,'channel');
 fs.writeFileSync(archive,zip);
 const info=publish(temp,out);
 assert.deepEqual(fs.readFileSync(path.join(out,info.file)),zip);
 assert.equal(zip.readUInt32LE(),0x04034b50);assert.equal(info.sha256,digest(zip));
 assert.deepEqual(info,publish(temp,out));
 assert.deepEqual(host.readPluginPackageFile(archive),pkg);
 const setup=(meta,payload,platform)=>{
  const writes=[],reads=[];
  // Both production readers run here. Replace only Electron IPC and the final
  // persistence call. The Android branch loads the shipped WebView bridge.
  const window={addEventListener(){},DKDSPlugins:{external:{installPackage(p,opts){writes.push({p,enable:opts.enable});}}}};
  const context=vm.createContext({window,Uint8Array,crypto:globalThis.crypto,TextEncoder,TextDecoder,
   DKDSStyleGate:{},DKDSPlatformPresentationContract:require(file('sdk/platform-presentation-contract.js')),
   document:{addEventListener(){},documentElement:{classList:{add(){}},dataset:{dkdsHost:'mobile'}}},
   location:{search:'?reactNative=1'},URLSearchParams,atob,setTimeout,clearTimeout,structuredClone});
  if(platform==='isNativeClient'){
   window.ReactNativeWebView={postMessage(message){
    const {id,type}=JSON.parse(message);
    assert.equal(type,'ready');
    window.__DKDS_NATIVE_RESOLVE__(id,true,null);
   }};
   const read=name=>fs.readFileSync(file(name),'utf8');
   const {mobilePluginArchive}=require(file('mobile/scripts/mobile-plugin-archive.js'));
   for(const js of [read('src/core/host/mobile-plugin-package.js'),mobilePluginArchive(file('.')),read('src/web-bridge.js')])
    vm.runInContext(js,context);
  }else window.electronAPI={isElectronApp:true,pluginReadPackage:(bytes,pin)=>structuredClone(host.readPinnedPluginPackage(bytes,pin))};
  assert.equal(window.electronAPI[platform],true);
  const bridge=window.electronAPI;
  window.electronAPI={...bridge,pluginReadPackage(bytes,pin){reads.push(pin.packageFormat);return bridge.pluginReadPackage(bytes,pin);}};
  vm.runInContext(check,context);
  const packages=window.DKDSPackageCheck.forPlugin(id);
  assert.equal(typeof packages.readPackage,'function');
  const s=channelSession({manifest:{id,version:'0.0.0',apiVersion},info:meta,packages,serve:()=>new Response(payload)});
  return {...s,writes,reads};
 };
 const corrupt=Buffer.from(zip);corrupt[Math.floor(zip.length/2)]^=1;
 const fake=Buffer.from(JSON.stringify(pkg));
 const rehashed=bytes=>({...info,bytes:bytes.length,sha256:digest(bytes)});
 for(const platform of ['isElectronApp','isNativeClient']){
  for(const entry of ['auto','manual']){
   const s=setup(info,zip,platform);await s[entry]();
   assert.deepEqual(s.urls,['latest.json',info.file]);
   assert.deepEqual(s.reads,[2]);assert.equal(s.writes.length,1);
   assert.deepEqual(structuredClone(s.writes[0]),{p:pkg,enable:true});
  }
  for(const [meta,payload] of [[info,corrupt],[rehashed(corrupt),corrupt],[rehashed(fake),fake],[{...info,version:'99.0.1'},zip]]){
   const s=setup(meta,payload,platform);await assert.rejects(s.auto());assert.deepEqual(s.writes,[]);
   assert.deepEqual(s.urls,['latest.json',info.file]);assert.equal(s.pending.pending,undefined);
  }
 }
 console.log(JSON.stringify({id,version,apiVersion,files:Object.keys(pkg.files).length,
  zip:digest(zip),bytes:zip.length,desktopFile:true,rendererRoutes:4,denied:8,install:'spy only'}));
}
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'dkts-zip-'));
run(tmp).catch(error=>{console.error(error.stack);process.exitCode=1;}).finally(()=>fs.rmSync(tmp,{recursive:true,force:true}));

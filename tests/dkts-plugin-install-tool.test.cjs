'use strict';
// R-20261201-002: MCP/AI plugin install tool (dkts.plugin_install).
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {newerVersion,sha256Hex}=require(require('../tools/dkds-source.cjs').file('src/core/plugins/package-check-runtime.js'));
const js=require('./workbench-source.cjs').workbenchSource();
const {readPinnedPluginPackage}=require(require('../tools/dkds-source.cjs').file('desktop/plugin-package-reader.js'));
const {nativeZip,digest}=require('./plugin-zip-fixture.cjs');
const {bytes,args,info,source}=nativeZip();
const block=js.slice(js.indexOf('  function assertInstrumentIdle'),js.indexOf('  async function installPluginUpdate'));
const semverSource=js.slice(js.indexOf('  const semver='),js.indexOf('\n',js.indexOf('  const semver=')));
assert.match(semverSource,/const semver=/);

function harness({idle=true,shutdownUnknown=false,version='0.8.61',channel=null,subtle=true}={}){
 const installs=[],statuses=[];
 const env={
  manifest:{id:'com.dkts.keithley-4200',version,apiVersion:info.apiVersion},tr:(zh)=>zh,instrumentIdle:()=>idle,
  measurementRuntime:{status:()=>({shutdownUnknown})},
  pluginInstaller:()=>async(pkg,options)=>{installs.push({pkg,options});return {requiresRestart:true,installationKind:'override'};},
  newerVersion,sha256Hex:bytes=>sha256Hex(bytes,subtle?globalThis.crypto:{}),
  ctx:{packages:{readPackage:readPinnedPluginPackage},status:{set:s=>statuses.push(s)}},PLUGIN_CHANNEL:'https://example.invalid/plugin/',
  pluginUpdatePrefs:{set(){}},rememberInstalled:()=>{},official:()=>undefined,app:{recoveryCapabilities:{deferred:false}},ws:{},
  fetch:async url=>{
   if(!channel)throw Error('offline');
   if(url.includes('latest.json'))return new Response(JSON.stringify(channel.info));
   return new Response(channel.bytes);
  }
 };
 const names=Object.keys(env);
 const factory=new Function(...names,'let pluginUpdate=null;'+semverSource+'\n'+block+';return installPluginForAutomation;');
 return {install:factory(...names.map(n=>env[n])),installs,statuses};
}
test('MCP passes the ZIP unchanged, with WebCrypto and WebView hash paths',async()=>{
 for(const subtle of [true,false]){
  const h=harness({subtle});
  const result=await h.install(args,'studio-mcp');
  assert.equal(result.installedVersion,info.version);
  assert.equal(result.requiresRestart,true);
  assert.equal(h.installs.length,1);
  assert.deepEqual(h.installs[0].pkg,source);
 }
});
test('refuses legacy JSON, wrong hash, wrong identity, older versions and a busy instrument',async()=>{
 await assert.rejects(harness().install({...args,sha256:'0'.repeat(64)}),/SHA-256 校验失败/);
 await assert.rejects(harness().install({...args,sha256:null}),/缺少插件包 SHA-256/);
 const json=Buffer.from(JSON.stringify(source));
 await assert.rejects(harness().install({packageText:json.toString(),sha256:digest(json)}),/packageBase64/);
 await assert.rejects(harness().install({...args,packageBase64:json.toString('base64'),sha256:digest(json)}));
 await assert.rejects(harness().install({...args,version:'9.9.1'}));
 await assert.rejects(harness({version:'9.0.0'}).install(args),/不高于当前/);
 assert.equal((await harness({version:'9.0.0'}).install({...args,allowDowngrade:true})).installedVersion,info.version);
 await assert.rejects(harness({idle:false}).install(args),/测量进行中/);
 await assert.rejects(harness({shutdownUnknown:true}).install(args),/关断未确认/);
 await assert.rejects(harness().install({}),/packageBase64/);
});
test('channel mode downloads latest.json package and verifies size and hash',async()=>{
 const h=harness({channel:{info,bytes}});
 assert.equal((await h.install({channel:true})).installedVersion,info.version);
 assert.deepEqual(h.installs[0].pkg,source);
 await assert.rejects(harness({channel:{info:{...info,bytes:1},bytes}}).install({channel:true}),/大小/);
});

test('the tool is registered as dkts.plugin_install',()=>{
 const workflow=fs.readFileSync(path.join(__dirname,'../integrations/dkds-native/ai-workflow.js'),'utf8');
 assert.match(workflow,/plugin_install:\[false,/);
 assert.match(js,/installPlugin:\(args,source\)=>installPluginForAutomation\(args,source\)/);
});

test('tablet helper builds the exact ZIP command and rejects a JSON file',t=>{
 const {localZipArgs,parseArgs}=require('../tools/dev-plugin-install.cjs');
 const temp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'dkts-mcp-zip-'));
 t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
 const file=path.join(temp,info.file);
 fs.writeFileSync(file,bytes);
 assert.deepEqual(localZipArgs(file),args);
 fs.writeFileSync(file,JSON.stringify(source));
 assert.throws(()=>localZipArgs(file));
 const opts=parseArgs(['--adb','10.0.0.5:37123','--token','t']);
 assert.equal(opts.mcp,'http://10.0.0.5:8766/mcp');
 assert.equal(opts.app,'studio.dk.test');
});

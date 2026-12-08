'use strict';
// R-20261201-002: MCP/AI plugin install tool (dkts.plugin_install).
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {newerVersion,sha256Hex}=require(require('../tools/dkds-source.cjs').file('src/core/plugins/package-check-runtime.js'));
const js=require('./workbench-source.cjs').workbenchSource();
const block=js.slice(js.indexOf('  function assertPluginInstallAllowed'),js.indexOf('  async function installPluginUpdate'));

function harness({idle=true,shutdownUnknown=false,version='0.8.61',channel=null,subtle=true}={}){
 const installs=[],statuses=[];
 const env={
  manifest:{id:'com.dkts.keithley-4200',version},tr:(zh)=>zh,instrumentIdle:()=>idle,
  measurementRuntime:{status:()=>({shutdownUnknown})},
  pluginInstaller:()=>async(pkg,options)=>{installs.push({pkg,options});return {requiresRestart:true,installationKind:'override'};},
  newerVersion,sha256Hex:bytes=>sha256Hex(bytes,subtle?globalThis.crypto:{}),
  ctx:{status:{set:s=>statuses.push(s)}},PLUGIN_CHANNEL:'https://example.invalid/plugin/',
  pluginUpdatePrefs:{set(){}},rememberInstalled:()=>{},
  fetch:async url=>{
   if(!channel)throw Error('offline');
   if(url.includes('latest.json'))return {ok:true,json:async()=>channel.info};
   return {ok:true,arrayBuffer:async()=>channel.bytes.buffer.slice(channel.bytes.byteOffset,channel.bytes.byteOffset+channel.bytes.length)};
  }
 };
 const names=Object.keys(env);
 const factory=new Function(...names,'let pluginUpdate=null;'+block+';return installPluginForAutomation;');
 return {install:factory(...names.map(n=>env[n])),installs,statuses};
}
const pkgText=(version,id='com.dkts.keithley-4200')=>JSON.stringify({manifest:{id,version},entry:'plugin.js',files:{}});
const sha=text=>crypto.createHash('sha256').update(text).digest('hex');

test('installs a newer DKTS package sent as text with matching SHA-256',async()=>{
 for(const subtle of [true,false]){
  const h=harness({subtle}),text=pkgText('0.8.62');
  const result=await h.install({packageText:text,sha256:sha(text)},'studio-mcp');
  assert.equal(result.installedVersion,'0.8.62');
  assert.equal(result.requiresRestart,true);
  assert.equal(h.installs.length,1);
  assert.equal(h.installs[0].pkg.manifest.version,'0.8.62');
 }
});

test('refuses wrong hash, foreign ID, older version and busy instrument',async()=>{
 const text=pkgText('0.8.62');
 await assert.rejects(harness().install({packageText:text,sha256:'0'.repeat(64)}),/SHA-256 校验失败/);
 await assert.rejects(harness().install({packageText:text}),/缺少插件包 SHA-256/);
 const foreign=pkgText('9.0.0','com.example.other');
 await assert.rejects(harness().install({packageText:foreign,sha256:sha(foreign)}),/只能安装 DKTS 插件/);
 const old=pkgText('0.8.60');
 await assert.rejects(harness().install({packageText:old,sha256:sha(old)}),/不高于当前/);
 assert.equal((await harness().install({packageText:old,sha256:sha(old),allowDowngrade:true})).installedVersion,'0.8.60');
 await assert.rejects(harness({idle:false}).install({packageText:text,sha256:sha(text)}),/测量进行中/);
 await assert.rejects(harness({shutdownUnknown:true}).install({packageText:text,sha256:sha(text)}),/关断未确认/);
 await assert.rejects(harness().install({}),/packageText/);
});

test('channel mode downloads latest.json package and verifies size and hash',async()=>{
 const text=pkgText('0.8.63'),bytes=new TextEncoder().encode(text);
 const info={schema:'dkts-plugin-channel-v1',id:'com.dkts.keithley-4200',version:'0.8.63',file:'DKTS-4200A-native-v0.8.63.dkplugin',bytes:bytes.length,sha256:sha(text)};
 const h=harness({channel:{info,bytes}});
 assert.equal((await h.install({channel:true})).installedVersion,'0.8.63');
 await assert.rejects(harness({channel:{info:{...info,bytes:1},bytes}}).install({channel:true}),/大小/);
});

test('the tool is registered as dkts.plugin_install',()=>{
 const workflow=fs.readFileSync(path.join(__dirname,'../integrations/dkds-native/ai-workflow.js'),'utf8');
 assert.match(workflow,/plugin_install:\[false,/);
 assert.match(js,/installPlugin:\(args,source\)=>installPluginForAutomation\(args,source\)/);
});

test('dev install script finds dialog buttons in a uiautomator dump',()=>{
 const {findNode,parseArgs}=require('../tools/dev-plugin-install.cjs');
 const xml='<hierarchy><node index="0" text="稍后" bounds="[100,200][300,260]"/><node index="1" text="安装更新" bounds="[400,200][600,260]"/></hierarchy>';
 assert.deepEqual(findNode(xml,/^(安装更新|Install update)$/),{label:'安装更新',x:500,y:230});
 assert.equal(findNode(xml,/^确定$/),null);
 const opts=parseArgs(['--adb','10.0.0.5:37123','--token','t']);
 assert.equal(opts.mcp,'http://10.0.0.5:8766/mcp');
 assert.equal(opts.app,'studio.dk.test');
});

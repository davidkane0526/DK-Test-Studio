'use strict';
// AI access rules and the AI light of the DKDS that DKTS is built from.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {file}=require('../tools/dkds-source.cjs');
const read=name=>fs.readFileSync(file(name),'utf8');
const source=read('src/core/host/ai-presence.js');
// Core 3.72.64 listens to window blur and dispatches operation status events.
const browserWindow=(properties={})=>Object.assign(new EventTarget(),{matchMedia:()=>({matches:false})},properties);
const browserGlobals={CustomEvent,URLSearchParams,location:{pathname:'/',search:''}};
function load(){
 const seen=[],window=browserWindow();
 const context={...browserGlobals,window,document:{addEventListener(){},visibilityState:'hidden'},setTimeout,clearTimeout,console};
 vm.runInNewContext(read('src/core/host/automation-data-policy.js'),context);
 vm.runInNewContext(read('src/core/host/studio-kernel-runtime.js'),context);
 vm.runInNewContext(source,context);
 const real=window.DKDSAiPresence;
 window.DKDSAiPresence={run:(id,args,readOnly,work)=>{seen.push([id,readOnly]);return real.run(id,args,readOnly,work);}};
 const K=window.DKDSKernel;
 K.configure({projectList:()=>'list',pluginInstallPackage:()=>'installed',pluginInstall:()=>'installed'});
 window.DKDSCapabilities={invoke:()=>'open'};
 window.DKDSUI={actions:{invoke:(activity,id)=>'did '+id}};
 window.DKDSPlugins={activities:{active:()=>''}};
 return {K,seen,window};
}
test('AI and MCP calls pass through the presence once and keep their result',async()=>{
 const {K,seen}=load();
 for(const from of ['mcp','ai-agent'])assert.equal(await K.call('ui.action.invoke',{id:'x'},{source:from}),'did x');
 assert.equal(await K.call('project.list',{},{source:'mcp'}),'list');
 assert.deepEqual(seen,[['ui.action.invoke',false],['ui.action.invoke',false],['project.list',true]]);
});
test('user calls show nothing and access checks still apply',async()=>{
 const {K,seen,window}=load();
 assert.equal(await K.call('ui.action.invoke',{id:'x'}),'did x');
 assert.deepEqual(seen,[]);
 const capability={id:'mock',method:'mock'};
 assert.equal(await K.call('core.capabilities.invoke',capability,{source:'mcp'}),'open');
 await assert.rejects(K.call('core.capabilities.invoke',{},{source:'mcp'}),/missing id, method/);
 window.DKDSCapabilities={invoke:()=>'open',localProxy:()=>({tools:()=>[],guide:()=>'g'})};
 for(const [id,args] of [['core.capabilities.invoke',capability],['plugin.enable',{enabled:false}],['plugin.uninstall',{}],['runtime.automation.run',{}]])
  for(const from of ['mcp','ai-agent'])await assert.rejects(K.call(id,args,{source:from}),/测量插件/,id);
 assert.equal(K.automationAllows('plugin.package.install',{}),true);
 assert.equal(await K.call('core.capabilities.invoke',{}),'open');
 await assert.rejects(K.call('nope',{},{source:'mcp'}),/not found/);
});
test('the light cannot take input',()=>{
 assert.match(read('src/styles/motion/recipes.css'),/\.dkds-ai-presence\{[^}]*pointer-events:none/);
 const stage=read('mobile/src/ai/AiStage.tsx');
 assert.match(stage,/pointerEvents="none"/);
 assert.match(stage,/\.\.\.StyleSheet\.absoluteFill/);
});
test('in the Android app a stop does not wait for the touch point',async()=>{
 const window=browserWindow({DKDSAiNative:true,ReactNativeWebView:{postMessage(){}}});
 const document={addEventListener(){},visibilityState:'visible',querySelectorAll:()=>[],querySelector:()=>null};
 vm.runInNewContext(source,{...browserGlobals,window,document,setTimeout:(work,ms)=>{const t=setTimeout(work,ms);t.unref();return t;},clearTimeout,console,
  CSS:{escape:value=>value},innerWidth:800,innerHeight:600});
 let ran=false;
 const call=window.DKDSAiPresence.run('dkts.stop',{},false,()=>{ran=true;return 'stop-result';});
 await Promise.resolve();
 assert.equal(ran,true);
 assert.equal(await call,'stop-result');
});

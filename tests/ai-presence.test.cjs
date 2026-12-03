'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {hookKernel}=require('../framework/ai/kernel.cjs');
const source=fs.readFileSync(path.resolve(__dirname,'../framework/ai/presence.js'),'utf8');
const kernel=`(()=>{
  const text=v=>String(v||''),clone=v=>v&&JSON.parse(JSON.stringify(v)),tools=new Map();
  function list(query={}){
    return [...tools.values()].filter(row=>true);
  }
  function get(id){const row=tools.get(text(id));return row?descriptor(row):null;}
  const descriptor=row=>row,register=()=>{};
  async function call(id,args={},context={}){
    const row=tools.get(text(id));if(!row)throw new Error('missing');return row.handler(args);
  }
  window.K={register,list,get,call,tools};
})();`;
function load(){
 const seen=[],window={matchMedia:()=>({matches:false})};
 const context={window,document:{addEventListener(){},visibilityState:'hidden'},setTimeout,clearTimeout,console};
 vm.runInNewContext(hookKernel(kernel),context);
 const real=window.DKDSAiPresence;
 window.DKDSAiPresence={run:(id,args,readOnly,work)=>{seen.push([id,readOnly]);return real.run(id,args,readOnly,work);}};
 window.K.tools.set('ui.action.invoke',{id:'ui.action.invoke',handler:args=>'did '+args.id});
 window.K.tools.set('project.list',{id:'project.list',readOnly:true,handler:()=>'list'});
 window.K.tools.set('core.capabilities.invoke',{id:'core.capabilities.invoke',handler:()=>'open'});
  window.K.tools.set('plugin.package.install',{id:'plugin.package.install',handler:()=>'installed'});
 return {K:window.K,seen,window};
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
 assert.equal(await K.call('core.capabilities.invoke',{}, {source:'mcp'}),'open');
 window.DKDSCapabilities={localProxy:()=>({tools:()=>[],guide:()=>'g'})};
 await assert.rejects(K.call('core.capabilities.invoke',{}, {source:'mcp'}),/测量插件/);
 await assert.rejects(K.call('plugin.enable',{enabled:false}, {source:'mcp'}),/测量插件/);
 assert.equal(await K.call('plugin.package.install',{}, {source:'mcp'}),'installed');
 assert.equal(await K.call('core.capabilities.invoke',{}),'open');
 await assert.rejects(K.call('nope',{}, {source:'mcp'}),/missing/);
});
test('the overlay cannot take input or hold back a stop',()=>{
 const css=fs.readFileSync(path.resolve(__dirname,'../framework/ai/presence.css'),'utf8');
 assert.match(css,/\.dkds-ai-presence\{[^}]*pointer-events:none/);
 assert.match(css,/prefers-reduced-motion:reduce/);
 assert.match(source,/STOP\.test/);
});
function nativePage(){
 const posts=[],window={matchMedia:()=>({matches:false}),DKDSAiNative:true,ReactNativeWebView:{postMessage:text=>posts.push(JSON.parse(text))}};
 const document={addEventListener(){},visibilityState:'visible',querySelectorAll:()=>[],querySelector:()=>null};
 vm.runInNewContext(source,{window,document,setTimeout:(work,ms)=>{const t=setTimeout(work,ms);t.unref();return t;},clearTimeout,console,
  CSS:{escape:value=>value},innerWidth:800,innerHeight:600,location:{search:''},URLSearchParams});
 return {posts,presence:window.DKDSAiPresence};
}
test('in the Android app the page reports native buttons and draws nothing itself',async()=>{
 const {posts,presence}=nativePage();
 let ran=false;
 const call=presence.run('ui.surface.invoke',{id:'params'},false,()=>{ran=true;return 'ok';});
 assert.equal(posts[0].kind,'on');
 assert.deepEqual([posts[1].kind,posts[1].key,posts[1].width],['move','surface:params',800]);
 assert.equal(ran,false);
 presence.arrived(posts[1].n);
 assert.equal(await call,'ok');
});
test('in the Android app a stop does not wait for the touch point',async()=>{
 const {presence}=nativePage();
 let ran=false;
 const call=presence.run('dkts.stop',{},false,()=>{ran=true;});
 await Promise.resolve();
 assert.equal(ran,true);
 await call;
});
test('the Android layer covers the whole screen and never takes touches',()=>{
 const {stageHtml}=require('../framework/ai/mobile.cjs');
 const stage=fs.readFileSync(path.resolve(__dirname,'../framework/ai/AiStage.tsx'),'utf8');
 assert.match(stage,/pointerEvents="none"/);
 assert.match(stage,/\.\.\.StyleSheet\.absoluteFill/);
 const html=stageHtml();
 assert.match(html,/DKDSAiStageMode=true/);
 assert.equal(html.match(/<\/script>/g).length,2);
});

'use strict';
// No live URL, browser profile, instruments or disk writes. A real Response
// exercises streamed channel reads, including aborts before installation.
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const sourceFile=path.join(__dirname,'../integrations/dkds-native/plugin-update.js');
function channelSession({manifest,info,serve,packages,source=fs.readFileSync(sourceFile,'utf8'),decision='install',atomic=false,deferred=false}){
 let attach;
 const urls=[],messages=[],alerts=[],pending={},state={idle:true,unknown:false};
 const window={DKDSPluginModules:{define:(id,key,api)=>{
  assert.equal(id,manifest.id);assert.equal(key,'updatePanel');attach=api.attach;
 }}};
 const fetch=async url=>{
  const prefix='https://davidkane0526.github.io/DK-Test-Studio/plugin-2/';
  assert.ok(url.startsWith(prefix));const file=url.slice(prefix.length);urls.push(file.split('?')[0]);
  if(file.startsWith('latest.json?')||file.startsWith('latest-recovery.json?'))return new Response(JSON.stringify(info));
  return serve(file,state);
 };
 vm.runInNewContext(source,{window,fetch,TextEncoder,TextDecoder,Uint8Array});
 const app={measurementRuntime:{status:()=>({shutdownUnknown:state.unknown})},manifest,recoveryCapabilities:{deferred}};
 const ctx={packages,project:atomic?{withRestoredIdentity(){}}:{},status:{set:text=>messages.push(text)},ui:{
  settings:{define:()=>({get:key=>pending[key],set:patch=>Object.assign(pending,patch)})},
  dialogs:{show:async()=>decision,alert:async spec=>alerts.push(spec)}}};
 attach({ctx,app,late:{tr:zh=>zh,instrumentIdle:()=>state.idle},ws:{}});
 return {urls,messages,alerts,pending,state,manual:()=>app.checkPluginUpdate({manual:true}),
  auto:()=>app.installPluginForAutomation({channel:true},'studio-mcp')};
}
module.exports={channelSession};

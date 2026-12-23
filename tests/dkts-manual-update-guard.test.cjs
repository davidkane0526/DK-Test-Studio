'use strict';
// Manual update races. Genuine plugin handler + pinned ctx.packages wrapper,
// in-memory channel, synthetic status and an in-memory host spy only.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const plugin=fs.readFileSync(path.join(__dirname,'../integrations/dkds-native/plugin-update.js'),'utf8');
const wrapper=fs.readFileSync(require('../tools/dkds-source.cjs').file('src/core/plugins/package-check-runtime.js'),'utf8');
function deferred(){
 let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};
}
function fixture({pause='download',initial='idle',decision='install'}={}){
 const id='com.dkts.keithley-4200',version='0.8.196',bytes=new Uint8Array([80,75,3,4]);
 const info={packageFormat:2,apiVersion:'1.19.0',schema:'dkts-plugin-channel-v1',id,version,file:'synthetic.dkplugin',bytes:bytes.length,
  sha256:crypto.createHash('sha256').update(bytes).digest('hex')};
 const prefs={pending:'',dismissed:''},ws={},events=[],alerts=[],writes=[],messages=[];
 const reached=deferred(),resume=deferred(),status={phase:initial};
 let attach;
 const delay=async phase=>{
  events.push(phase);
  if(pause===phase){reached.resolve();await resume.promise;}
 };
 const install=async(pkg,opts)=>{
  events.push('host-enter');
  writes.push([pkg.manifest.id,pkg.manifest.version,opts.enable]);return {requiresRestart:true};
 };
 const external={installPackage:install};
 const window={DKDSPluginModules:{define:(_id,name,api)=>{assert.equal(name,'updatePanel');attach=api.attach;}},
  electronAPI:{isElectronApp:true,pluginReadPackage:async(_bytes,pin)=>({schema:1,manifest:pin})},DKDSPlugins:{external}};
 const fetch=async url=>{
  if(url.includes('latest.json?'))return new Response(JSON.stringify(info));
  assert.ok(url.endsWith('/synthetic.dkplugin'));
  await delay('download');return new Response(bytes);
 };
 const subtle={digest:async(algorithm,input)=>{
  await delay('digest');
  const hash=await crypto.webcrypto.subtle.digest(algorithm,input);
  events.push('verified-bytes');return hash;
 }};
 const sandbox=vm.createContext({window,TextDecoder,TextEncoder,fetch,crypto:{subtle}});
 vm.runInContext(wrapper,sandbox);vm.runInContext(plugin,sandbox);
 const app={manifest:{id,version:'0.8.195'},measurementRuntime:{status(){
  events.push('status:'+status.phase);
  return {shutdownUnknown:status.phase==='unknown'};
 }}};
 const ctx={packages:window.DKDSPackageCheck.forPlugin(id),status:{set:m=>messages.push(m)},ui:{
  settings:{define:()=>({get:key=>prefs[key],set:patch=>Object.assign(prefs,patch)})},
  dialogs:{show:async()=>decision,alert:async spec=>alerts.push(spec)}
 }};
 attach({ctx,app,late:{tr:zh=>zh,instrumentIdle:()=>{events.push('idle:'+status.phase);return status.phase!=='busy';}},ws});
 return {app,external,ws,alerts,status,writes,events,prefs,messages,info,manual:()=>app.checkPluginUpdate({manual:true}),
  reached:reached.promise,resume:resume.resolve};
}
// R-20261223-009: a measurement never blocks an update the user confirmed.
// This route only stores the package; the running version stays until a restart.
for(const [pause,phase] of [['download','busy'],['digest','unknown']]){
 test('a confirmed manual update is stored even when '+pause+' ends '+phase,async()=>{
  const h=fixture({pause}),pending=h.manual();
  await h.reached;h.status.phase=phase;h.resume();await pending;
  assert.equal(h.writes.length,1);assert.equal(h.prefs.pending,h.info.version);
 });
}
test('host installation capability withdrawn during download cannot be reused',async()=>{
 const h=fixture(),pending=h.manual();
 await h.reached;h.external.installPackage=null;h.resume();await pending;
 assert.deepEqual(h.writes,[]);assert.equal(h.prefs.pending,'');
 assert.match(h.alerts.at(-1).message,/不支持安装/);
});
test('a manual update is stored while busy or unconfirmed; a declined one downloads nothing',async()=>{
 for(const initial of ['busy','unknown']){const h=fixture({initial,pause:null});await h.manual();assert.equal(h.writes.length,1);}
 const h=fixture({decision:'later',pause:null});await h.manual();
 assert.ok(!h.events.includes('download'));assert.equal(h.writes.length,0);assert.equal(h.prefs.pending,'');
});
test('only verified bytes reach the host',async()=>{
 const h=fixture({pause:null});await h.manual();
 assert.deepEqual(h.writes,[['com.dkts.keithley-4200',h.info.version,true]]);
 assert.ok(h.events.indexOf('verified-bytes')>=0&&h.events.indexOf('verified-bytes')<h.events.indexOf('host-enter'));
 assert.equal(h.ws.pluginUpdate,null);assert.equal(h.prefs.pending,h.info.version);
});
test('automation keeps its existing second guard; invalid content still fails before handoff',async()=>{
 const h=fixture(),pending=h.app.installPluginForAutomation({channel:true},'studio-mcp');
 await h.reached;h.status.phase='busy';h.resume();
 await assert.rejects(pending,/测量进行中/);assert.equal(h.writes.length,0);
 const bad=fixture({pause:null});bad.info.sha256='0'.repeat(64);await bad.manual();
 assert.match(bad.alerts.at(-1).message,/SHA-256 校验失败/);assert.equal(bad.writes.length,0);
});

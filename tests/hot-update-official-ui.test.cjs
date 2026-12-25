'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../integrations/dkds-native/plugin-update.js'),'utf8');
let updatePanel;
new Function('window',source)({DKDSPluginModules:{define(_id,name,module){if(name==='updatePanel')updatePanel=module;}}});
const sha='a'.repeat(64);
const oldVersion='0.8.264',next='0.8.265';
function setup({version=oldVersion,hot=true,idle=true,info,result}={}){
 const statuses=[],alerts=[],dialogs=[],answers=[],calls=[],handlers=new Map(),prefs={dismissed:'',pending:''};
 let nativeInfo=info||{version:next,sha256:sha,pendingVersion:'',installedVersion:version,...(hot?{hotUpdate:true}:{})};
 let nativeResult=result||{...(hot?{ok:true,version:next,requiresRestart:false,hotPending:true,installationKind:'official-signed'}:{requiresRestart:true}),pendingVersion:next};
 let idleNow=idle;
 const official={async check(){calls.push(['check']);return nativeInfo;},async install(request){calls.push(['install',request]);return nativeResult;}};
 const ctx={project:{withRestoredIdentity(){}},packages:{newerVersion:(a,b)=>a.localeCompare(b,undefined,{numeric:true})>0,sha256Hex:async()=>sha,officialDktsUpdate:official,install:async()=>{throw Error('must never fall back to unsigned route');}},
  ui:{settings:{define:()=>({get:key=>prefs[key],set:patch=>Object.assign(prefs,patch)})},dialogs:{show:async spec=>{dialogs.push(spec);return answers.shift()||'install';},alert:async spec=>{alerts.push(spec);}}},
  events:{on:(name,fn)=>handlers.set(name,fn)},status:{set:text=>statuses.push(text)}};
 const app={measurementRuntime:{status:()=>({shutdownUnknown:false})},manifest:{id:'com.dkts.keithley-4200',version,apiVersion:'1.19.0'},recoveryCapabilities:{deferred:true}};
 const ws={};
 updatePanel.attach({ctx,app,late:{tr:(zh,en)=>en,instrumentIdle:()=>idleNow},ws});
 return {ctx,app,ws,statuses,alerts,dialogs,answers,calls,prefs,emit:(name,event)=>handlers.get(name)?.(event),setInfo:value=>nativeInfo=value,setResult:value=>nativeResult=value,idle:value=>idleNow=value};
}
const tick=async()=>{await Promise.resolve();await Promise.resolve();await Promise.resolve();await Promise.resolve();};
test('native signed hot install stages exact target and opens no restart/completion modal',async()=>{
 const f=setup();
 await f.app.checkPluginUpdate({manual:true});
 assert.deepEqual(f.calls,[['check'],['install',{version:next,sha256:sha}]]);
 assert.equal(f.ws.pluginHotUpdate.state,'staged');assert.equal(f.ws.pluginHotUpdate.version,next);
 assert.equal(f.alerts.length,0);assert.equal(f.dialogs.length,0);assert.equal(f.prefs.pending,'');
 assert.match(f.statuses.at(-1),/verified and staged/);assert.doesNotMatch(f.statuses.at(-1),/applied|restart/i);
});
test('automation hotPending is accepted staging, not installed/applied; legacy still restart-required',async()=>{
 const f=setup(),hot=await f.app.installPluginForAutomation({channel:true},'fixture');
 assert.equal(hot.pendingVersion,next);assert.equal(hot.hotPending,true);assert.equal(hot.applied,false);
 assert.equal(hot.requiresRestart,false);assert.equal(hot.installedVersion,undefined);assert.equal(f.alerts.length,0);
 const legacy=setup({hot:false});const result=await legacy.app.installPluginForAutomation({channel:true},'fixture');
 assert.equal(result.installedVersion,next);assert.equal(result.requiresRestart,true);assert.equal(legacy.prefs.pending,next);
 const manual=setup({hot:false});await manual.app.checkPluginUpdate({manual:true});assert.equal(manual.alerts.length,1);assert.match(manual.alerts[0].message,/restart/i);
});
test('deferred/reconcile stays nonmodal; only explicit idle manual retry nudges exact pending version',async()=>{
 const pending={version:next,sha256:sha,hotUpdate:true,pendingVersion:next,installedVersion:oldVersion,hotState:'deferred-active'};
 const f=setup({info:pending,idle:false});
 await f.app.checkPluginUpdate({manual:true});assert.deepEqual(f.calls,[['check']]);assert.equal(f.ws.pluginHotUpdate.state,'deferred-active');
 f.idle(true);await f.app.checkPluginUpdate();assert.equal(f.calls.filter(c=>c[0]==='install').length,0);
 await f.app.checkPluginUpdate({manual:true});assert.equal(f.calls.filter(c=>c[0]==='install').length,1);
 f.setInfo({...pending,hotState:'reconcile-required'});await f.app.checkPluginUpdate({manual:true});
 assert.equal(f.calls.filter(c=>c[0]==='install').length,1);assert.equal(f.ws.pluginHotUpdate.state,'reconcile-required');assert.equal(f.alerts.length,0);
});
test('applied/rollback event must match fresh signed native state and actual active version',async()=>{
 const f=setup();f.emit('plugin:official-hot-status',{version:next,state:'applied'});await tick();
 assert.notEqual(f.ws.pluginHotUpdate?.state,'applied');
 f.setInfo({version:next,sha256:sha,hotUpdate:true,installedVersion:next,pendingVersion:'',hotState:'applied'});
 f.emit('plugin:official-hot-status',{version:next,state:'applied'});await tick();
 assert.notEqual(f.ws.pluginHotUpdate?.state,'applied'); // old renderer cannot claim candidate active
 const current=setup({version:next,info:{version:next,sha256:sha,hotUpdate:true,installedVersion:next,pendingVersion:'',hotState:'applied'}});
 current.emit('plugin:official-hot-status',{version:next,state:'applied'});await tick();
 assert.equal(current.ws.pluginHotUpdate.state,'applied');assert.match(current.statuses.at(-1),/applied without restart/);
 const old=setup({info:{version:next,sha256:sha,hotUpdate:true,installedVersion:oldVersion,pendingVersion:'',hotState:'rollback'}});
 old.emit('plugin:official-hot-status',{version:next,state:'rollback'});await tick();
 assert.equal(old.ws.pluginHotUpdate.state,'rollback');assert.equal(old.alerts.length,0);
});
test('nonadvertised/malformed hot result is rejected, never falls back to unsigned or fake applied',async()=>{
 const result={ok:true,version:next,pendingVersion:next,requiresRestart:false,hotPending:true,installationKind:'official-signed'};
 const noCapability=setup({hot:false,result});
 await assert.rejects(noCapability.app.installPluginForAutomation({channel:true},'fixture'),/unconfirmed/);
 const malformed=setup({result:{...result,pendingVersion:'0.8.266'}});
 await malformed.app.checkPluginUpdate({manual:true});assert.equal(malformed.ws.pluginHotUpdate,undefined);
 assert.equal(malformed.alerts.length,0);assert.match(malformed.statuses.at(-1),/unconfirmed/);
});

test('unbound native current version or unknown state cannot advertise hot staging',async()=>{
 const wrong=setup({info:{version:next,sha256:sha,hotUpdate:true,pendingVersion:next,installedVersion:'0.8.263',hotState:'staged'}});
 await wrong.app.checkPluginUpdate({manual:true});assert.deepEqual(wrong.calls,[['check']]);assert.equal(wrong.ws.pluginHotUpdate,undefined);assert.match(wrong.statuses.at(-1),/unconfirmed/);
 const unknown=setup({info:{version:next,sha256:sha,hotUpdate:true,pendingVersion:next,installedVersion:oldVersion,hotState:'unknown-state'}});
 await unknown.app.checkPluginUpdate({manual:true});assert.deepEqual(unknown.calls,[['check']]);assert.equal(unknown.ws.pluginHotUpdate,undefined);
});

test('automation observes an existing native staged/applying or reconcile transaction without duplicate install',async()=>{
 const pending={version:next,sha256:sha,hotUpdate:true,pendingVersion:next,installedVersion:oldVersion,hotState:'applying'};
 const f=setup({info:pending});const waiting=await f.app.installPluginForAutomation({channel:true},'fixture');
 assert.deepEqual(f.calls,[['check']]);assert.equal(waiting.hotState,'applying');assert.equal(waiting.applied,false);
 f.setInfo({...pending,hotState:'reconcile-required'});
 const reconcile=await f.app.installPluginForAutomation({channel:true},'fixture');
 assert.equal(reconcile.ok,false);assert.equal(reconcile.hotState,'reconcile-required');assert.deepEqual(f.calls,[['check'],['check']]);assert.equal(f.alerts.length,0);
});

test('once signed native route is observed, a lost owner facet cannot fall back to unsigned',async()=>{
 const f=setup();
 await f.app.checkPluginUpdate({manual:true});
 f.ctx.packages.officialDktsUpdate=null;
 await assert.rejects(f.app.installPluginForAutomation({channel:true},'fixture'),/signed official update route/);
 await f.app.checkPluginUpdate({manual:true});
 assert.match(f.statuses.at(-1),/signed official update route/);assert.equal(f.alerts.length,0);
 assert.equal(f.calls.filter(c=>c[0]==='install').length,1);
});

test('versioned native deferred-unsupported stays signed staged, nonmodal, no retry or restart required',async()=>{
 const info={version:next,sha256:sha,hotUpdate:true,installedVersion:oldVersion,pendingVersion:next,hotState:'deferred-unsupported',hotStateVersion:next,hotRetryAvailable:false};
 const f=setup({info});
 await f.app.checkPluginUpdate();await f.app.checkPluginUpdate({manual:true});
 assert.deepEqual(f.calls,[['check'],['check']]);assert.equal(f.ws.pluginHotUpdate.state,'deferred-unsupported');assert.equal(f.ws.pluginHotUpdate.version,next);
 assert.match(f.statuses.at(-1),/not active yet; select Check Updates to continue/);
 const pending=await f.app.installPluginForAutomation({channel:true},'fixture');
 assert.equal(pending.hotState,'deferred-unsupported');assert.equal(pending.hotPending,true);assert.equal(pending.applied,false);assert.equal(pending.requiresRestart,false);
 f.emit('plugin:official-hot-status',{version:next,state:'deferred-unsupported'});await tick();
 assert.equal(f.alerts.length,0);assert.equal(f.dialogs.length,0);assert.equal(f.prefs.pending,'');assert.equal(f.calls.filter(c=>c[0]==='install').length,0);
});
test('native transition version is exact, not relabeled to a newer current catalog',async()=>{
 const later='0.8.266';
 const f=setup({info:{version:later,sha256:sha,hotUpdate:true,installedVersion:oldVersion,pendingVersion:next,hotState:'deferred-active',hotStateVersion:later}});
 await f.app.checkPluginUpdate({manual:true});assert.equal(f.ws.pluginHotUpdate,undefined);assert.match(f.statuses.at(-1),/unconfirmed/);
 f.setInfo({version:later,sha256:sha,hotUpdate:true,installedVersion:oldVersion,pendingVersion:next,hotState:'deferred-unsupported',hotStateVersion:next});
 await f.app.checkPluginUpdate();assert.equal(f.ws.pluginHotUpdate.version,next);assert.equal(f.ws.pluginHotUpdate.state,'deferred-unsupported');
 f.setInfo({version:later,sha256:sha,hotUpdate:true,installedVersion:oldVersion,pendingVersion:'',hotState:'rollback',hotStateVersion:next});
 f.emit('plugin:official-hot-status',{version:later,state:'rollback'});await tick();assert.equal(f.ws.pluginHotUpdate.state,'deferred-unsupported');
 f.emit('plugin:official-hot-status',{version:next,state:'rollback'});await tick();assert.equal(f.ws.pluginHotUpdate.version,next);assert.equal(f.ws.pluginHotUpdate.state,'rollback');
 assert.equal(f.calls.filter(c=>c[0]==='install').length,0);
 const g=setup({version:next,info:{version:later,sha256:sha,hotUpdate:true,installedVersion:next,pendingVersion:'',hotState:'applied',hotStateVersion:oldVersion}});
 await g.app.checkPluginUpdate({manual:true});assert.equal(g.ws.pluginHotUpdate,undefined);assert.equal(g.calls.filter(c=>c[0]==='install').length,0);
});
test('manual retry respects explicit native refusal and exact pending/catalog identity; optional old host field remains compatible',async()=>{
 const info={version:next,sha256:sha,hotUpdate:true,installedVersion:oldVersion,pendingVersion:next,hotState:'deferred-active',hotStateVersion:next};
 const f=setup({info:{...info,hotRetryAvailable:false}});
 await f.app.checkPluginUpdate({manual:true});assert.match(f.statuses.at(-1),/not confirmed retry availability/);
 const pending=await f.app.installPluginForAutomation({channel:true},'fixture');assert.equal(pending.hotPending,true);assert.equal(pending.applied,false);assert.equal(f.calls.filter(c=>c[0]==='install').length,0);
 f.setInfo({...info,version:'0.8.266',hotStateVersion:undefined,hotRetryAvailable:true});await f.app.checkPluginUpdate({manual:true});assert.match(f.statuses.at(-1),/identity differs/);
 f.setInfo({...info,sha256:'bad',hotRetryAvailable:true});await f.app.checkPluginUpdate({manual:true});assert.equal(f.calls.filter(c=>c[0]==='install').length,0);
 // Shipped Tauri versions provide hotStateVersion but predate the optional live retry flag.
 f.setInfo(info);await f.app.checkPluginUpdate();assert.equal(f.calls.filter(c=>c[0]==='install').length,0);
 await f.app.checkPluginUpdate({manual:true});assert.deepEqual(f.calls.filter(c=>c[0]==='install'),[['install',{version:next,sha256:sha}]]);
 await f.app.checkPluginUpdate();assert.equal(f.calls.filter(c=>c[0]==='install').length,1);
 assert.equal(f.alerts.length,0);assert.equal(f.dialogs.length,0);assert.equal(f.prefs.pending,'');
});
test('a retry whose host reports legacy restart is unconfirmed, not converted into a restart dialog or marker',async()=>{
 const info={version:next,sha256:sha,hotUpdate:true,installedVersion:oldVersion,pendingVersion:next,hotState:'deferred-active',hotStateVersion:next,hotRetryAvailable:true};
 const f=setup({info,result:{requiresRestart:true,pendingVersion:next}});
 await f.app.checkPluginUpdate({manual:true});
 assert.equal(f.calls.filter(c=>c[0]==='install').length,1);assert.match(f.statuses.at(-1),/unconfirmed/);
 assert.equal(f.alerts.length,0);assert.equal(f.dialogs.length,0);assert.equal(f.prefs.pending,'');assert.notEqual(f.ws.pluginHotUpdate.state,'applied');
 const g=setup({info,result:{cancelled:true}});await g.app.checkPluginUpdate({manual:true});
 assert.equal(g.ws.pluginHotUpdate.state,'deferred-active');assert.equal(g.alerts.length,0);assert.equal(g.prefs.pending,'');
});

test('a deferred update names what holds it back; an unknown host code falls back to this workspace',async()=>{
 const info={version:next,sha256:sha,hotUpdate:true,installedVersion:oldVersion,pendingVersion:next,hotState:'deferred-active',hotStateVersion:next,hotReason:'local-settings-visible'};
 const f=setup({info,idle:false});
 await f.app.checkPluginUpdate();assert.match(f.statuses.at(-1),/Reason: close the AI \/ MCP settings window/);
 f.app.hotUpdateBlocker=()=>'DIRTY_DRAFT';f.setInfo({...info,hotReason:'constructor'});
 await f.app.checkPluginUpdate();assert.match(f.statuses.at(-1),/Reason: a parameter is incomplete/);
 f.app.hotUpdateBlocker=()=>null;f.setInfo({...info,hotReason:undefined});
 await f.app.checkPluginUpdate();assert.doesNotMatch(f.statuses.at(-1),/Reason/);
});
test('Check Updates retries a deferred-unsupported update, and replaces a waiting one by a newer signed release',async()=>{
 const info={version:next,sha256:sha,hotUpdate:true,installedVersion:oldVersion,pendingVersion:next,hotState:'deferred-unsupported',hotStateVersion:next};
 const installs=f=>f.calls.filter(c=>c[0]==='install').map(c=>c[1].version);
 const f=setup({info});await f.app.checkPluginUpdate();assert.deepEqual(installs(f),[]);
 await f.app.checkPluginUpdate({manual:true});assert.deepEqual(installs(f),[next]);
 const later='0.8.266',result={ok:true,version:later,pendingVersion:later,requiresRestart:false,hotPending:true,installationKind:'official-signed'};
 const g=setup({info:{...info,version:later,hotState:'deferred-active'},result});
 await g.app.checkPluginUpdate();assert.deepEqual(installs(g),[]);
 await g.app.checkPluginUpdate({manual:true});assert.deepEqual(installs(g),[later]);assert.equal(g.ws.pluginHotUpdate.version,later);
 const busy=setup({info:{...info,version:later},result,idle:false});await busy.app.checkPluginUpdate({manual:true});assert.deepEqual(installs(busy),[later]);
 // The host asked for this version before, so the plugin asks before a measurement is stopped.
 const retry=setup({info,idle:false});retry.answers.push('later');await retry.app.checkPluginUpdate({manual:true});
 assert.deepEqual(installs(retry),[]);assert.match(retry.dialogs[0].detail,/stopped safely first/);
 retry.answers.push('update');await retry.app.checkPluginUpdate({manual:true});assert.deepEqual(installs(retry),[next]);
});

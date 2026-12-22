'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {rendererStartupTrace,nativeStartupTrace}=require('./stage-owned-update-host.cjs');
const {rendererState}=require('./startup-trace-contract.cjs');
const core=process.env.DKDS_PROOF_CORE_SOURCE;
assert.ok(core&&path.isAbsolute(core),'Explicit exact Core fixture source required');
const src=fs.readFileSync(path.join(core,'src/core/plugins/kernel/modules/override-startup.js'),'utf8').replaceAll('\r\n','\n').trimEnd();
const kernel='    "kernel/override-startup":function(module,exports,require){\n'+src.split('\n').map(x=>'      '+x).join('\n')+'\n    },\n';
const traced=rendererStartupTrace(kernel);
const id='com.dkts.keithley-4200';
function fixture(mode){
 const dataset={},active=new Map(),disabled=new Map(),overridePackages=new Map(),overrideLoadErrors=[];
 const target={manifest:{id,version:'0.8.260'}},baseline={manifest:{id,version:'0.8.259'}};
 let def=null;const settle=[];
 const native={list:async()=>{if(mode==='scan-error')throw Error('private source path');return {packages:[target],trialIds:[id]};},settle:async(version,keep)=>{settle.push([version,keep]);return {ok:true};}};
 const scope={window:{DKDSTauriPluginStageHost:{officialDkts:mode==='missing'?null:native}},location:{href:'http://tauri.localhost/src/index.html?dkdsNativeOwner=1'},document:{documentElement:{dataset}}};
 scope.window.top=scope.window;
 const mod={exports:{}},factory=vm.runInNewContext('({\n'+traced+'\n})',scope)['kernel/override-startup'];
 factory(mod,mod.exports,name=>({
  './context':{active,disabled,overridePackages,overrideLoadErrors,removeDefinition(){def=null;active.delete(id);},state:{}},
  './bootstrap':{definitionById(){return def;},isDefinitionEnabled(){return true;}},
  './lifecycle':{activateDefinition:async row=>{if(mode==='activate-error'&&row===target)throw Error('private activation failure');active.set(id,row);}}
 })[name]);
 const override=mod.exports.create({loadOverridePackage:async p=>{if(mode==='load-error')throw Error('private source contents');def=p;},loadBundledRow:async()=>{def=baseline;}});
 return {override,settle,active,def:()=>def,marks:()=>dataset.dktsHostedStartupTrace?.split(',')||[]};
}
test('exact core keep path records all phases and normal native commit',async()=>{
 const f=fixture('success');await f.override.scan();await f.override.load({id});await f.override.activate(f.def(),{});
 assert.equal(f.active.get(id).manifest.version,'0.8.260');
 assert.deepEqual(f.settle,[['0.8.260',true]]);
 assert.deepEqual(f.marks(),['scan-enter','scan-native-enter','scan-native-selected','load-enter','load-ok','activate-enter','activate-active','keep-enter','keep-ok']);
 assert.ok(rendererState({phases:f.marks(),registry:'override-260-active'}));
});
test('exact core load and activate failure restore prior bundled plugin, never reveal exception',async()=>{
 for(const mode of ['load-error','activate-error']){
  const f=fixture(mode);await f.override.scan();await f.override.load({id});await f.override.activate(f.def(),{});
  assert.equal(f.active.get(id).manifest.version,'0.8.259');
  assert.deepEqual(f.settle,[['0.8.260',false]]);
  assert.ok(f.marks().includes(mode==='load-error'?'load-failed':'activate-failed'));
  assert.ok(f.marks().includes('restore-ok'));
  assert.ok(!JSON.stringify(f.marks()).includes('private'));
  assert.ok(rendererState({phases:f.marks(),registry:'builtin-259-active'}));
 }
});
test('exact core marks absent native bridge or rejected list without leaking the error',async()=>{
 for(const mode of ['missing','scan-error']){
  const f=fixture(mode);await f.override.scan();
  assert.ok(f.marks().includes(mode==='missing'?'scan-native-missing':'scan-native-error'));
  assert.ok(!JSON.stringify(f.marks()).includes('private'));
 }
});

test('exact native startup source diagnostic seams still match the pinned Core',()=>{
 const raw=fs.readFileSync(path.join(core,'src-tauri/src/official_dkts_plugin.rs'),'utf8').replaceAll('\r\n','\n');
 const traced=nativeStartupTrace(raw);
 for(const marker of ['list-read-failed','list-verify-failed','list-top-failed','list-loaded-trial','settle-keep-saved','settle-restore-saved'])assert.ok(traced.includes('fixture-official-'+marker));
 assert.match(traced,/still_current\(\)\?;/);
 assert.match(traced,/verify_zip\(&row,&bytes\)\?/);
});

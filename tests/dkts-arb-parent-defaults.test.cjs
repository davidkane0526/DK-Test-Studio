'use strict';
// R-20261212-007: every route into the arbitrary waveform opens on the parent's defaults: waveform mode, a
// 10 mA fixed current range, automatic edges and the same two-row table. Only a template's own values differ.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const dir=path.join(__dirname,'../integrations/dkds-native');
function load(){
 const modules=new Map(),window={DKDSPluginModules:{define:(o,n,a)=>modules.set(n,a),require:(_o,n)=>modules.get(n)}};
 for(const n of ['hardware-capabilities.js','measurement-plan.js','model.js'])
  vm.runInNewContext(fs.readFileSync(path.join(dir,n),'utf8'),{window,console});
 return modules.get('model');
}
function arbOf(m,kind){
 let s=m.add(m.validate(m.initial()),kind);
 const added=s.pages.at(-1);
 if(added.kind!=='pulse'||added.timing?.testMode!=='sequence')s=m.setIvType(s,'pulse-sequence');
 return s.pages.find(x=>x.id===s.activeId).timing;
}
const firstBlock=timing=>(timing.arb.blocks||[timing.arb])[0];
test('a new arbitrary waveform and the DC and Pulse routes into it share the parent defaults',()=>{
 const m=load(),parent=arbOf(m,'arb');
 assert.equal(parent.mode,'waveform');
 assert.equal(parent.currentRangeA,'0.01');
 assert.equal(parent.arbEdgeMode,'auto');
 assert.equal(m.arbLevelRows(firstBlock(parent)).length,2);
 for(const kind of ['dc','pulse']){
  const timing=arbOf(m,kind);
  for(const key of ['mode','currentRangeA','arbEdgeMode','arbEdgePercent','rateHz'])assert.equal(timing[key],parent[key],kind+' '+key);
  assert.deepEqual(firstBlock(timing),firstBlock(parent),kind+' opens on the same table');
 }
});
test('derived templates keep the parent current range unless the range is their own',()=>{
 const m=load();
 for(const kind of ['transfer','output','dualgate-sync','pund','endurance'])assert.equal(arbOf(m,kind).currentRangeA,'0.01',kind);
 // P–E measures small capacitors on the RPM's low range.
 assert.equal(arbOf(m,'pe-loop').currentRangeA,'0.00001');
});
test('PMU range and load choices come from one control library',()=>{
 const read=n=>fs.readFileSync(path.join(dir,n),'utf8'),lib=read('panel-controls.js');
 assert.match(lib,/pmuVoltageRangeOptions/);assert.match(lib,/pmuCurrentRangeOptions/);
 for(const n of ['panel-waveform.js','panel-pulse.js']){
  const src=read(n);
  assert.doesNotMatch(src,/\[\{value:'10',label:'10 V'\},\{value:'40',label:'40 V'\}\]/,n+' builds its own voltage ranges');
  assert.doesNotMatch(src,/\bpmuLoadChooser\(/,n+' draws its own load chooser');
 }
 assert.doesNotMatch(read('panel-pulse.js'),/'估计负载 \(Ω\)'/,'retention uses the load chooser');
});

'use strict';
// Transfer/output library entries create native DC tests (bench 2026-12-01):
// the legacy sweep pages needed KXCI user mode, which is closed and blocked by RPMs.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
function loadModel(){
 const modules=new Map(),window={DKDSPluginModules:{define:(o,n,v)=>modules.set(n,v),require:(o,n)=>modules.get(n)}};
 // R-20261211-013: template pages also carry their pulse and waveform types, checked by hardware capabilities.
 for(const name of ['hardware-capabilities.js','model.js'])
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../integrations/dkds-native',name),'utf8'),{window,console});
 return modules.get('model');
}
test('transfer and output templates are optimized DC tests within 1 V',()=>{
 const model=loadModel();
 const transfer=model.add(model.validate(model.initial()),'transfer').pages.at(-1);
 assert.equal(transfer.kind,'dc');assert.equal(transfer.name,'转移特性');assert.equal(transfer.dc.preset,'optimized');
 assert.equal(transfer.dc.terminals.G.role,'X');assert.equal(transfer.dc.terminals.G.segments[0].stop,'1');
 assert.equal(transfer.dc.terminals.D.role,'CONDITION');
 const state=model.add(model.validate(model.initial()),'transfer');assert.equal(state.ui.scopedGraphs[state.activeId].kinds[0],'transfer');assert.equal(transfer.dc.terminals.D.segments[0].value,'0.1');
 const output=model.add(model.validate(model.initial()),'output').pages.at(-1);
 assert.equal(output.kind,'dc');assert.equal(output.name,'输出特性');
 assert.equal(output.dc.terminals.D.role,'X');assert.equal(output.dc.terminals.G.role,'P');
 assert.equal(output.dc.terminals.G.segments[0].step,'0.5');
});

'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.join(__dirname,'../integrations/dkds-native');
const modules=new Map();
const window={DKDSPluginModules:{define:(_o,n,x)=>modules.set(n,x),require:(_o,n)=>modules.get(n)}};
for(const name of ['hardware-capabilities','measurement-plan','model','panel-waveform'])
 vm.runInNewContext(fs.readFileSync(path.join(root,name+'.js'),'utf8'),{window});
const {waveformTerminalChoices:choices,waveformChannelField:channel}=modules.get('waveformPanel');
const model=modules.get('model');
const routing={S:'GNDU',D:'SMU3',G:'PMU1-1',B:'PMU1-2'};
test('G/PMU1-1 offers B/PMU1-2 as companion and never standalone SMU3',()=>{
 assert.deepEqual([...choices(key=>routing[key],{terminal:'G'})],['B']);
 assert.deepEqual([...choices(key=>routing[key],{terminal:'B'})],['G']);
 assert.deepEqual({...channel(routing.D,'1')},{value:'',disabled:true});
 assert.deepEqual({...channel(routing.B,'1')},{value:'2',disabled:true});
 assert.deepEqual({...channel('PMU1','2')},{value:'2',disabled:false});
 assert.deepEqual([...choices(k=>k==='B'?'PMU2-2':routing[k],{terminal:'G'})],[]);
 assert.deepEqual([...choices(k=>k==='B'?'PMU1-1':routing[k],{terminal:'G'})],[]);
});
test('generic segmented PMU test persists an explicit B/PMU1-2 map',()=>{
 let s=model.validate(model.initial());
 s=model.add(s,'arb');
 s=model.edit(s,'G',{resource:'PMU1-1'});
 s=model.edit(s,'B',{resource:'PMU1-2'});
 const p=s.pages.find(page=>page.id===s.activeId);
 assert.equal(p.terminals.find(t=>t.logical==='B').resource,'PMU1-2');
 assert.equal(p.terminals.find(t=>t.logical==='G').resource,'PMU1-1');
});

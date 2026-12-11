'use strict';
// R-20261211-019: endurance is one cycle repeated with a read count; program/erase reads after each repeat.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),path=require('path');
const dir=path.join(__dirname,'../integrations/dkds-native/');
const modules=new Map(),window={DKDSPluginModules:{define:(o,n,v)=>modules.set(n,v),require:(o,n)=>modules.get(n)}};
for(const f of ['hardware-capabilities.js','measurement-plan.js','model.js'])vm.runInNewContext(fs.readFileSync(dir+f,'utf8'),{window,console,globalThis:{}});
const m=modules.get('model');

test('reads are a count, logarithmic or even',()=>{
 assert.equal(m.enduranceCheckpoints({}).join(','),'0,1,10,100,1000,10000,100000,1000000');
 assert.equal(m.enduranceCheckpoints({readType:'resistance',readSpacing:'linear',readCount:'4',cycles:'1000'}).join(','),'250,500,750,1000');
 assert.throws(()=>m.enduranceProgram({readCount:'0'}),/读取次数/);
});

test('a page saved with reads per decade keeps them',()=>{
 const legacy={...m.ENDURANCE_DEFAULTS,perDecade:'3'};delete legacy.readCount;delete legacy.readSpacing;
 assert.equal(m.enduranceCheckpoints(legacy).slice(0,6).join(','),'0,1,2,5,10,22');
});

test('program/erase is one program and one erase pulse, each read back',()=>{
 const s=m.add(m.validate(m.initial()),'prog-erase'),t=s.pages.at(-1).timing;
 assert.equal(t.endurance.purpose,'prog-erase');
 const program=m.enduranceProgram(t.endurance);
 assert.equal(program.checkpoints.join(','),'1');
 assert.equal(program.reads.map(r=>r.kind).join(','),'after+,after-');
 assert.ok(m.enduranceMatches(t));
});

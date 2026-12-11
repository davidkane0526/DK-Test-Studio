'use strict';
// R-20261211-020: the segment table is one row per level, with edges added by themselves; routines can be deleted.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),path=require('path');
const dir=path.join(__dirname,'../integrations/dkds-native/');
const modules=new Map(),window={DKDSPluginModules:{define:(o,n,v)=>modules.set(n,v),require:(o,n)=>modules.get(n)}};
for(const f of ['hardware-capabilities.js','measurement-plan.js','model.js'])vm.runInNewContext(fs.readFileSync(dir+f,'utf8'),{window,console,globalThis:{}});
const m=modules.get('model');
const J=x=>JSON.parse(JSON.stringify(x));

test('a ramp and the hold after it read as one level row',()=>{
 const pund=m.pundArb({});
 const rows=m.arbLevelRows(pund);
 // wait, then P, U, N, D each as: up (edge+top), back to 0 (edge+wait)
 assert.equal(rows.length,9);
 assert.deepEqual(J(rows.map(r=>[r.level,r.edgeUs,r.holdUs,r.measure])).slice(0,3),[['0','','10','all'],['3','10','10','all'],['0','10','10','all']]);
 // Round trip keeps the segments.
 assert.equal(JSON.stringify(m.arbFromLevelRows(rows,'0')),JSON.stringify(pund.segments));
});

test('edges come and go with the level, and the flat top is measured by default',()=>{
 const rows=[{level:'0',holdUs:'10',measure:'off'},{level:'1',holdUs:'500',measure:'top'},{level:'1',holdUs:'20',measure:'top'}];
 const seg=J(m.arbFromLevelRows(rows,'0'));
 assert.deepEqual(seg.map(s=>[s.startV,s.stopV,s.durationUs,s.measure]),[['0','0','10',false],['0','1','5',false],['1','1','500',true],['1','1','20',true]]);
 assert.equal(seg[2].measureStopUs,'500');
 assert.equal(m.autoEdgeUs('10'),'1');
 assert.equal(m.autoEdgeUs('50000'),'100');
 // Setting a row back to the previous level drops its edge.
 const flat=J(m.arbFromLevelRows([{level:'0',holdUs:'10'},{level:'0',edgeUs:'5',holdUs:'10'}],'0'));
 assert.equal(flat.length,2);
 // A ramp-only row (triangle) measures the ramp.
 const tri=J(m.arbFromLevelRows([{level:'2',edgeUs:'100',holdUs:'',measure:'top'}],'0'));
 assert.deepEqual(tri.map(s=>[s.durationUs,s.measure]),[['100',true]]);
});

test('a routine can be deleted, but not the last one',()=>{
 let s=m.initial();
 s=m.addRoutine(s);
 const second=s.routines.at(-1).id;
 s=m.add(s,'transfer');
 const before=s.pages.length;
 const after=m.removeRoutine(s,second);
 assert.equal(after.routines.length,s.routines.length-1);
 assert.ok(after.pages.length<before);
 assert.ok(after.routines.some(r=>r.id===after.activeRoutineId));
 assert.throws(()=>m.removeRoutine(m.initial(),m.initial().routines[0].id));
});

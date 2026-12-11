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

test('either channel can introduce an edge, with the same timing on both outputs',()=>{
 const main={segments:m.arbFromLevelRows([{level:'0',holdUs:'10'},{level:'0',holdUs:'8'}],'0')};
 const paired=m.arbFromLevelRows([{level:'0',partnerLevel:'2',edgeUs:'10',holdUs:'8'}],'0','0');
 const other={segments:paired.map(segment=>({...segment,startV:segment.partnerStartV,stopV:segment.partnerStopV}))};
 const rows=m.arbLevelRows(main,other);
 assert.equal(rows.length,1);
 assert.equal(rows[0].partnerLevel,'2');
 assert.deepEqual(J(paired.map(row=>[row.startV,row.stopV,row.partnerStartV,row.partnerStopV,row.durationUs])),
  [['0','0','0','2','10'],['0','0','2','2','8']]);
});

test('a voltage formula resolves segment endpoints, retaining independent settings for switching back',()=>{
 const settings=m.pundTiming();
 const main=settings.arb;
 const partner={terminal:'G',rangeV:'10',voltageFormula:'0.5*getx()',arb:{blocks:[{loops:main.loops,
  segments:main.segments.map(segment=>({...segment,startV:'0',stopV:'0'}))}]}};
 const form={...settings,arbPartner:partner};
 const compiled=m.resolveTimingVoltages(form).arbPartner.arb.blocks[0].segments;
 assert.deepEqual(J(compiled.map(row=>[Number(row.startV),Number(row.stopV)])),
  J(main.segments.map(row=>[Number(row.startV)/2,Number(row.stopV)/2])));
 assert.equal(partner.arb.blocks[0].segments[1].stopV,'0');
 assert.equal(m.resolveTimingVoltages({...form,arbPartner:{...partner,voltageFormula:''}}).arbPartner.arb,partner.arb);
 assert.throws(()=>m.resolveTimingVoltages({...form,arbPartner:{...partner,voltageFormula:'getx()/0'}}),
  error=>error.field==='arbPartner.voltageFormula');
});

test('a time bias relation adjusts the companion hold voltage before expanding paired edges',()=>{
 const values=m.defaultPmuTimeSettings();
 const independent=values.biasSteps.segments.map(segment=>({...segment,partnerBiasV:'0.3'}));
 const settings={...values,biasSteps:{...values.biasSteps,segments:independent},
  biasPartner:{terminal:'G',rangeV:'auto',loadOhms:'1000000',currentRangeA:'',voltageFormula:'2*getx()'}};
 const resolved=m.resolveTimingVoltages(settings);
 assert.deepEqual(J(resolved.biasSteps.segments.map(segment=>segment.partnerBiasV)),['0','2','0']);
 assert.ok(independent.every(segment=>segment.partnerBiasV==='0.3'));
 const summary=m.timedSummary('pulse',settings);
 assert.equal(summary.partner.peakV,2);
 assert.equal(summary.durationTicksExact,summary.partner.durationTicksExact);
});

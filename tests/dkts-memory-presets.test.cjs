'use strict';
// R-20261211-017/019: memory built-ins: program/erase as one
// pulse pair with reads, and endurance with a separate − pulse width (phase-change memory).
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const dir=path.join(__dirname,'../integrations/dkds-native/');
const modules=new Map(),window={DKDSPluginModules:{define:(o,n,v)=>modules.set(n,v),require:(o,n)=>modules.get(n)}};
for(const file of ['hardware-capabilities.js','measurement-plan.js','model.js','measurement-runtime.js','kxci-measurement.js'])
 vm.runInNewContext(fs.readFileSync(dir+file,'utf8'),{window,console,globalThis:{}});
const m=modules.get('model'),r=modules.get('measurementRuntime'),k=modules.get('dkts-kxci-measurement'),cap=modules.get('dkts-capabilities');
const slot=c=>({family:'SMU',channel:c,type:'SMU',physicalType:'SMU',physicalIdentityVerified:true,ratingsVerified:true,powerClass:'medium',preamplifier:false});
const hardware={inventory:{physicalModelsVerified:true,hardwareLimitsVerified:true,slots:[1,2,3,4].map(slot).concat(
 [{family:'PMU',channel:1,type:'PMURPM',rpmCount:2,rpmChannels:[1,2],physicalIdentityVerified:true,ratingsVerified:true}])},capabilities:cap};
test('forming and SET/RESET I–V are no longer separate built-ins (R-20261211-019)',()=>{
 const ids=m.KINDS.map(k=>k.id);
 assert.ok(!ids.includes('forming')&&!ids.includes('reram-sweep'));
 const rows=m.testCategories(m.KINDS);
 assert.deepEqual(Array.from(rows.find(c=>c.id==='dc').kinds,k=>k.id),['transfer','output','dualgate','dualgate-sync','pulse']);
 assert.equal(rows.find(c=>c.id==='dc').parentKind.id,'dc');
 assert.equal(rows.find(c=>c.id==='time').parentKind.id,'time');
 assert.equal(rows.find(c=>c.id==='arb').parentKind.id,'arb');
});
test('program/erase is one + and one − pulse with a read after each',()=>{
 const s=m.add(m.validate(m.initial()),'prog-erase'),p=s.pages.at(-1);
 assert.equal(p.kind,'pulse');assert.equal(p.name,'编程/擦除');assert.ok(m.enduranceMatches(p.timing));
 const program=m.enduranceProgram(p.timing.endurance);
 assert.deepEqual(Array.from(program.checkpoints),[1]);assert.equal(program.arb.blocks.length,1);
 assert.deepEqual(Array.from(program.reads,x=>x.kind),['after+','after-']);
 const input={executionMode:'pulse',settings:p.timing,summary:m.timedSummary('pulse',p.timing),resource:'PMU1-1',wiringConfirmed:true};
 assert.ok(k.compileSweep(input,hardware).plan);
});
test('endurance takes a separate − pulse width',()=>{
 const program=m.enduranceProgram({readMode:'continuous',readType:'pund',widthUs:'10',widthMinusUs:'100',cycles:'10'});
 const stress=program.arb.blocks.find(b=>!b.segments.some(x=>x.measure));
 assert.deepEqual(Array.from(stress.segments.filter(x=>x.startV===x.stopV&&x.startV!=='0'),x=>[x.startV,x.durationUs]),[['3','10'],['-3','100']]);
 assert.equal(program.reads[0].windows[1].stopUs-program.reads[0].windows[1].startUs,120);
 assert.throws(()=>m.enduranceProgram({widthMinusUs:'0'}),e=>e.field==='endurance.widthMinusUs');
 assert.ok(m.TEST_CATEGORIES.find(c=>c.id==='arb').kinds.includes('endurance'));
});

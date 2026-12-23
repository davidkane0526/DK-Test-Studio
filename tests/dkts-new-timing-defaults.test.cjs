'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const dir=path.join(__dirname,'../integrations/dkds-native/');
const modules=new Map(),window={DKDSPluginModules:{define:(o,n,v)=>modules.set(n,v),require:(o,n)=>modules.get(n)}};
for(const file of ['hardware-capabilities.js','measurement-plan.js','model.js','measurement-runtime.js'])
 vm.runInNewContext(fs.readFileSync(dir+file,'utf8'),{window,console,globalThis:{}});
const m=modules.get('model'),r=modules.get('measurementRuntime');
const json=x=>JSON.parse(JSON.stringify(x)),page=s=>s.pages.find(p=>p.id===s.activeId);
test('both timing tests sit in the time group, in reading order',()=>{
 const groups=m.testCategories([...m.KINDS.filter(k=>k.id!=='iv'&&!m.isMixedTimelineTemplate(k.id)),m.MIXED_TIMELINE_KIND]);
 assert.deepEqual(json(groups.find(g=>g.id==='time').kinds.map(k=>k.id)),['smu-list-pulse','pmu-smu-timeline','retention']);
 assert.ok(!groups.find(g=>g.id==='arb').kinds.some(k=>k.id==='pmu-smu-timeline'));
});
test('each timing test has a stroke icon of its own',()=>{
 const css=fs.readFileSync(dir+'ui-shell.css','utf8');
 for(const id of ['smu-list-pulse','pmu-smu-timeline'])for(const attr of ['data-dkts-test-icon','data-dkts-icon'])
  assert.ok(css.includes(attr+'="'+id+'"'),attr+' '+id);
});
test('a new SMU test is a table of the terminals that have an SMU and compiles as created',()=>{
 const p=page(m.add(m.validate(m.initial()),'smu-list-pulse'));
 assert.deepEqual(json(m.smuListMembers(p)),['G','D']);
 const plan=r.pageToBasicProgram(p,m);
 assert.equal(plan.executionMode,'smu-timed');
 assert.deepEqual(json(plan.smuTimed.plan.segments.map(s=>[s.durationMs,s.readings])),[[200,1],[200,1]]);
 // Equal levels are an ordinary table, not an error.
 const flat=json(p);flat.timing.segments[0].bias.G='0';
 assert.equal(r.pageToBasicProgram(flat,m).smuTimed.plan.segments.length,2);
});
test('a new PMU + SMU test reads D once after a 1 ms pulse and is ready to run',()=>{
 let s=m.add(m.initial(),'pmu-smu-timeline');
 for(const [role,resource] of [['G','PMU1-1'],['B','PMU1-2'],['D','SMU3']])s=m.edit(s,role,{resource});
 assert.equal(m.stepIssue(page(s)),null);
 const plan=m.resolveSteps(page(s)).stepPlan;
 assert.equal(plan.during,false);assert.deepEqual(json(plan.reads.map(x=>x.index)),[1]);
 assert.equal(page(m.add(m.initial(),'pmu-smu-corun')).timing.corun.graceMs,'20');
});

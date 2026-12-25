'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const dir=path.join(__dirname,'../integrations/dkds-native/');
const modules=new Map(),window={DKDSPluginModules:{define:(o,n,v)=>modules.set(n,v),require:(o,n)=>modules.get(n)}};
for(const file of ['hardware-capabilities.js','measurement-plan.js','model.js','measurement-runtime.js','kxci-measurement.js'])
 vm.runInNewContext(fs.readFileSync(dir+file,'utf8'),{window,console,globalThis:{}});
const m=modules.get('model'),k=modules.get('dkts-kxci-measurement'),cap=modules.get('dkts-capabilities');
const json=x=>JSON.parse(JSON.stringify(x)),page=s=>s.pages.find(p=>p.id===s.activeId);
const H='pmu-smu-hybrid',I='pmu-smu-interleave',C='pmu-smu-corun',A='pmu-smu-timeline';
const fresh=id=>m.add(m.initial(),id);
const errorField=(expected)=>error=>error.field===expected;
const hw={inventory:{physicalModelsVerified:true,hardwareLimitsVerified:true,slots:[
 {family:'SMU',channel:3,type:'SMU',physicalType:'SMU',physicalIdentityVerified:true,ratingsVerified:true,powerClass:'medium',preamplifier:false},
 {family:'PMU',channel:1,type:'PMURPM',rpmCount:2,rpmChannels:[1,2],physicalIdentityVerified:true,ratingsVerified:true}]},capabilities:cap};
test('one menu item, old templates and wave values are not rewritten merely by viewing',()=>{
 const ids=m.testCategories(m.KINDS).flatMap(x=>x.kinds.map(row=>row.id));
 assert.equal(ids.filter(x=>x===A).length,1);
 assert.equal(m.MIXED_TIMELINE_KIND.id,A);
 assert.ok(!m.KINDS.some(x=>x.id===A),'menu alias is not an offline persisted kind');
 assert.equal(page(m.addRoutine(m.initial(),undefined,A)).template,'smu-list-pulse','a new project has SMUs only');
 for(const kind of [H,I,C]){
  const s=fresh(kind),before=JSON.stringify(s);
  assert.equal(m.templateOf(page(s)),kind);assert.equal(m.displayTemplateOf(page(s)),A);
  assert.equal(m.parentOf(page(s)),'time');assert.ok(m.isMixedTimelineTemplate(kind));
  const seen=m.stepsOf(page(s));if(seen)seen.rows[0].G='999';
  assert.equal(JSON.stringify(s),before);
  assert.equal(JSON.stringify(m.editPage(s,{kind:A})),before);
  assert.ok(!ids.includes(kind));
 }
 const s=wired();
 assert.equal(page(s).template,H);assert.equal(page(s).name,'脉冲时序');
 assert.equal(page(m.add(s,A)).name,'脉冲时序 2');assert.equal(page(m.add(s,A)).template,H);
 assert.equal(m.stepsOf(page(fresh('pund'))),null);
 assert.throws(()=>m.validate({...s,pages:s.pages.map(p=>p.id===s.activeId?{...p,template:A}:p)}),errorField('template'));
});
const row=(us,G,B,D,read='')=>({durationUs:String(us),G:String(G),B:String(B),D:String(D),read:[...read].flatMap(k=>['I'+k.toLowerCase(),'V'+k.toLowerCase()]).join(', ')});
const wired=(ports={})=>{let s=fresh(A);for(const [role,resource] of Object.entries({G:'PMU1-1',B:'PMU1-2',D:'SMU3',...ports}))s=m.edit(s,role,{resource});return s;};
const table=(rows,extra={},ports)=>page(m.editSteps(wired(ports),{rows,...extra}));
const plan=(...args)=>m.resolveSteps(table(...args)).stepPlan;
const issue=(...args)=>{const p=table(...args),found=m.stepIssue(p);assert.throws(()=>m.resolveSteps(p),'an unusable table never runs');return [found.field,found.message];};
test('a step reads a signal list; the run keeps what the steps ask for, terminal by terminal',()=>{
 const own=(read,text='')=>({...row(1000,.5,.5,.1),read:text||read});
 const p=table([own('Ig, vb ,Ig'),{...row(20000,0,0,.1),read:'Id'}]),q=m.resolveSteps(p);
 assert.deepEqual(json(q.stepPlan.signals),['Ig','Vb','Id']);assert.equal(q.timing.outputs,'Ig, Vb');
 assert.deepEqual(json(m.stepSignals(p)),['Ig','Vb','Id']);
 const [field,text]=issue([own('Ix'),{...row(20000,0,0,.1),read:'Id'}]);
 assert.equal(field,'steps.rows.0.read');assert.match(text,/没有「Ix」这个信号/);
 // Without a B port its signals are left out, not refused.
 assert.deepEqual(json(m.stepSignals(table([own('Ig, Ib')],{},{B:'None'}))),['Ig']);
 // An older page that kept only current stays that way in the table.
 const old=fresh(H);page(old).timing.outputs='Ig, Ib';assert.equal(m.stepsOf(page(m.validate(old))).rows[0].read,'Ig, Ib');
});
test('a table edit keeps the page, its ports and the other project data',()=>{
 const s=json(wired());s.offlineData={old:115};
 const p=page(s),next=m.editSteps(s,{rows:[row(500,1,0,.1,'G'),row(5000,0,0,.1,'D')]}),q=page(next);
 assert.deepEqual(json(next.offlineData),{old:115});assert.equal(q.id,p.id);assert.equal(q.name,p.name);assert.deepEqual(json(q.terminals),json(p.terminals));
 assert.deepEqual(json(page(m.validate(json(next)))),json(q),'saving and opening again changes nothing');
 assert.equal(q.timing.sequenceDrainBias.postBurstDelayMs,'5');
});
test('one plain rule: G or B on means read during the step, both at 0 V means read after the pulse',()=>{
 assert.equal(plan([row(200000,.5,0,.1,'D')]).during,true);
 assert.equal(plan([row(200000,0,.5,.1,'D')]).during,true);
 const after=plan([row(1000,.5,.5,.1,'GB'),row(20000,0,0,.1,'D')]);
 assert.equal(after.during,false);assert.deepEqual(json(after.reads.map(x=>[x.index,x.atUs,x.gateOn])),[[1,21000,false]]);
 // Reading D nowhere is an ordinary PMU pulse table.
 assert.deepEqual(json(plan([row(1000,1,0,0,'G'),row(100,0,0,0)]).reads),[]);
});
test('a sample interval repeats the read inside the ticked step, in either way of running',()=>{
 assert.deepEqual(json(plan([row(1000,1,0,.1,'G'),row(1e6,0,0,.1,'D')],{sampleMs:'200'}).reads.map(x=>x.atUs)),[201000,401000,601000,801000,1001000]);
 const during=plan([row(500000,.5,.5,.1,'D')],{sampleMs:'50'});
 assert.equal(during.reads.length,10);assert.ok(during.reads.every(x=>x.wanted));assert.equal(during.extraReads,0);
});
test('cycles: every one is read, or only the last one after an unbroken pulse train',()=>{
 const rows=[row(100,.5,0,.1,'G'),row(20000,0,0,.1,'D')];
 assert.equal(plan(rows,{loops:'5'}).bursts.length,5);
 const last=plan(rows,{loops:'1000',readLoops:'last'});
 assert.equal(last.bursts.length,1);assert.equal(last.bursts[0].gateBlock.loops,'1000');
 assert.match(issue(rows,{loops:'1000'})[1],/最多分 128 段/);
});
test('what the instrument cannot do names the step and the way out; the read is never moved',()=>{
 let [field,text]=issue([row(100,.5,.5,.1,'GD'),row(1000,0,0,.1)]);
 assert.equal(field,'steps.rows.0.durationUs');assert.match(text,/^第 1 步：.*约要 34 ms.*请加长/);
 [field,text]=issue([row(200000,.5,.5,.1,'D'),row(200000,.5,.5,.2,'D')]);
 assert.equal(field,'steps.rows.1.D');assert.match(text,/^第 2 步：/);
 [field,text]=issue([row(1000,.5,0,.1,'G'),row(1000,.5,0,.2,'G')]);
 assert.equal(field,'steps.rows.1.D');assert.match(text,/先让 G\/B 回到 0 V/);
 [field,text]=issue([row(200000,.5,0,.1,'D')],{},{B:'None'});
 assert.equal(field,'steps.rows.0.read');assert.match(text,/把 D 接到同一张 PMU 卡的另一路，或把 B 接上去/);
 [field]=issue([row('',1,0,.1,'G')]);assert.equal(field,'steps.rows.0.durationUs');
 [field]=issue([row(5,1,0,.1),row(1000,0,0,.1)]);assert.equal(field,'steps.rows');
});
test('an unusable table is saved as typed and cannot run the instrument fields of an earlier one',()=>{
 const good=wired(),bad=m.editSteps(good,{rows:[row(100,.5,.5,.1,'D')]}),p=page(bad);
 assert.equal(p.timing.steps.rows[0].durationUs,'100');assert.ok(m.stepIssue(p));
 assert.throws(()=>m.resolveSteps(p),error=>error.field==='steps.rows.0.durationUs');
});
test('an older page of the three former tests opens as the same table when it says exactly the same',()=>{
 const scan=page(fresh(I)),steps=m.stepsOf(scan),points=m.interleavePlan(scan.timing);
 assert.equal(steps.rows.length,points.length*2);
 assert.deepEqual(json(steps.rows.filter((_,i)=>i%2===0).map(x=>[Number(x.G),Number(x.B),Number(x.D)])),json(points.map(x=>[x.gateV,x.bodyV,x.drainV])));
 assert.equal(m.stepsOf(page(fresh(C))),null,'a co-run page is converted only on request');
 const asked=page(m.editSteps(fresh(C),{convert:true}));
 assert.ok(asked.timing.steps.rows.length);assert.throws(()=>m.editSteps(fresh(C),{loops:'2'}),errorField('template'));
});
test('instrument missed rows remain visibly partial',()=>{
 const p=m.resolveSteps(table([row(200000,.5,.5,.1,'GD')],{sampleMs:'50'})),t=p.timing;
 const compiled=k.compileSweep({executionMode:C,settings:t,resource:'PMU1-1',wiringConfirmed:true,arbPartner:{settings:{...t,...t.arbPartner,arbPartner:null},resource:'PMU1-2',wiringConfirmed:true},
  smuBias:[{channel:3,logical:'D',voltageV:.1,complianceA:Number(t.sequenceDrainBias.complianceA)}],corunTopology:{pmuCard:1,smu:3}},hw);
 // ABI kind 2 is a missed read, not a measured zero; kind 1 is bracketed.
 const rows=k.corunRows({pmuA:[],pmuB:[],smu:[[0,0,.05,.051,1,1,0,-2e-6,1],[0,1,.052,.052,-1,-1,0,1e22,2]],metadata:[]},compiled.corun);
 assert.equal(rows[0].measurementCompleteness,'complete');assert.equal(rows[0].drainCurrentA,-2e-6);
 assert.equal(rows[1].corunKind,2);assert.equal(rows[1].measurementCompleteness,'partial');assert.equal(rows[1].drainVoltageV,null);
});
test('every message of the timing table has an English text',()=>{
 const {file}=require('../tools/dkds-source.cjs'),{create}=require(file('src/core/ui/language-translate.js'));
 let words;vm.runInNewContext(fs.readFileSync(dir+'language-en.js','utf8'),{window:{DKDSPluginModules:{define:(_id,_name,value)=>{words=value;}}}});
 const language=create();language.build([words]);
 for(const args of [[[row('',1,0,.1,'G')]],[[row(1000,'',0,.1,'G')]],[[row(-1,1,0,.1,'G')]],[[row(5,1,0,.1)]],[[row(100,1,0,.1,'D')]],[[row(200000,.5,0,.1,'D')],{},{B:'None'}],
  [[row(200000,.5,.5,.1,'D'),row(200000,.5,.5,.2,'D')]],[[row(1000,.5,0,.1,'G'),row(1000,.5,0,.2,'G')]],[[row(1000,.5,0,.1,'G'),row(20000,0,0,.1,'D')],{loops:'1000'}],
  [[row(200000,.5,0,.1,'D')],{sampleMs:'10'}],[[row(200000,.5,0,.1,'D')],{sampleMs:'-1'}],[[row(5,1,0,.1,'G')],{edgeUs:'9'}],[[row(5,1,0,.1,'G')],{loops:'0'}],[[{...row(5,1,0,.1),read:'Ix'}]]]){
  const text=issue(...args)[1];assert.doesNotMatch(language.translate(text),/[㐀-鿿]/,text);
 }
});

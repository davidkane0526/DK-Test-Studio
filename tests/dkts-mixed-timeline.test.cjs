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
  [[row(200000,.5,0,.1,'D')],{sampleMs:'10'}],[[row(200000,.5,0,.1,'D')],{sampleMs:'-1'}],[[row(5,1,0,.1,'G')],{edgeUs:'9'}],[[row(5,1,0,.1,'G')],{loops:'0'}],[[{...row(5,1,0,.1),read:'Ix'}]],[[row(3.6e9,.5,.5,.1,'D')],{sampleMs:'50'}],[[row(50000,.5,.5,.1,'D')],{sampleMs:'50',loops:'1000'}], [Array.from({length:23},()=>row(3.6e9,.5,-.5,0,'GB')),{acquire:'spot'},{D:'None'}],[Array.from({length:128},()=>row(4e7,.5,-.5,0,'GB')),{acquire:'auto'},{D:'None'}]]){
  const text=issue(...args)[1];assert.doesNotMatch(language.translate(text),/[㐀-鿿]/,text);
 }
});

test('long co-run table checks the whole requested SMU count before expanding any cadence windows',()=>{
 const repeated=Array.from({length:128},()=>row(3.6e9,.5,.5,.1,'D')),p=table(repeated,{sampleMs:'50'});
 const e=m.stepIssue(p);assert.equal(e.field,'steps.rows.0.read');
 assert.match(e.message,/本次请求 9216000 次，最多 888 次/);
 assert.equal(p.timing.steps.rows.length,128);assert.equal(p.timing.steps.rows[127].durationUs,'3600000000');
 assert.throws(()=>m.resolveSteps(p),err=>err.field===e.field&&err.message===e.message);
 const exact=table([row(888*50000,.5,.5,.1,'D')],{sampleMs:'50'});
 assert.equal(m.stepIssue(exact),null);const resolved=m.resolveSteps(exact);
 assert.equal(resolved.stepPlan.reads.length,888);assert.equal(resolved.timing.corun.pairs,'888');
 const excess=table([row(889*50000,.5,.5,.1,'D')],{sampleMs:'50'});
 assert.match(m.stepIssue(excess).message,/本次请求 889 次，最多 888 次/);
 const cycles=table([row(50000,.5,.5,.1,'D')],{sampleMs:'50',loops:'1000'});
 assert.equal(m.stepIssue(cycles).field,'steps.loops');assert.match(m.stepIssue(cycles).message,/本次请求 1000 次/);
 const last=table([row(50000,.5,.5,.1,'D')],{sampleMs:'50',loops:'1000',readLoops:'last'});
 assert.equal(m.resolveSteps(last).timing.corun.pairs,'1');
});
test('the original 2048 per-channel Segment ARB budget also bounds long holds and a sequence of many bursts',()=>{
 const manyHolds=Array.from({length:23},()=>row(3.6e9,.5,.5,0,'GB'));
 const p=table(manyHolds,{acquire:'spot'},{D:'None'}),e=m.stepIssue(p);
 assert.match(e.message,/总定义段数最多 2048 段/);assert.match(e.field,/^steps\.rows\.\d+\.durationUs$/);
 assert.throws(()=>m.resolveSteps(p),err=>err.message===e.message);
 const manyBursts=Array.from({length:23},()=>[row(3.6e9,.5,.5,.1,'GB'),row(20000,0,0,.1,'D')]).flat();
 const p2=table(manyBursts,{acquire:'spot'});assert.match(m.stepIssue(p2).message,/总定义段数最多 2048 段/);
 // One shape with a long hold still uses exactly its existing 40 s split,
 // two edge segments, and one hardware repeat; do not cut the physical hold.
 const p3=table([row(80e6,.5,.5,0,'GB')],{acquire:'auto',edgeUs:'10',loops:'3'},{D:'None'});
 const q=m.resolveSteps(p3);const b=q.timing.arb.blocks[0],peer=q.timing.arbPartner.arb.blocks[0];
 assert.equal(b.loops,'3');assert.equal(q.stepPlan.totalUs,80e6);
 assert.deepEqual(json(b.segments.map(x=>Number(x.durationUs))),[10,4e7,39999990,10]);
 assert.deepEqual(json(peer.segments.map(x=>Number(x.durationUs))),[10,4e7,39999990,10]);
});

test('a later TIME:ADD duration is explained early without changing the documented 1 s subsegment rule or splitting spot means',()=>{
 // The first 128 definitions can use 40 s (one beginning edge plus 127 holds).
 const rows=Array.from({length:128},()=>row(4e7,.5,-.5,0,'GB'));
 const p=table(rows,{acquire:'auto'},{D:'None'}),e=m.stepIssue(p);
 assert.match(e.message,/前 128 个定义段之外，KXCI TIME:ADD 每段最多 1 s/);
 assert.equal(e.field,'steps.rows.127.durationUs');
 assert.throws(()=>m.resolveSteps(p),err=>err.message===e.message);
 // No replacement with guessed/interpolated samples: the typed long hold stays.
 assert.equal(p.timing.steps.rows[127].durationUs,'40000000');
});

test('an unmeasured late constant hold compiles to byte-identical KXCI commands as equivalent manually entered 1 s holds',()=>{
 const head=Array.from({length:127},()=>row(1000,.5,-.5,0,'GB')),tail=[row(1000,.5,-.5,0,'GB')];
 const manual=table([...head,...Array.from({length:5},()=>row(1e6,.5,-.5,0)),...tail],{loops:'2'},{D:'None'});
 const automatic=table([...head,row(5e6,.5,-.5,0),...tail],{loops:'2'},{D:'None'});
 assert.equal(m.stepIssue(automatic),null);
 const actual=m.resolveSteps(automatic),reference=m.resolveSteps(manual);
 assert.equal(automatic.timing.steps.rows.length,129,'operator table keeps the one hold');
 for(const key of ['arb','arbPartner'])assert.deepEqual(json(actual.timing[key]),json(reference.timing[key]));
 assert.equal(actual.stepPlan.totalUs,5128000);assert.equal(actual.stepPlan.loops,2);
 const compile=q=>{const v=q.timing;return k.compileSweep({executionMode:'pulse',settings:v,resource:'PMU1-1',wiringConfirmed:true,arbPartner:{settings:{...v,...v.arbPartner},resource:'PMU1-2',wiringConfirmed:true}},hw);};
 const a=compile(actual),b=compile(reference);assert.equal(a.canExecute,true);
 assert.equal(a.pulse.durationTicksExact,'1025602000');assert.deepEqual(json(a.pulse.setup),json(b.pulse.setup));
 assert.equal(require('node:crypto').createHash('sha256').update(JSON.stringify(a.pulse.setup)).digest('hex'),'9a7d03433a156bbb8111351b2830f15b4d1d6d3eb3eab6e5cd86f1a44315601d','formal .282 manual reference wire');
 for(const channel of ['1','2']){
  const add=a.pulse.setup.find(c=>c.startsWith(':PMU:SARB:SEQ:TIME:ADD '+channel+',1,'));
  assert.equal(add,':PMU:SARB:SEQ:TIME:ADD '+channel+',1,1,1,1,1,1,0.001,0.00001');
 }
 for(const channel of [actual.timing.arb,actual.timing.arbPartner.arb]){
  const shape=channel.blocks[0].segments;assert.equal(shape.length,135);
  for(const segment of shape.slice(128,133)){
   assert.equal(segment.startV,segment.stopV);assert.equal(segment.durationUs,'1000000');
   assert.equal(segment.measure,false);assert.equal(segment.measureStartUs,'0');assert.equal(segment.measureStopUs,'0');
  }
 }
});
test('an idle 10 ns tail is redistributed into legal constant segments, exact in ticks; measured and implicit fallback holds stay unsplit',()=>{
 const head=Array.from({length:127},()=>row(1000,.5,-.5,0,'GB')),tail=[row(1000,.5,-.5,0,'GB')];
 const p=table([...head,row(1000000.01,.5,-.5,0),...tail],{rateHz:'100000',acquire:'spot'},{D:'None'});
 const q=m.resolveSteps(p),ab=q.timing.arb.blocks[0].segments.slice(128,130);
 assert.deepEqual(json(ab.map(s=>Number(s.durationUs))),[999999.96,.05]);
 assert.equal(ab.reduce((n,s)=>n+Math.round(Number(s.durationUs)*100),0),100000001);
 assert.equal(m.stepIssue(p),null);
 const measured=table([...head,row(5e6,.5,-.5,0,'G'),...tail],{rateHz:'1000',acquire:'spot'},{D:'None'});
 assert.match(m.stepIssue(measured).message,/TIME:ADD 每段最多 1 s/);
 const noBody=Array.from({length:127},()=>row(1000,.5,-.5,0,'G'));
 const implicit=table([...noBody,row(5e6,.5,-.5,0),row(1000,.5,-.5,0,'G')],{rateHz:'1000',acquire:'spot'},{D:'None'});
 assert.match(m.stepIssue(implicit).message,/TIME:ADD 每段最多 1 s/);
 const tooLong=table([...head,row(3.6e9,.5,-.5,0),...tail],{rateHz:'1000',acquire:'spot'},{D:'None'});
 assert.match(m.stepIssue(tooLong).message,/总定义段数最多 2048 段/);assert.equal(tooLong.timing.steps.rows[127].durationUs,'3600000000');
});

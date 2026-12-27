'use strict';
// R-20261222-003: the PMU + SMU test page is one ordinary table; the software plans the rest.
const {test}=require('node:test'),assert=require('node:assert/strict');
const {mount,model,plain}=require('./fixtures-step-table.cjs');
const {allocate}=require('./fixtures-layout-contract.cjs');
const PORTS={G:'PMU1-1',B:'PMU1-2',D:'SMU3'};
const open=(options={})=>mount('pmu-smu-timeline',{ports:PORTS,...options});
const steps=f=>f.active().timing.steps;
test('the page asks for a table, not for a measurement mode',()=>{
 const f=open(),before=f.snapshot();
 assert.deepEqual(plain(f.headers().slice(0,7)),[['step','步'],['start','起始 (ms)'],['duration','时长 (ms)'],['G','G · PMU1-1 (V)'],['B','B · PMU1-2 (V)'],['D','D · SMU3 (V)'],['acquisition','采集']]);
 assert.deepEqual(f.column('step'),['1','2']);assert.deepEqual(f.column('start'),['0','1']);
 // Only the time unit is a choice on this page.
 assert.deepEqual(f.selects().map(row=>row.key),['steps-unit']);
 assert.deepEqual([0,1].map(i=>f.reading('steps.rows.'+i+'.read').value()),['Ig, Ib','Id']);
 assert.ok(f.texts().some(text=>/第 2 步：G、B 的输出已关再读 D/.test(text)));
 for(const section of ['target','strategy','sweep'])f.section(section);
 assert.equal(f.saves(),0);assert.equal(f.snapshot(),before,'opening saves nothing');
});
test('settings of the whole run have their own card; the table card holds the table only',()=>{
 const f=open();
 assert.deepEqual(['steps.loops','steps.sampleMs','steps-unit'].map(f.cardOf),['输入设置','输入设置','输入设置']);assert.equal(f.cardOf('steps.rows.0.read'),'时序表');
});
test('typing saves at once without redrawing the table, so the cursor stays',()=>{
 const f=open(),draws=f.draws();
 for(const path of ['steps.rows.0.durationUs','steps.rows.1.D'])assert.equal(f.cell(path).live,true);
 f.cell('steps.rows.0.durationUs').onCommit('2.5');
 assert.equal(steps(f).rows[0].durationUs,'2500');assert.deepEqual(f.column('start'),['0','2.5']);
 f.cell('steps.rows.0.G').onCommit('0.8');f.cell('steps.rows.1.D').onCommit('0.2');
 assert.deepEqual(plain(steps(f).rows.map(row=>[row.durationUs,row.G,row.D])),[['2500','0.8','0.1'],['20000','0','0.2']]);
 assert.equal(f.draws(),draws,'no redraw');assert.equal(f.saves(),3);
 const g=f.plan().curves.find(curve=>curve.id==='G');
 assert.equal(Math.max(...g.points.map(p=>p.y)),.8,'the preview follows');
});
test('the Read column is the signal picker of Outputs: click to choose, or type',()=>{
 const f=open(),draws=f.draws(),read=f.reading('steps.rows.0.read');
 assert.deepEqual(plain(read.options()),[['Ig','true'],['Vg','false'],['Ib','true'],['Vb','false'],['Id','false'],['Vd','false']]);
 assert.equal(read.title(),'可采集信号');assert.match(read.name,/^第 1 步 · 采集$/);assert.equal(read.placeholder,'不采');
 read.pick('Vg');assert.equal(read.value(),'Ig, Vg, Ib');assert.equal(steps(f).rows[0].read,'Ig, Vg, Ib');
 read.type('vb, ig, nonsense');assert.equal(read.value(),'Ig, Vb');assert.equal(steps(f).rows[0].read,'Ig, Vb');
 read.pick('Ig');read.pick('Vb');assert.equal(steps(f).rows[0].read,'','a step may read nothing');
 assert.equal(f.draws(),draws,'the list stays open while choosing');
 // The page head sums the table up and is not a second place to choose.
 const head=f.controls();assert.equal(head.readOnly,true);assert.equal(head.value,'Id');
});
test('where D is read decides how it is read',()=>{
 const f=open();
 assert.equal(f.active().template,'pmu-smu-hybrid');
 f.cell('steps.rows.0.durationUs').onCommit('100');f.reading('steps.rows.0.read').pick('Id');f.reading('steps.rows.1.read').pick('Id');
 assert.deepEqual([0,1].map(i=>steps(f).rows[i].read),['Ig, Ib, Id','']);
 assert.equal(model.resolveSteps(f.active()).template,'pmu-smu-corun');
 assert.ok(f.texts().some(text=>/第 1 步：计划在脉冲中读 D/.test(text)));
 assert.ok(f.texts().some(text=>/独立计时.*波形结束后返回数据/.test(text)));
 const wiring=f.selects().find(row=>row.key==='steps-wiring');assert.equal(wiring.value,'no');wiring.onChange('yes');
 assert.equal(f.selects().find(row=>row.key==='steps-wiring').value,'yes');
 f.reading('steps.rows.0.read').pick('Id');f.reading('steps.rows.1.read').pick('Id');
 assert.equal(model.resolveSteps(f.active()).template,'pmu-smu-hybrid');
 assert.ok(!f.selects().some(row=>row.key==='steps-wiring'));
});
test('a table the instrument cannot run is kept and the step is named',()=>{
 const f=open();
 f.reading('steps.rows.0.read').pick('Id');   // a 1 ms pulse is too short for a D reading
 assert.match(f.warnings().join(),/第 1 步/);
 assert.equal(steps(f).rows[0].read,'Ig, Ib, Id','the edit stays');
 assert.throws(()=>model.resolveSteps(f.active()));
 f.reading('steps.rows.0.read').pick('Id');assert.deepEqual(f.warnings(),[]);
});
test('steps are added after a row and removed one by one; the last one stays',()=>{
 const f=open();
 f.button('steps-row-0').onAdd();assert.deepEqual(plain(steps(f).rows.map(row=>row.G)),['0.5','0.5','0']);
 f.button('steps-row-1').onRemove();f.button('steps-row-1').onRemove();
 assert.equal(steps(f).rows.length,1);assert.equal(f.button('steps-row-0').onRemove,undefined);
});
test('the time unit changes the numbers shown, never the stored plan',()=>{
 const f=open(),before=f.snapshot();
 f.selects()[0].onChange('µs');
 assert.equal(f.snapshot(),before);assert.equal(f.cell('steps.rows.0.durationUs').value,'1000');
 f.cell('steps.rows.0.durationUs').onCommit('250');assert.equal(steps(f).rows[0].durationUs,'250');
});
test('without a B port only G and D are shown',()=>{
 const f=open({ports:{...PORTS,B:'None'}});
 assert.ok(!f.headers().some(([key])=>key==='B'));
 assert.deepEqual(plain(f.plan().curves.filter(curve=>!curve.id.startsWith('read')).map(curve=>curve.id)),['G','D']);
 assert.ok(f.texts().some(text=>/B 没有分配 PMU/.test(text)));
});
test('an older after-pulse page opens as the same table and saves nothing until edited',()=>{
 const f=mount('pmu-smu-hybrid',{ports:PORTS}),before=f.snapshot();
 assert.ok(f.headers().length||f.button('dkts-steps-convert'));
 assert.equal(f.snapshot(),before);
 if(f.button('dkts-steps-convert'))f.button('dkts-steps-convert').onInvoke();
 assert.ok(f.headers().length,f.status());
});
test('the table fits the editor, or scrolls only inside itself',()=>{
 for(const B of ['PMU1-2','None']){
  const row=open({ports:{...PORTS,B}}).layouts().find(spec=>spec.variant==='content-row'&&spec.widthPolicy.items.length>5);
  const min=row.widthPolicy.items.reduce((n,item)=>n+item.min,0)+6*(row.widthPolicy.items.length-1);
  assert.ok(min<=660,'minimum '+min);
  for(const width of [min,760,900])assert.equal(allocate(row.widthPolicy,width).mode,'single-row',B+' '+width);
 }
});

'use strict';
// R-20261222-003: the multi-SMU test page uses the same ordinary table as the PMU + SMU test.
const {test}=require('node:test'),assert=require('node:assert/strict');
const {mount,model,runtime,modules,plain}=require('./fixtures-step-table.cjs');
const PORTS={G:'SMU1',B:'SMU2',D:'SMU3'};
const open=(options={})=>mount('smu-list-pulse',{ports:PORTS,...options});
const old=(followers=['D'],engine='native-list')=>state=>{const t=state.pages.at(-1).timing;delete t.listTable;t.listFollowers=followers;t.listEngine=engine;
 t.sampleStepS='0.1';for(const row of t.segments)delete row.read;t.events=[{...t.events[0],terminal:'G'}];};
const timing=f=>f.active().timing,run=f=>runtime.pageToBasicProgram(f.active(),model);
test('the table shows every terminal that has an SMU and asks for no mode',()=>{
 const f=open(),before=f.snapshot();
 assert.deepEqual(f.headers().map(([key])=>key),['step','start','duration','G','B','D','acquisition','actions']);
 assert.equal(f.headers()[4][1],'B · SMU2 (V)');
 assert.deepEqual(f.selects().map(row=>row.key),['smu-list-unit']);
 assert.equal(f.cell('sampleStepS').value,'','blank means once a step');
 for(const section of ['target','strategy','sweep'])f.section(section);
 assert.equal(f.snapshot(),before);
 assert.deepEqual(plain(run(f).smuTimed.channels.map(row=>row.role)),['gate','body','drain']);
});
test('each step lists its signals; a step without any is only held',()=>{
 const f=open(),draws=f.draws(),first=f.reading('segments.0.read'),second=f.reading('segments.1.read');
 assert.deepEqual(plain(first.options()),[['Ig','true'],['Vg','false'],['Ib','false'],['Vb','false'],['Id','true'],['Vd','false']]);
 first.type('');assert.equal(timing(f).segments[0].read,'');
 assert.deepEqual(plain(run(f).smuTimed.plan.segments.map(row=>row.readings)),[0,1]);
 second.type('id, vd');assert.deepEqual(plain(run(f).requestedOutputs),['Id','Vd']);
 first.pick('Ig');
 assert.deepEqual(plain(run(f).requestedOutputs),['Ig','Id','Vd']);
 assert.ok(f.texts().some(text=>/表中选过的信号会一起读/.test(text)),'extra readings are stated');
 assert.deepEqual(plain(f.plan().markers.map(marker=>marker.curveId)).sort(),['D','G']);
 assert.equal(f.draws(),draws);
 const head=f.controls();assert.equal(head.readOnly,true);assert.equal(head.value,'Ig, Id, Vd');
});
test('settings of the whole run have their own card; the table card holds the table only',()=>{
 const f=open();
 assert.deepEqual(['cycles','sampleStepS','smu-list-unit'].map(f.cardOf),['输入设置','输入设置','输入设置']);assert.equal(f.cardOf('segments.0.read'),'时序表');
});
test('typed values are saved at once in seconds, without a redraw; a too short step is named',()=>{
 const f=open(),draws=f.draws();
 f.cell('segments.0.durationS').onCommit('250');f.cell('segments.0.bias.B').onCommit('-0.3');
 assert.equal(timing(f).segments[0].durationS,'0.25');assert.equal(timing(f).segments[0].bias.B,'-0.3');
 assert.deepEqual(f.column('start'),['0','250']);
 f.cell('segments.1.durationS').onCommit('2');
 assert.match(f.warnings().join(),/第 2 步：/);
 assert.equal(timing(f).segments[1].durationS,'0.2','an unusable duration is not saved over the plan');
 f.cell('segments.1.durationS').onCommit('100');assert.deepEqual(f.warnings(),[]);
 f.cell('sampleStepS').onCommit('20');assert.equal(timing(f).sampleStepS,'0.02');
 f.cell('sampleStepS').onCommit('');assert.equal(timing(f).sampleStepS,'3600');
 assert.equal(f.draws(),draws);
});
test('any number of steps, any levels: no pulse and return pairs',()=>{
 const f=open();
 f.button('smu-list-row-1').onAdd();assert.equal(timing(f).segments.length,3);
 for(const i of [0,1,2])f.cell('segments.'+i+'.bias.G').onCommit('0.1');
 assert.equal(run(f).smuTimed.plan.segments.length,3);
 f.button('smu-list-row-2').onRemove();f.button('smu-list-row-1').onRemove();
 assert.equal(timing(f).segments.length,1);assert.equal(f.button('smu-list-row-0').onRemove,undefined);
});
test('output kind and execution sit on the strategy tab; integration on the target tab',()=>{
 const f=open({section:'strategy'});
 const pick=key=>f.selects().find(row=>row.key===key);
 pick('smu-list-source-B').onChange('current');
 f.cell('voltageLimitsV.B').onCommit('5');assert.equal(timing(f).voltageLimitsV.B,'5');
 assert.equal(pick('smu-list-master'),undefined,'the master matters only for one-step execution');
 f.section('target');pick('smu-list-integration').onChange('short');assert.equal(timing(f).integrationPreset,'short');
 f.section('strategy');pick('smu-list-engine').onChange('native-list');
 pick('smu-list-master').onChange('D');assert.deepEqual(plain([timing(f).listMaster,timing(f).listFollowers]),['D',['G','B']]);
 f.section('sweep');
 assert.ok(f.column('duration').every(text=>text.startsWith('≈ ')),'estimated, not editable');
 assert.equal(f.cell('segments.0.durationS'),undefined);assert.ok(f.cell('listDelayMs'));
 assert.equal(run(f).executionMode,'system');
 // The instrument list reads every step alike, so one choice applies to all steps.
 f.reading('segments.0.read').pick('Vd');
 assert.deepEqual(plain(timing(f).segments.map(row=>row.read)),['Ig, Id, Vd','Ig, Id, Vd']);assert.equal(f.reading('segments.1.read').value(),'Ig, Id, Vd');
});
test('an older page keeps its terminals and engine until the user lets the others join',()=>{
 const f=open({change:old()}),before=f.snapshot();
 assert.deepEqual(f.headers().map(([key])=>key).slice(3,5),['G','D']);
 assert.equal(f.snapshot(),before);assert.equal(run(f).sweepProgram.terminals.body,'None');
 f.button('smu-list-use-mapped').onInvoke();
 assert.deepEqual(f.headers().map(([key])=>key).slice(3,6),['G','B','D']);
 assert.equal(run(f).sweepProgram.terminals.body,'SMU2');assert.equal(timing(f).listEngine,'native-list');
});
test('G on a PMU (ports are shared by the project) leaves a runnable test of D, and the page says so',()=>{
 // R-20261223-003: seen on the deployed page after the PMU + SMU test had taken G: the page was blocked by an unread signal.
 const f=mount('smu-list-pulse',{ports:{S:'GNDU',G:'PMU1-1',D:'SMU1'}});
 assert.deepEqual(f.headers().map(([key])=>key).slice(3,5),['D','acquisition']);
 assert.ok(f.texts().some(text=>/^G 没有分配 SMU，本测试不给它加偏置，也不采集它/.test(text)));assert.deepEqual(f.warnings(),[]);
 assert.equal(f.controls().value,'Id','the header lists only what will be read');
 assert.deepEqual(plain(run(f).requestedOutputs),['Id']);assert.equal(run(f).sweepProgram.terminals.gate,'None');
 assert.ok(!open().texts().some(text=>/本测试不给它加偏置/.test(text)));
});
test('a missing SMU is named, on the page and on the connected instrument',()=>{
 const f=open({change:old(['B','D'])});
 f.active().terminals.find(row=>row.logical==='B').resource='None';f.render();
 assert.match(f.warnings().join(),/给 B 分配 SMU/);assert.match(f.button('smu-list-use-mapped').label,/G、D/);
 const online=open({slots:[1,3]});assert.match(online.warnings().join(),/仪器上没有 SMU2/);
});
test('the assistant sees the fields of the table with their units',()=>{
 const f=open(),keys=new Map(modules.get('offlineParameters').fields(model,f.active()).map(row=>[row.path,row]));
 assert.equal(keys.get('timing.segments.0.durationS').unit,'s');
 assert.equal(keys.get('timing.segments.0.bias.B').inputValue,0);
 assert.equal(keys.get('timing.segments.0.read').inputValue,'Ig, Id');
 assert.equal(keys.has('timing.segments.0.bias.S'),false);assert.equal(keys.has('timing.listMaster'),false);
 const steps=mount('pmu-smu-timeline',{ports:{G:'PMU1-1',B:'PMU1-2',D:'SMU3'}});
 const table=new Map(modules.get('offlineParameters').fields(model,steps.active()).map(row=>[row.path,row]));
 assert.equal(table.get('timing.steps.rows.1.read').inputValue,'Id');
 assert.equal(table.get('timing.steps.rows.0.durationUs').unit,'µs');
 assert.ok(![...table.keys()].some(key=>key.startsWith('timing.arb')),'derived waveforms are not offered');
});

'use strict';
// R-20261212-010: the stress–measure test type (BTI, HCI): schedule, wiring checks, stages and the 应力 tab.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),vm=require('vm');
const dir=path.join(__dirname,'../integrations/dkds-native');
const read=name=>fs.readFileSync(path.join(dir,name),'utf8');
function load(){
 const modules=new Map(),window={DKDSPluginModules:{define:(o,n,a)=>modules.set(n,a),require:(_o,n)=>modules.get(n)}};
 for(const n of ['hardware-capabilities.js','measurement-plan.js','model.js','measurement-runtime.js','kxci-measurement.js','measurement-data.js'])
  vm.runInNewContext(read(n),{window});
 return modules;
}
const modules=load(),m=modules.get('model'),rt=modules.get('measurementRuntime');
const k=require(path.join(dir,'kxci-measurement.js')),h=require(path.join(dir,'hardware-capabilities.js'));
const plain=x=>JSON.parse(JSON.stringify(x));
const active=s=>s.pages.find(page=>page.id===s.activeId);
const slot=c=>({family:'SMU',channel:c,type:'SMU',physicalType:'SMU',physicalIdentityVerified:true,ratingsVerified:true,powerClass:'medium',preamplifier:false});
const hardware={inventory:{physicalModelsVerified:true,hardwareLimitsVerified:true,slots:[slot(1),slot(2),slot(3)]},capabilities:h};
const stagesOf=page=>rt.stressStages(page,m,{prepare:p=>({canExecute:true,input:rt.pageToBasicProgram(p,m,'medium',()=>null)}),
 scope:p=>({pageId:p.id,routineId:p.routineId,pageKind:p.kind}),token:()=>7});

test('应力–测量 is a test type with BTI and HCI under it',()=>{
 const category=m.testCategories(m.KINDS.filter(kind=>kind.id!=='iv')).find(row=>row.id==='stress');
 assert.equal(category.parent,'stress');
 assert.deepEqual(plain(category.kinds.map(kind=>kind.id)),['bti','hci']);
 let s=m.add(m.initial(),'hci');const page=active(s);
 assert.equal(page.kind,'dc');assert.equal(page.template,'hci');assert.equal(page.testType,'Stress');
 assert.equal(m.parentOf(page),'stress');assert.equal(m.parentLabel(page),'应力–测量');
 assert.deepEqual(plain(page.stress.bias),{S:'0',D:'2',G:'1.5'});assert.equal(page.stress.monitor,'D');
 assert.equal(page.dc.terminals.G.role,'X','the measurement is the transfer sweep');
 assert.deepEqual(plain(active(m.add(m.initial(),'bti')).stress.bias),{S:'0',D:'0',G:'-2'});
 assert.deepEqual(plain(m.ivTypeSupport(page).blocked),['pulse','pulse-sequence'],'the measurement stays on the SMU');
});
test('the schedule spaces cumulative stress in whole milliseconds and splits steps over 3600 s',()=>{
 const base=m.stressDefaults('bti');
 const log=m.stressSchedule(base);
 assert.deepEqual(plain(log.steps.map(step=>step.cumulativeS)),[1,3.162,10,31.623,100,316.228,1000]);
 assert.equal(log.steps.reduce((sum,step)=>sum+step.durationMs,0),1000000);
 const long=m.stressSchedule({...base,points:'2',spacing:'linear',lastS:'10000'});
 assert.deepEqual(plain(long.steps.map(step=>step.segments)),[1,3]);
 const timing=m.stressStageTiming(base,long.steps[1]);
 assert.equal(timing.mode,m.SMU_TIMED_MODE);
 assert.equal(timing.segments.length,3);
 assert.equal(timing.segments.reduce((sum,row)=>sum+Number(row.durationS)*1000,0),long.steps[1].durationMs);
 assert.equal(timing.segments[0].bias.G,'-2');
 assert.throws(()=>m.stressSchedule({...base,firstS:'0'}),/at least 0.01 s/);
 assert.throws(()=>m.stressSchedule({...base,lastS:'0.5'}),/not be shorter/);
 assert.throws(()=>m.stressSchedule({...base,limitA:'1'}),/compliance/);
});
test('the stress drives only S, D and G on SMUs and reads one of them',()=>{
 const page=active(m.add(m.initial(),'bti'));
 assert.doesNotThrow(()=>m.stressCheck(page));
 assert.throws(()=>m.stressCheck(page,{...page.stress,bias:{...page.stress.bias,S:'1'}}),e=>e.field==='bias.S');
 assert.throws(()=>m.stressCheck(page,{...page.stress,monitor:'S'}),e=>e.field==='monitor');
});
test('editStress keeps the settings; another test type drops them',()=>{
 let s=m.add(m.initial(),'bti');const id=s.activeId;
 s=m.editStress(s,id,{...active(s).stress,points:'3',monitor:'X'});
 assert.equal(active(s).stress.points,'3');assert.equal(active(s).stress.monitor,'G','an unknown monitor falls back');
 s=m.editPage(s,{kind:'time'});
 assert.equal(active(s).stress,undefined);
});
test('a stress–measure run is one sequence: measure, then stress and measure for each step',()=>{
 let s=m.add(m.initial(),'bti');
 s=m.editStress(s,s.activeId,{...active(s).stress,points:'3',lastS:'100'});
 const stages=stagesOf(active(s));
 assert.deepEqual(plain(stages.map(stage=>stage.scope.stageKey)),['m0','s1','m1','s2','m2','s3','m3']);
 assert.deepEqual(plain(stages.map(stage=>stage.input.executionMode)),['system','smu-timed','system','smu-timed','system','smu-timed','system']);
 assert.equal(stages[3].scope.pageName,'BTI · 应力 2（9 s，累计 10 s）');
 assert.equal(stages[4].scope.pageName,'BTI · 测量 2（累计应力 10 s）');
 assert.deepEqual(plain(stages[3].scope.stress),{phase:'stress',index:2,cumulativeS:10,durationS:9,bias:{S:'0',D:'0',G:'-2'}});
 const compiled=k.compileSweep({executionMode:'routine',repeat:1,stages},hardware);
 assert.equal(compiled.stages.length,7);
 assert.match(compiled.stages[1].compiled.smuPulse.moduleExecute,/^EX DKTSsmu Smutimed\(/);
 // The stress stage sources -2 V on the gate with the stress compliance.
 assert.deepEqual(plain(compiled.stages[1].compiled.smuPulse.timed.channels.find(c=>c.role==='gate').levels),[-2]);
 s=m.editStress(s,s.activeId,{...active(s).stress,initial:'off'});
 assert.equal(stagesOf(active(s))[0].scope.stageKey,'s1');
});
test('stages publish with their stress phase and no routine cycle number',()=>{
 const data=read('measurement-data.js'),runtime=read('measurement-runtime.js');
 assert.match(data,/stage\.stress\?\{stress:stage\.stress/);
 assert.match(data,/scope\.routineCycle&&!scope\.stress\?' #'/);
 assert.match(data,/dktsStress:\{\.\.\.scope\.stress\}/);
 assert.match(read('kxci-measurement.js'),/seen\.add\(entry\.scope\.stageKey\|\|entry\.scope\.pageId\)/);
 assert.match(runtime,/if\(page\?\.stress\)\{\n    const prepared=prepareStress\(page\);/);
 assert.match(runtime,/'应力–测量请单项运行'/);
});
test('the 应力 tab comes first, opens by default and lays out one row per panel',()=>{
 const editor=read('panel-editor.js'),dc=read('panel-dc.js');
 assert.match(editor,/const primaryTabs=p\.stress\?\[\['stress','Stress'\],\.\.\.PAGE_TABS\]:PAGE_TABS;/);
 assert.match(editor,/if\(p\.stress&&ws\.editorSection==='sweep'&&ws\.editorStressOpened!==p\.id\)\{ws\.editorSection='stress';ws\.editorStressOpened=p\.id;\}/);
 assert.match(dc,/else if\(ws\.editorSection==='stress'&&p\.stress\)renderDcStress\(surface,p\);/);
 assert.equal((dc.match(/dcLayout\((?:bias|times),'dkts-dc-strategy-fields'\)/g)||[]).length,2);
 assert.match(read('ui-shell.js'),/"Stress": \[\n  "应力",/);
});

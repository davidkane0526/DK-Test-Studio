// R-20261209-004: smart segments, Outputs decide reads / plot / export, dual sweep, box zoom,
// history delete and frame order, plan-check advice and jump.
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),path=require('path'),vm=require('vm');
const dir=path.join(__dirname,'../integrations/dkds-native');
const read=name=>fs.readFileSync(path.join(dir,name),'utf8');
function load(){
 const modules=new Map(),window={DKDSPluginModules:{define:(o,n,a)=>modules.set(n,a),require:(_owner,name)=>modules.get(name)}};
 for(const n of ['hardware-capabilities.js','measurement-plan.js','model.js','measurement-runtime.js','kxci-measurement.js','measurement-data.js'])
  vm.runInNewContext(read(n),{window});
 return modules;
}
// The two segment helpers, taken from panel-fields.js without the workbench around them.
function segmentHelpers(){
 const src=read('panel-fields.js');
 const body=src.slice(src.indexOf('  const plainNumber='),src.indexOf('  function parameterInput('));
 return new Function(body+';return {segmentStepFor,nextSweepSegment,insertSweepSegment,editSweepSegment};')();
}
test('a new segment starts at the last Stop, goes back to the last Start and Step follows the direction',()=>{
 const {segmentStepFor,nextSweepSegment}=segmentHelpers();
 assert.deepEqual(nextSweepSegment({method:'step',start:'0',stop:'1',step:'0.1',range:'auto'}),
  {method:'step',start:'1',stop:'0',step:'-0.1',range:'auto'});
 assert.deepEqual(nextSweepSegment({start:'2',stop:'2',step:'0'}),{start:'2',stop:'2',step:'0'});
 assert.equal(segmentStepFor('0','-1','0.1'),'-0.1');
 assert.equal(segmentStepFor('0','1','0.1'),null,'a step that already points the right way stays');
 assert.equal(segmentStepFor('1','1','0.1'),'0');
 assert.equal(segmentStepFor('Vmax','0','0.1'),null,'expressions are left as typed');
 const dc=read('panel-dc.js'),pulse=read('panel-pulse.js');
 // R-20261209-040: every segment has a + that inserts right after it.
 assert.match(dc,/row\.segments=insertSweepSegment\(row\.segments,index\)/);
 assert.match(dc,/focusParameter\(key\+'\.segments\.'\+\(index\+1\)\+'\.stop'\)/);
 assert.equal((pulse.match(/insertSweepSegment\(/g)||[]).length,2,'Pulse and SMU pulse segments use the same rule');
 assert.doesNotMatch(read('panel-fields.js'),/if\(index===rows-1\)button\(addId/);
});
test('R-20261209-040: a segment inserted in the middle hands its Stop to the next segment',()=>{
 const {insertSweepSegment}=segmentHelpers();
 const rows=insertSweepSegment([{start:'0',stop:'1',step:'0.1'},{start:'1',stop:'2',step:'0.1'}],0);
 assert.equal(rows.length,3);
 assert.deepEqual(rows[1],{start:'1',stop:'0',step:'-0.1'});
 assert.deepEqual(rows[2],{start:'0',stop:'2',step:'0.1'});
 assert.deepEqual(insertSweepSegment([{start:'0',stop:'1',step:'0.1'}],0)[1],{start:'1',stop:'0',step:'-0.1'});
});
test('Outputs set the plot, the record axes and the Point By Point reads',()=>{
 const a=load(),m=a.get('model'),data=a.get('measurementData');
 const s=m.validate(m.initial()),page=s.pages.find(p=>p.kind==='dc');
 page.dc.outputs='Id, Ig';
 assert.equal(m.dcOutputsKind(page),'xy|plannedXVoltageV|drainCurrentA,gateCurrentA');
 assert.ok(m.parseXyKind(m.dcOutputsKind(page)));
 const col=(key,values)=>({key,dtype:'float64',role:'raw',values});
 const columns=[col('plannedXVoltageV',[0,1]),col('xVoltageV',[0,.9]),col('drainCurrentA',[1e-6,2e-6]),col('gateCurrentA',[1e-12,2e-12]),col('sourceCurrentA',[1,2])];
 data.assignAxes(columns,{kind:'dc',scope:{outputColumns:['drainCurrentA','gateCurrentA'],xColumn:'plannedXVoltageV'}});
 assert.deepEqual(columns.map(c=>c.role),['x','raw','y','y','raw']);
 const kxci=read('kxci-measurement.js');
 assert.match(kxci,/function userReadPlan\(signals,active\)/);
 assert.match(kxci,/j\.compiled\.userReads\|\|/);
 assert.doesNotMatch(read('measurement-runtime.js'),/逐点 DC 仅支持 Outputs=Id/);
});
test('dual sweep is a check box on the Xsweep row; the strategy tab no longer repeats it',()=>{
 const dc=read('panel-dc.js');
 assert.match(read('panel-pulse.js'),/label:tr\('双向扫描','Dual sweep'\)/);
 assert.match(dc,/dualSweepBox\(settings,/);
 assert.doesNotMatch(dc,/tr\('扫描方向','Sweep direction'\)/);
 assert.match(dc,/tr\('继续（默认）','Continue \(default\)'\)/);
 assert.match(dc,/tr\('测量量程','Meas\. range'\)/);
 // R-20261209-043: no notice is inserted between the sweep segments.
 assert.doesNotMatch(dc,/function rangeLimitHint\(|dkts-dc-legacy-method/);
});
test('box zoom, history delete, frame order and plan-check jump are wired',()=>{
 assert.match(read('panel-plots.js'),/onRangeSelect:selection=>/);
 const history=read('panel-history.js');
 assert.match(history,/id:'history-delete'/);
 assert.match(history,/ctx\.data\.artifacts\.remove\(id\)/);
 assert.match(history,/dialogs\.confirm\(\{title:tr\('删除历史数据'/);
 assert.match(history,/function historyFrame\(next\)/);
 assert.match(history,/id:'history-export-raw'/);
 const check=read('panel-plan-check.js');
 assert.match(check,/function jumpToParameter\(path\)/);
 assert.match(check,/function planAdvice\(page,path,message\)/);
 assert.match(read('panel-editor.js'),/id:'dkts-parameter-jump'/);
});
test('Point By Point with Outputs "Id, Ig" reads only drain and gate current',()=>{
 const a=load(),m=a.get('model'),r=a.get('measurementRuntime'),k=a.get('dkts-kxci-measurement');
 const smu=channel=>({family:'SMU',channel,type:'SMU',physicalType:'SMU',physicalIdentityVerified:true,ratingsVerified:true,powerClass:'medium',preamplifier:false});
 const hardware={inventory:{physicalModelsVerified:true,hardwareLimitsVerified:true,slots:[smu(1),smu(2),smu(3)]},capabilities:a.get('dkts-capabilities')};
 let s=m.validate(m.initial());
 const page=s.pages.find(p=>p.kind==='dc');
 Object.assign(page.dc,{preset:'point-by-point',outputs:'Id, Ig'});
 const input=r.pageToBasicProgram(page,m);
 assert.deepEqual(input.requestedOutputs,['Id','Ig']);
 page.dc.outputs='Ig';
 assert.deepEqual(k.compileSweep(r.pageToBasicProgram(page,m),hardware).userReads.map(x=>x.role),['gate'],'Id can be skipped too');
 page.dc.outputs='Id, Ig';
 const compiled=k.compileSweep(input,hardware);
 assert.deepEqual(compiled.userReads.map(x=>[x.role,x.current,x.voltage]),[['drain',true,false],['gate',true,false]]);
});
test('R-20261209-005: the second and later Outputs go to the DKDS right Y axis, dashed, with their own title and ticks',()=>{
 const plots=read('panel-plots.js');
 assert.match(plots,/rightKeys=xy&&xy\.y\.length>1\?xy\.y\.slice\(1\):\[\]/);
 assert.match(plots,/yAxis:'right',dash:curve\.dash\?\?'6 3'/);
 assert.match(plots,/y2TickFormat:scaledTickFormat\(scale,'y2'\)/);
 assert.match(plots,/y2Title:baseTitles\.y2/);
 assert.match(plots,/y2Domain:y2s/,'box zoom keeps the right axis in step');
 const pin=JSON.parse(fs.readFileSync(path.join(__dirname,'../tools/dkds-pin.json'),'utf8'));
 const render=fs.readFileSync(path.join(require('../tools/dkds-source.cjs').source(),'src/core/ui/modules/scientific-curve/render.js'),'utf8');
 assert.ok(render.includes('d3.axisRight(y2)'),'pinned DKDS '+pin.commit+' draws the right axis');
});
// R-20261209-006: dual sweep on every Xsweep and Psweep — DC Optimized / Point By Point, PMU Pulse I–V and SMU pulse.
test('R-20261209-006: dual sweep runs to the end and back on X and P of every sweep test; the turning point once',()=>{
 const modules=load(),m=modules.get('model'),r=modules.get('measurementRuntime'),k=modules.get('dkts-kxci-measurement');
 assert.deepEqual(m.dualSegmentRows([{start:'0',stop:'1',step:'0.5'}]),[{start:'0',stop:'1',step:'0.5'},{start:'0.5',stop:'0',step:'-0.5'}]);
 assert.deepEqual(m.dualSegmentRows([{start:'0',stop:'0.3',step:'0.1'},{start:'0.3',stop:'0.3',step:'0'}]).at(-1),{start:'0.2',stop:'0',step:'-0.1'});
 assert.equal(m.timedSummary('pulse',{start:'0.1',stop:'1',step:'0.1',direction:'forward-reverse'}).points,19,'PMU Pulse I–V');
 assert.equal(m.timedSummary('pulse',{testMode:'smu-sweep',smu:{start:'0',stop:'1',step:'0.1',direction:'forward-reverse'}}).points,21,'SMU pulse');
 const slots=[1,2,3].map(channel=>({family:'SMU',channel,type:'SMU',physicalType:'SMU',physicalIdentityVerified:true,ratingsVerified:true,powerClass:'medium',preamplifier:false}));
 const hardware={inventory:{physicalModelsVerified:true,hardwareLimitsVerified:true,slots},capabilities:modules.get('dkts-capabilities')};
 for(const preset of ['optimized','point-by-point'])for(const [x,p,count] of [['forward','forward-reverse',55],['forward-reverse','forward-reverse',105],['forward-reverse','forward',63]]){
  const page=m.validate(m.initial()).pages.find(row=>row.kind==='dc');
  Object.assign(page.dc,{preset});
  page.dc.terminals.G.role='P';
  page.dc.terminals.G.segments=[{...page.dc.terminals.G.segments[0],method:'step',start:'0',stop:'0.2',step:'0.1'}];
  Object.assign(page.dc.strategy,{direction:x,directionP:p});
  const program=r.pageToBasicProgram(page,m),compiled=k.compileSweep(program,hardware);
  assert.equal(compiled.system?.count??compiled.totalPoints,count,preset+' X '+x+' P '+p);
  if(preset==='optimized'&&p==='forward-reverse')
   assert.deepEqual(program.dcList.pValues.filter((_,i)=>i%program.dcList.xCount===0),[0,0.1,0.2,0.1,0]);
 }
 assert.match(read('panel-pulse.js'),/dualSweepBox\(settings,\{value:config\.direction,path:prefix\+'direction',disabled:waveformP\|\|multi/);
 assert.match(read('panel-pulse.js'),/if\(drain\)dualSweepBox\(mode,\{value:settings\(\)\.direction,path:'smu\.direction'/);
 assert.match(read('panel-dc.js'),/if\(\(role==='X'\|\|role==='P'\)&&!ground&&!root\)/);
});
// R-20261209-027: dual sweep acts on a single segment only; with more segments it is ignored and greyed out.
test('R-20261209-027: dual sweep is ignored when the axis has more than one segment',()=>{
 const modules=load(),m=modules.get('model'),r=modules.get('measurementRuntime'),k=modules.get('dkts-kxci-measurement');
 const slots=[1,2,3].map(channel=>({family:'SMU',channel,type:'SMU',physicalType:'SMU',physicalIdentityVerified:true,ratingsVerified:true,powerClass:'medium',preamplifier:false}));
 const hardware={inventory:{physicalModelsVerified:true,hardwareLimitsVerified:true,slots},capabilities:modules.get('dkts-capabilities')};
 for(const preset of ['optimized','point-by-point']){
  const page=m.validate(m.initial()).pages.find(row=>row.kind==='dc');
  Object.assign(page.dc,{preset});
  const seg=page.dc.terminals.D.segments[0];
  page.dc.terminals.D.segments=[{...seg,method:'step',start:'0',stop:'1',step:'0.1'},{...seg,method:'step',start:'1',stop:'0.5',step:'-0.1'}];
  page.dc.strategy.direction='forward-reverse';
  const compiled=k.compileSweep(r.pageToBasicProgram(page,m),hardware);
  assert.equal(compiled.system?.count??compiled.totalPoints,17,preset+': two segments run forward only');
 }
 assert.equal(m.timedSummary('pulse',{start:'0',stop:'1',step:'0.5',direction:'forward-reverse',xSegments:[{start:'1',stop:'0',step:'-0.5',fixedV:'0',basePeakV:'0'}]}).points,6,'PMU Pulse I–V');
 assert.equal(m.timedSummary('pulse',{testMode:'smu-sweep',smu:{start:'0',stop:'1',step:'0.5',direction:'forward-reverse',segments:[{start:'1',stop:'0',step:'-0.5'}]}}).points,6,'SMU pulse');
 assert.match(read('panel-dc.js'),/const multi=row\.segments\.length>1;/);
});
// R-20261209-028: DC (Optimized) and DC Point By Point keep separate settings.
test('R-20261209-028: switching between DC and DC Point By Point never carries settings across',()=>{
 const m=load().get('model');
 let s=m.validate(m.initial());
 s={...s,activeId:s.pages.find(row=>row.kind==='dc').id};
 const page=()=>s.pages.find(row=>row.id===s.activeId);
 s=m.setIvType(s,'optimized');
 const seg=page().dc.terminals.D.segments[0];
 page().dc.terminals.D.segments=[{...seg,start:'0',stop:'2'},{...seg,start:'2',stop:'0',step:'-0.1'}];
 s=m.validate(s);
 s=m.setIvType(s,'point-by-point');
 assert.equal(page().dc.preset,'point-by-point');
 assert.equal(page().dc.terminals.D.segments.length,1,'Point By Point starts from its own settings');
 page().dc.terminals.D.limitI='0.005';s=m.validate(s);
 s=m.setIvType(s,'optimized');
 assert.equal(page().dc.terminals.D.segments.length,2,'DC gets its own segments back');
 assert.equal(page().dc.terminals.D.limitI,'0.01');
 s=m.setIvType(s,'pulse');s=m.setIvType(s,'point-by-point');
 assert.equal(page().dc.terminals.D.limitI,'0.005','Point By Point keeps its settings through a pulse test');
 assert.equal(page().dcAlternate.terminals.D.segments.length,2);
});
// R-20261209-031: no type switch shares one set of settings.
test('R-20261209-031: Pulse I–V and Arbitrary waveform, and the time-page modes, keep separate settings',()=>{
 const m=load().get('model');
 let s=m.validate(m.initial());
 s={...s,activeId:s.pages.find(row=>row.kind==='dc').id};
 const page=()=>s.pages.find(row=>row.id===s.activeId);
 s=m.setIvType(s,'pulse');
 page().timing.stop='0.7';page().timing.rangeV='10';s=m.validate(s);
 s=m.setIvType(s,'pulse-sequence');
 assert.equal(page().timing.testMode,'sequence');
 assert.equal(page().timing.stop,'1','Arbitrary waveform starts from its own defaults');
 assert.equal(page().timing.mode,'waveform');
 page().timing.mode='spot';s=m.validate(s);
 s=m.setIvType(s,'pulse');
 assert.equal(page().timing.stop,'0.7','Pulse I–V gets its own values back');
 assert.equal(page().timing.mode,'spot');
 s=m.setIvType(s,'optimized');s=m.setIvType(s,'pulse-sequence');
 assert.equal(page().timing.mode,'spot','Arbitrary waveform keeps its own sampling through a DC test');
 const time=JSON.parse(JSON.stringify(m.validate(m.initial()).pages.find(row=>row.kind==='time')?.timing||m.validate(m.addPage?m.addPage(m.initial(),'time'):m.initial()).pages.find(row=>row.kind==='time').timing));time.mode='linear-step';
 time.cycles='5';
 const smu=m.switchTimeMode(time,'smu-timed');
 assert.equal(smu.cycles,'1','SMU time bias starts from its own defaults');
 smu.cycles='3';
 const pmu=m.switchTimeMode(smu,'pmu-segmented');
 assert.ok(pmu.pmu);
 const plan=m.switchTimeMode(pmu,'linear-step');
 assert.equal(plan.cycles,'5','Linear Step gets its own values back, also after the PMU mode');
 assert.equal(m.switchTimeMode(plan,'smu-timed').cycles,'3');
 assert.match(read('ai-workflow.js'),/path==='dc\.preset'\?'type':path/);
});
// R-20261209-033: every way a run starts shows it the same way in the plots.
test('R-20261209-033: AI runs open results like UI runs; choosing axes never adds the current run to plot 2',()=>{
 assert.match(read('ai-workflow.js'),/options\.started\?\.\(spec\.routine\?spec\.sourcePages\[0\]:spec\.page,run\.runId,Boolean\(spec\.routine\)\)/);
 assert.match(read('plugin.js'),/started:\(page,runId,routine\)=>\{ws\.runPageId=page\.id;app\.openRunResults\(page,runId,routine\);\}/);
 assert.doesNotMatch(read('panel-results.js'),/settings\.sources\[index\]=LATEST/);
});
// R-20261209-044/045.
test('R-20261209-044: Pulse I–V and SMU pulse segments follow the DC rule for Start, Stop and Step',()=>{
 const {editSweepSegment}=segmentHelpers();
 const rows=[{start:'0',stop:'1',step:'0.1'},{start:'1',stop:'2',step:'0.1'}];
 let out=editSweepSegment(rows,0,'stop','3');
 assert.deepEqual(out.rows,[{start:'0',stop:'3',step:'0.1'},{start:'3',stop:'2',step:'-0.1'}]);
 assert.deepEqual(out.changed,[[1,'start','3'],[1,'step','-0.1']]);
 out=editSweepSegment(rows,1,'stop','0');
 assert.equal(out.rows[1].step,'-0.1');
 out=editSweepSegment([{start:'0',stop:'1',step:'0.1'},{start:'5',stop:'6',step:'0.1'}],0,'stop','2');
 assert.equal(out.rows[1].start,'5','a next segment that was not joined keeps its Start');
 assert.equal(rows[0].stop,'1','the input rows are not changed');
 const pulse=read('panel-pulse.js');
 assert.equal((pulse.match(/editSweepSegment\(/g)||[]).length,2,'Pulse I–V and SMU pulse both use it');
 assert.doesNotMatch(pulse,/if\(!index\)field\(fields,key,label,label,logical\)/);
});
test('R-20261209-045: a test switched to Pulse I–V draws its run in plot 1 and keeps its earlier records',()=>{
 const results=read('panel-results.js'),plugin=read('plugin.js');
 assert.match(results,/function fitRunPlots\(\)\{/);
 // A DC custom X / Y on the programmed Xsweep level does not survive a switch to a pulse or time run.
 assert.match(results,/if\(model\.parseXyKind\(kind\)&&!\(runKind&&runKind!=='dc'&&dcOnly\(kind\)\)\)return;/);
 assert.match(read('panel-plots.js'),/legend:\{placement:'top',maxRows:2\}/,'R-20261209-046: room is kept for two legend rows');
 assert.match(plugin,/update\.event==='measurement-started'\)\{fitRunPlots\(\);/);
 // R-20261210-004: Pulse I–V belongs to the DC family.
 assert.match(plugin,/const family=kind=>\['iv','transfer','output','dc','pulse'\]\.includes\(kind\)\?'dc':kind;/);
});
// R-20261210-007.
test('R-20261210-007: sweep direction is a dropdown; a bipolar cycle mirrors one segment about zero',()=>{
 const modules=load(),m=modules.get('model'),r=modules.get('measurementRuntime'),k=modules.get('dkts-kxci-measurement');
 // A leg off the step grid is an error, never silently dropped (−1 → 0.25 by 1.25 gave 2 points).
 assert.throws(()=>m.bipolarSegmentRows([{start:'-1',stop:'0.25',step:'1.25'}]),/正负循环的起止值与步长不匹配/);
 assert.deepEqual(m.bipolarSegmentRows([{start:'-1',stop:'1',step:'0.5'}]).length,2);
 assert.deepEqual(m.bipolarSegmentRows([{start:'-3',stop:'3',step:'1'}]),[{start:'-3',stop:'3',step:'1'},{start:'2',stop:'-3',step:'-1'}]);
 assert.deepEqual(m.bipolarSegmentRows([{start:'0',stop:'3',step:'1'}]),[{start:'0',stop:'3',step:'1'},{start:'2',stop:'-3',step:'-1'},{start:'-2',stop:'0',step:'1'}]);
 assert.equal(m.bipolarSegmentRows([{start:'0',stop:'1',step:'1'},{start:'1',stop:'2',step:'1'}]).length,2,'more than one segment is left as is');
 assert.equal(m.timedSummary('pulse',{start:'0',stop:'1',step:'0.5',direction:'bipolar'}).points,9,'PMU Pulse I–V 0→1→−1→0');
 assert.equal(m.timedSummary('pulse',{testMode:'smu-sweep',smu:{start:'-1',stop:'1',step:'0.5',direction:'bipolar'}}).points,9,'SMU pulse −1→1→−1');
 const slots=[1,2,3].map(channel=>({family:'SMU',channel,type:'SMU',physicalType:'SMU',physicalIdentityVerified:true,ratingsVerified:true,powerClass:'medium',preamplifier:false}));
 const hardware={inventory:{physicalModelsVerified:true,hardwareLimitsVerified:true,slots},capabilities:modules.get('dkts-capabilities')};
 for(const preset of ['optimized','point-by-point']){
  const page=m.validate(m.initial()).pages.find(row=>row.kind==='dc');
  Object.assign(page.dc,{preset});
  page.dc.terminals.D.segments=[{...page.dc.terminals.D.segments[0],method:'step',start:'0',stop:'1',step:'0.5'}];
  page.dc.strategy.direction='bipolar';
  const program=r.pageToBasicProgram(page,m),compiled=k.compileSweep(program,hardware);
  assert.equal(compiled.system?.count??compiled.totalPoints,9,preset+' 0→1→−1→0');
  page.dc.terminals.D.segments=[{...page.dc.terminals.D.segments[0],method:'step',start:'-1',stop:'0.25',step:'1.25'}];
  assert.throws(()=>r.pageToBasicProgram(page,m),/正负循环的起止值与步长不匹配/,preset+' off-grid legs');
 }
 assert.throws(()=>m.timedSummary('pulse',{start:'-1',stop:'0.25',step:'1.25',direction:'bipolar'}),/正负循环/);
 assert.throws(()=>m.timedSummary('pulse',{testMode:'smu-sweep',smu:{start:'-1',stop:'0.25',step:'1.25',direction:'bipolar'}}),/正负循环/);
 const pulse=read('panel-pulse.js');
 assert.match(pulse,/\{value:'bipolar',label:tr\('正负循环','Bipolar cycle'\)\}/);
 assert.doesNotMatch(pulse,/units\.check\.create\(host,\{kind:'checkbox',label:tr\('双向扫描'/);
});
// R-20261209-037 … 043.
test('R-20261209-037/041: startup previews tests while staging history; close never discards unfinished recovery',()=>{
 const plugin=read('plugin.js');
 const restore=plugin.slice(plugin.indexOf('async function restoreWorkspace(generation,retry)'),plugin.indexOf('function patchStore('));
 // Yield through the lifecycle-owned Core scheduler, keep raw data staged,
 // and publish only after the entire history belongs to the current tab.
 assert.match(restore,/if\(Date\.now\(\)-slice>=8\)\{await yieldFrame\(\);slice=Date\.now\(\);\}/);
 assert.match(restore,/cancel=ctx\.ui\.dom\.timeout\(finish,0\)/);
 assert.match(restore,/recoveryModule\.restoreTables\(staged\.staged,measurementData,run\.result/);
 assert.match(restore,/history\.slice\(\)\.sort\(\(a,b\)=>stamp\(b\)-stamp\(a\)\)/);
 assert.ok(restore.indexOf("'data-dkts-recovery-preview','true'")<restore.indexOf('await saved.loadHistory('));
 assert.ok(restore.indexOf('if(remaining.size)throw')<restore.indexOf('staged.commit('));
 assert.ok(restore.indexOf('staged.commit(')<restore.indexOf('ctx.project.capture?.();'));
 assert.doesNotMatch(restore,/index%10===9\)refreshData/);
 assert.match(read('panel-results.js'),/if\(ws\.historyLoading&&!status\.activeProjectRun\)return \[\];/);
 assert.doesNotMatch(read('panel-plots.js'),/正在后台加载历史数据/);
 assert.match(read('measurement-data.js'),/if\(capture!==false\)ctx\.project\?\.capture\?\.\(\);/);
 const closed=plugin.slice(plugin.indexOf("listen('dkds:project-closed'"),plugin.indexOf('// Journal recovery is data-only'));
 assert.match(closed,/if\(measurementRuntime\.hotUpdateHeld\(\)\|\|!recovery\|\|event\?\.detail\?\.saved\)return;/);
 assert.match(closed,/if\(!recoveryReady\)\{[\s\S]*activeRecovery\.controller\.abort\(\);\s*return;\s*\}/);
 assert.match(closed,/recoveryModule\.forgetProject\(recovery,recoveryStorage,current\)/);
 assert.doesNotMatch(plugin,/recovery\.clear\(\)/,'closing one project never wipes the records of another');
});
test('R-20261209-038: the programmed sweep is named after its terminal, never Xsweep',()=>{
 const m=load().get('model');
 assert.notEqual(m.XY_SIGNALS.plannedXVoltageV[0],'Xsweep');
 assert.match(read('plugin.js'),/const xyName=key=>key==='plannedXVoltageV'\?sweepName\('X'\)/);
 assert.match(read('panel-plots.js'),/late\.sweepName\('P'\)\+' = '/);
 const data=read('measurement-data.js');
 const body=data.slice(data.indexOf(' const SYMBOLS'),data.indexOf(' // R-20261201-013'));
 const name=new Function(body+';return columnName;')();
 // R-20261210-019: ASCII names with the accepted symbols (Vd, Id, Time); set values say "set".
 assert.equal(name('plannedXVoltageV','Xsweep V set',{sweepTerminals:{X:'G'}}),'Vg');
 assert.equal(name('plannedXVoltageV','Xsweep V set',{sweepTerminals:{X:'D'}}),'Vd');
 assert.equal(name('plannedPVoltageV','Psweep V set',{sweepTerminals:{X:'D',P:'G'}}),'Vg');
 assert.equal(name('xSegment','Xsweep Segment',{sweepTerminals:{X:'D'}}),'Xsweep Segment');
 // Older records take the terminal from their saved DC settings; Xsweep only when nothing is known.
 assert.equal(name('plannedXVoltageV','Xsweep V set',{settings:{dc:{terminals:{D:{role:'X'},G:{role:'P'}}}}}),'Vd');
 assert.equal(name('plannedXVoltageV','Xsweep V set',{}),'Xsweep V set');
 // R-20261210-023: what was set is the bare symbol; the same quantity read back is "real".
 for(const [key,symbol] of [['drainVoltageV','Vd real'],['drainCurrentA','Id'],['gateVoltageV','Vg real'],['gateCurrentA','Ig'],['timeS','Time'],['plannedGateVoltageV','Vg'],['plannedDrainCurrentA','Id']])
  assert.equal(name(key,'x',{}),symbol);
 // PMU pulse columns take the pulse terminal.
 assert.equal(name('pulseCurrentA','Ipulse',{settings:{kind:'pulse',timing:{terminal:'D'}}}),'Id');
 assert.equal(name('pulseVoltageV','Vpulse',{settings:{kind:'time',timing:{pmu:{terminal:'G'}}}}),'Vg real');
 // A current source sets Id: its reading is Id real, its voltage (not set) is Vd.
 const currentSource={settings:{dc:{terminals:{D:{role:'X',mode:'current'}}}}};
 assert.equal(name('drainCurrentA','x',currentSource),'Id real');
 assert.equal(name('drainVoltageV','x',currentSource),'Vd');
 assert.equal(name('plannedXCurrentA','x',currentSource),'Id');
 assert.equal(name('pulseVoltageV','Vpulse',{}),'Vpulse');
 assert.match(read('plugin.js'),/\?\(current\?'I':'V'\)\+terminal\.toLowerCase\(\):role\+'sweep';/);
 // No Chinese in the data: every column name in the field table is ASCII.
 const fields=data.slice(data.indexOf(' const FIELDS=['),data.indexOf(' const STATUS_ROLES'));
 for(const [,label] of fields.matchAll(/\['[A-Za-z]+','([^']*)'/g))assert.match(label,/^[\x20-\x7e]*$/,label);
 assert.equal(name('pulseResource','Pulse Channel',{}),'Pulse Channel');
});
test('R-20261209-039: records put in a plot get a plot type that actually draws points',()=>{
 const results=read('panel-results.js');
 assert.match(results,/function recordKind\(ref\)/);
 assert.match(results,/return xs\.length===1\|\|new Set\(xs\)\.size>1;/);
 assert.match(results,/const candidates=\[kind,\.\.\.own,/,'the current plot is tried first');
});
test('R-20261209-042/043: count and copy dialogs are comfortable; notices never sit on top or between segments',()=>{
 assert.match(read('panel-run.js'),/title:tr\('测试次数','Number of runs'\),message,size:'comfortable'/);
 assert.equal((read('panel-navigation.js').match(/size:'comfortable'/g)||[]).length,2);
 const editor=read('panel-editor.js');
 // R-20261212-006: one plan check card, appended below whatever the tab rendered.
 assert.ok(editor.indexOf('ws.parameters.appendChild(checkPanel)')>editor.indexOf("renderStrategyPanel(ws.parameters,p);"),'the plan check is below the parameters');
 assert.doesNotMatch(read('panel-dc.js'),/units\.note\.create\([^)]*variant:'warning'/);
 assert.doesNotMatch(read('panel-fields.js'),/variant:'warning',text:ws\.sweepIssue/);
});
// R-20261209-029: a fixed range and its compliance follow the smaller one, no error.
test('R-20261209-029: compliance and fixed range follow the smaller of the two',()=>{
 const plan=load().get('dkts-plan');
 assert.deepEqual(plan.fitCurrentRange(1e-3,1e-2),{rangeA:1e-3,complianceA:1e-3},'compliance above range drops to the range');
 assert.deepEqual(plan.fitCurrentRange(1e-3,5e-6),{rangeA:1e-5,complianceA:5e-6},'compliance far below range moves the range down');
 assert.deepEqual(plan.fitCurrentRange(1e-3,5e-4),{rangeA:1e-3,complianceA:5e-4},'a fitting pair stays');
});
test('R-20261209-006: compliance points are flagged only when the strategy asks for it',()=>{
 const modules=load(),m=modules.get('model');
 const strategy=m.validate(m.initial()).pages.find(row=>row.kind==='dc').dc.strategy;
 assert.equal(strategy.markCompliance,false);
 assert.match(read('panel-dc.js'),/tr\('限流点标记','Compliance flag'\)/);
 // R-20261209-014: a compliance mark never adds a voltage read that Outputs did not ask for.
 assert.match(read('kxci-measurement.js'),/if\(readVoltage\)\{/);
 assert.doesNotMatch(read('kxci-measurement.js'),/markCompliance===true&&readings/);
 assert.match(read('plugin.js'),/ps\?\.compliancePoints&&update\.markCompliance\?/);
});
test('SI range labels, a dedicated PMU channel row, shared pulse timing and an SMU bias role cell',()=>{
 const fields=read('panel-fields.js'),pulse=read('panel-pulse.js');
 assert.match(fields,/label:late\.formatSi\(value,unit\)/);
 assert.doesNotMatch(pulse,/String\(range\)\+' A'/);
 assert.doesNotMatch(read('panel-waveform.js'),/values\.currentRangeA\+' A/);
 assert.match(pulse,/dcPanel\(host,tr\('PMU 通道设置','PMU channel settings'\),'dkts-pulse-channel-panel'\)/);
 assert.match(pulse,/panel\(values.secondary\?'双通道脉冲设置'/);
 assert.match(pulse,/panel\('测量窗口','Measurement window'/);
 assert.match(pulse,/dcSelect\(modeFields,false,'condition',\[\{value:'condition',label:'Condition'\}\],null,\{key:'pulse-role-'\+logical/);
 const history=read('panel-history.js');
 assert.match(history,/\{key:'Record',values:picked\.flatMap\(\(row,i\)=>Array\(row\.table\.rowCount\)\.fill\(i\+1\)\)\}/);
});
test('R-20261210-020: step products land on zero, never float residue the 12-character KXCI format rejects',()=>{
 const modules=load(),m=modules.get('model'),r=modules.get('measurementRuntime'),k=modules.get('dkts-kxci-measurement');
 const slots=[1,2,3].map(channel=>({family:'SMU',channel,type:'SMU',physicalType:'SMU',physicalIdentityVerified:true,ratingsVerified:true,powerClass:'medium',preamplifier:false}));
 const hardware={inventory:{physicalModelsVerified:true,hardwareLimitsVerified:true,slots},capabilities:modules.get('dkts-capabilities')};
 for(const [preset,segs,direction,points] of [['point-by-point',[['0','2.3','0.1']],'bipolar',93],
  ['optimized',[['0','2.3','0.1'],['2.3','-2.3','-0.1'],['-2.3','0','0.1']],'forward',95]]){
  const page=m.validate(m.initial()).pages.find(row=>row.kind==='dc');
  Object.assign(page.dc,{preset});
  page.dc.terminals.D.segments=segs.map(([start,stop,step])=>({...page.dc.terminals.D.segments[0],method:'step',start,stop,step}));
  page.dc.strategy.direction=direction;
  const compiled=k.compileSweep(r.pageToBasicProgram(page,m),hardware);
  assert.equal(compiled.system?.count??compiled.totalPoints,points,preset);
  assert.doesNotMatch(JSON.stringify(compiled),/\d\.\d+e-1\d/,preset+' carries no 1e-16 residue');
 }
 assert.deepEqual(m.bipolarSegmentRows([{start:'0',stop:'2.3',step:'0.1'}]).map(row=>row.stop),['2.3','-2.3','0']);
});
test('R-20261210-020: a pulse record keeps and plots its set X whether or not V was read',()=>{
 const data=read('measurement-data.js');
 const body=data.slice(data.indexOf(' const SYMBOLS'),data.indexOf(' // R-20261201-013'));
 const name=new Function(body+';return columnName;')();
 assert.equal(name('plannedXVoltageV','Xsweep V set',{settings:{kind:'pulse',timing:{terminal:'D'}}}),'Vd');
 assert.equal(name('plannedPVoltageV','Psweep V set',{settings:{kind:'pulse',timing:{terminal:'D',secondary:{terminal:'G'}}}}),'Vg');
 assert.match(data,/if\(plannedX\)\{for\(const c of columns\)if\(c\.role==='x'\)c\.role='raw';plannedX\.role='x';\}/);
 assert.match(read('measurement-runtime.js'),/\['plannedXVoltageV','plannedPVoltageV','plannedPBaseV','plannedPPeakV'\]/);
 assert.match(read('plot-live.js'),/row\.resource\?row\.plannedXVoltageV\?\?row\.pulseVoltageV:row\.plannedDrainVoltageV\?\?row\.drainVoltageV/);
 // Saved records: a PMU table without its V column is still a pulse table, plotted against Vd set.
 const m=load().get('model');
 const columns=[{key:'point',role:'x',values:[1,2,3]},{key:'plannedXVoltageV',role:'raw',values:[0.1,0.2,0.3]},{key:'pulseCurrentA',role:'y',values:[1e-6,2e-6,3e-6]}];
 const store={columnMetadata:()=>columns.map(({key,role,values})=>({key,role,dtype:'float64',length:values.length})),
  readColumnRange:(id,key,span)=>({values:Float64Array.from(columns.find(c=>c.key===key).values.slice(span.start,span.start+span.limit))})};
 const curves=m.curvesFromArtifacts([{artifactId:'a',label:'r'}],store,{axis:'iv'});
 assert.deepEqual(Array.from(curves[0]?.points||[],p=>p.x),[0.1,0.2,0.3]);
});
test('R-20261210-021/023: numbers follow the reference file (%#.7g); a read voltage is Vd real',()=>{
 const m=load().get('model');
 assert.deepEqual(m.formatDataColumn([-3,-0.95,0.05,0,1.923858e-13,-8.429264e-14,3.368367e-07,NaN,null]),
  ['-3.000000','-0.9500000','0.05000000','0.000000','1.923858e-13','-8.429264e-14','3.368367e-07','','']);
 assert.deepEqual(m.formatDataColumn([1,2,3]),['1','2','3'],'whole-number columns stay integers');
 assert.deepEqual(m.formatDataColumn(['N','C']),['N','C']);
 assert.match(read('panel-results.js'),/model\.formatDataColumn\(/);
 assert.equal((read('panel-history.js').match(/model\.formatDataColumn\(/g)||[]).length,2,'both CSV exports');
 assert.equal(m.XY_SIGNALS.drainVoltageV[0],'Vd real');
 assert.equal(m.XY_SIGNALS.drainCurrentA[0],'Id');
});
// R-20261211-002.
test('R-20261211-002: terminal block is a Core display field; panel +/- is the row button; top bar is content-sized',()=>{
 const pulse=read('panel-pulse.js'),wave=read('panel-waveform.js'),dc=read('panel-dc.js'),shell=read('ui-shell.css');
 assert.match(pulse,/if\(ctx\.ui\.parts\.createDisplayField\)\{/);
 assert.match(pulse,/createDisplayField\(units,head,\{label:resourceText,className:'dkts-native-field dkts-dc-terminal-field'\}\)/);
 assert.match(wave,/ctx\.ui\.parts\.markRowButton\(button,kind\);/);
 assert.match(wave,/panel\('输入设置','Input settings',setup,portButton\)/);
 assert.match(read('panel-plan-check.js'),/if\(onHeader\)onHeader\(panel\.header\?\.actionHost\|\|panel\.header\?\.actions\);/);
 assert.ok((dc.match(/size:'content'/g)||[]).length>=8,'类型, Ref Node and Ref (V) are content-sized');
 assert.match(shell,/\.dkts-time-setup>\*\{display:grid;grid-row:span 2;grid-template-rows:subgrid;row-gap:0\}/);
 assert.match(shell,/\.dkts-dc-terminal-id:has\(>\.dkts-dc-terminal-head\)\{row-gap:8px\}/);
});

test('R-20261211-003: Core number fields, Outputs without the system keyboard, centred title-bar +/-, one-row bar lines', () => {
 const plugin=read('plugin.js'),fields=read('panel-fields.js'),dc=read('panel-dc.js'),shell=read('ui-shell.css');
 assert.match(plugin,/return editorField\(host,uiParts\.createNumericField\(units,host,\{\.\.\.spec,className,padHost:/);
 assert.match(fields,/const field=numberField\(host,\{label,value,attributes,disabled,onCommit:live\?undefined:save,/);
 assert.match(dc,/return numberField\(host,\{label,value,attributes,size,onInput,numbersOnly:false\}\);/);
 assert.match(dc,/if\(touchNumeric\)input\.inputMode='none';/,'Outputs is filled from the signal picker on touch');
 assert.match(read('panel-waveform.js'),/host\.classList\?\.add\?\.\('dkts-pmu-port-host'\);/);
 assert.match(shell,/\.dkts-pmu-port-host\{display:flex;align-items:center\}/);
 assert.match(shell,/\.dkts-editor-tabs>\.dkts-page-reference\{--dkds-look:no-line-top\}/);
 assert.match(shell,/\[data-dkts-dc-field="referenceV"\]\{\s*min-inline-size:calc\(2ch/);
});

test('R-20261212-006: unified template identity, single bottom plan check card, and preserved main usability layouts', () => {
 const m=load().get('model'),shell=read('ui-shell.css'),pageCss=read('ui-page.css');
 let s=m.validate(m.initial());
 for(const [kind,expectedParent] of [['pund','arb'],['pe-loop','arb'],['endurance','arb'],['prog-erase','arb'],['retention','time'],['dualgate-sync','dc']]){
  s=m.add(s,kind);
  const p=s.pages.at(-1);
  assert.equal(m.templateOf(p),kind);
  assert.equal(m.parentOf(p),expectedParent);
 }
 // New PMU presets open with a valid 10 mA default range when not overridden.
 assert.equal(s.pages.find(p=>p.template==='pund').timing.currentRangeA,'0.01');
 // Preserved main usability layout contracts:
 assert.match(shell,/\.dkts-endurance-pair\{[^}]*318px/,'endurance panels stay side-by-side on standard desktops');
 assert.match(shell,/\.dkts-retention-workspace\{\s*display:grid;grid-template-columns:minmax\(360px,1fr\) minmax\(0,1\.25fr\)/,'retention settings and preview stay side-by-side');
 // R-20261212-007: the nine schedule fields fill three rows of three, not five rows of two.
 assert.match(shell,/\.dkts-retention-workspace \.dkts-timing-panel>:dkds\(panel-body\)>\.dkts-timing-fields\{\s*grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
 // R-20261212-008 item 2: the terminals' mode and relation fields share one line when the card is wide enough.
 assert.match(shell,/\.dkts-time-relations\{display:flex;flex-wrap:wrap/,'terminal rows flow onto one line');
 assert.match(shell,/\.dkts-time-terminal\{\s*flex:1 1 280px;min-width:0;display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/,'each terminal keeps its two fields together');
 assert.match(read('panel-time.js'),/const repeat=dcPanel\(input,tr\('重复','Repeat'\)/,'time sweep keeps separate Repeat card beside Input settings');
 assert.match(read('panel-dc.js'),/key:'retention-type',path:'readType'/,'retention keeps scheduled/timeline Type selector');
 assert.match(read('plugin.js'),/preset:Object\.freeze\(\{minPx:136,maxPx:210,capAtParent:true\}\)/,'Type select keeps compact steady width');
 assert.match(read('plugin.js'),/fieldInlineSize\(field,control\.tagName==='SELECT'&&host\.closest\('\.dkts-page-reference \.dkts-dc-preset'\)\?'preset':'unbounded'\)/);
 assert.doesNotMatch(read('panel-pulse.js'),/mountParameterIssue\(/,'pulse/retention panels delegate issues to the single bottom card');
 assert.doesNotMatch(read('panel-time.js'),/mountParameterIssue\(/,'time panel delegates issues to the single bottom card');
 assert.doesNotMatch(read('panel-waveform.js'),/mountParameterIssue\(/,'waveform panel delegates issues to the single bottom card');
});

test('paired gate PMU Outputs shows both measured signals and uses honest linked quantity toggles',()=>{
 const modules=new Map(),window={DKDSPluginModules:{define:(_owner,name,value)=>modules.set(name,value)}};
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 const source=fs.readFileSync(path.join(__dirname,'../integrations/dkds-native/panel-dc.js'),'utf8');
 vm.runInNewContext(source,{window});
 const make=modules.get('dcPanel').linkedPulseOutputs,paired=make('g','b');
 const parse=text=>Array.from(paired.parse(text));
 assert.equal(paired.format(parse('Ig, Vg')),'Ig, Ib, Vg, Vb');
 assert.equal(paired.format(parse('Ib, Vb, Index')),'Ig, Ib, Vg, Vb, Index');
 assert.equal(paired.format(parse('Ig, Ib')),'Ig, Ib');
 assert.equal(paired.format(parse('Id, Vd')),'');
 assert.equal(paired.labels.I,'Ig / Ib');
 assert.equal(make('g','g'),null);
 const partner=modules.get('dcPanel').measuredPulsePartner;
 const p={terminal:'G',channel:'1'},b={terminal:'B',channel:'2'};
 const resolve=term=>({G:'PMU1-1',B:'PMU1-2',D:'SMU3'})[term.terminal]||'None';
 assert.equal(partner({...p,testMode:'sequence',arbPartner:b},resolve),'b');
 assert.equal(partner({...p,testMode:'sweep',secondary:b},resolve),'b');
 assert.equal(paired.format(parse('Ig, Vg')),'Ig, Ib, Vg, Vb');
 assert.equal(partner({...p,testMode:'sweep',secondary:{...b,role:'condition'}},resolve),null);
 assert.equal(partner({...p,testMode:'sweep',secondary:{terminal:'D'}},resolve),null);
 assert.equal(partner({...p,testMode:'sweep',secondary:{terminal:'G'}},resolve),null);
 for(const bad of ['PMU1-1','PMU2-2','None'])
  assert.equal(partner({...p,testMode:'sweep',secondary:b},term=>term.terminal==='G'?'PMU1-1':bad),null);
 // UI catalog follows the same order as the compile plan's count/read
 // channels. The configured condition drives PMU2 but skipRead suppresses it.
 const k=require('../integrations/dkds-native/kxci-measurement.js');
 const h=require('../integrations/dkds-native/hardware-capabilities.js');
 const hardware={inventory:{physicalModelsVerified:true,hardwareLimitsVerified:true,
  slots:[{family:'PMU',channel:1,type:'PMURPM',rpmCount:2,rpmChannels:[1,2],physicalIdentityVerified:true,ratingsVerified:true}]},capabilities:h};
 const base={testMode:'sweep',rangeV:'10',loadOhms:'1000000',sweep:'amplitude',fixedV:'0',
  start:'0.1',stop:'0.3',step:'0.1',widthUs:'1',periodUs:'5',riseUs:'0.1',fallUs:'0.1',
  delayUs:'0',holdUs:'0',baseDelayUs:'0',windowStartUs:'0.2',windowTimeUs:'0.6',pulseCount:'2',
  mode:'spot',rateHz:'10000000',currentRangeA:'0.00001'};
 const summary={points:3,pulseCount:2,rateHz:10000000,rangeV:10,peakV:.3,windowS:6e-7,loadOhms:1000000};
 const realResolve=term=>({G:'PMU1-1',D:'PMU1-2',B:'SMU3'})[term.terminal]||'None';
 const compile=condition=>{
  const settings={...base,...p};
  const second={...base,...b,terminal:'D',...(condition?{role:'condition',start:'0',stop:'0',step:'0'}:{})};
  const pulse=k.compilePulsePair({executionMode:'pulse',settings,summary,resource:'PMU1-1',wiringConfirmed:true,
   secondary:{settings:second,summary:condition?{...summary,points:1,peakV:0}:summary,resource:'PMU1-2',wiringConfirmed:true}},hardware).pulse;
  return {pulse,settings:{...settings,secondary:second}};
 };
 const both=compile(false);
 assert.deepEqual(both.pulse.reads.slice(1),both.pulse.channels.map(c=>c.countQuery));
 const output=make('g',partner(both.settings,realResolve));
 assert.equal(output.format(Array.from(output.parse('Ig, Vd, Index'))),'Ig, Id, Vg, Vd, Index');
 const rows=both.pulse.channels.map(c=>k.parsePulseBlock('0.2,1E-9,0,0',c,0)[0]);
 assert.equal(rows[0].gateCurrentA,1e-9);
 assert.equal(rows[1].drainVoltageV,.2);
 assert.ok(rows.every(row=>row.bodyVoltageV===undefined&&row.bodyCurrentA===undefined));
 assert.ok(both.pulse.channels.every(channel=>channel.resource.startsWith('PMU')));
 const condition=compile(true);
 assert.equal(condition.pulse.channels[1].skipRead,true);
 assert.deepEqual(condition.pulse.reads.slice(1),[condition.pulse.channels[0].countQuery]);
 assert.equal(partner(condition.settings,realResolve),null);
});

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
 return new Function(body+';return {segmentStepFor,nextSweepSegment};')();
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
 assert.match(dc,/row\.segments\.push\(nextSweepSegment\(segment\)\)/);
 assert.match(dc,/focusParameter\(key\+'\.segments\.'\+\(row\.segments\.length-1\)\+'\.stop'\)/);
 assert.equal((pulse.match(/nextSweepSegment\(/g)||[]).length,2,'Pulse and SMU pulse segments use the same rule');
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
 assert.match(dc,/label:tr\('双向扫描','Dual sweep'\)/);
 assert.doesNotMatch(dc,/tr\('扫描方向','Sweep direction'\)/);
 assert.match(dc,/tr\('继续（默认）','Continue \(default\)'\)/);
 assert.match(dc,/tr\('测量量程','Meas\. range'\)/);
 assert.match(dc,/function rangeLimitHint\(/);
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

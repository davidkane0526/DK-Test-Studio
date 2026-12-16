// R-20261209-001: current retention opts in to continuing at compliance.
// R-20261216-008: saved native time profiles retain the earlier stop behavior.
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),path=require('path'),vm=require('vm');
const dir=path.join(__dirname,'../integrations/dkds-native');
function load(){
 const modules=new Map(),window={DKDSPluginModules:{define:(o,n,a)=>modules.set(n,a),require:(_owner,name)=>modules.get(name)}};
 for(const n of ['hardware-capabilities.js','measurement-plan.js','model.js','measurement-runtime.js','kxci-measurement.js'])
  vm.runInNewContext(fs.readFileSync(path.join(dir,n),'utf8'),{window});
 return modules;
}
const smu=channel=>({family:'SMU',channel,type:'SMU',physicalType:'SMU',physicalIdentityVerified:true,ratingsVerified:true,powerClass:'medium',preamplifier:false});
test('saved fixed and list plans preserve EC 1; current retention retains EC 0',()=>{
 const a=load(),m=a.get('model'),r=a.get('measurementRuntime'),k=a.get('dkts-kxci-measurement');
 const hardware={inventory:{physicalModelsVerified:true,hardwareLimitsVerified:true,slots:[smu(1),smu(2)]},capabilities:a.get('dkts-capabilities')};
 const page=m.add(m.validate(m.initial()),'time').pages.find(p=>p.kind==='time');
 page.timing.mode='native-fixed';
 const fixed=r.pageToBasicProgram(page,m);
 assert.equal(fixed.stopOnCompliance,true);
 const c=k.compileSweep(fixed,hardware);
 assert.equal(c.stopOnCompliance,true);
 assert.ok(c.system.setup.includes('EC 1'));
 page.timing.mode='native-list';
 assert.equal(r.pageToBasicProgram(page,m).stopOnCompliance,true);
 const project=m.add(m.initial(),'retention');
 const retention=r.pageToSweepProgram(project.pages.find(row=>row.id===project.activeId),m);
 assert.equal(retention.stopOnCompliance,false);
});
test('AI edit status uses panel names, not program paths',()=>{
 const src=fs.readFileSync(path.join(dir,'ai-workflow.js'),'utf8');
 const label=new Function(src.slice(src.indexOf(' const EDIT_WORDS'),src.indexOf(' function normalizeRefs'))+';return editLabel;')();
 const page={terminals:[{logical:'D'},{logical:'G'}]};
 assert.equal(label(page,'dc.terminals.D.limitI'),'D 限流 I');
 assert.equal(label(page,'terminals.1.compliance'),'G 限流');
 assert.equal(label(page,'timing.segments.0.bias.D'),'第 1 段 D 偏置');
 assert.equal(label(page,'dc.strategy.onLimit'),'策略 超限处理');
 assert.match(src,/editLabel\(page,path\)\)\.join/);
});

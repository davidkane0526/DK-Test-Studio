'use strict';
// R-20261211-011: dual-gate templates. G is the top gate, B (body) the bottom gate.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
function load(){
 const modules=new Map(),window={DKDSPluginModules:{define:(o,n,a)=>modules.set(n,a),require:(_o,n)=>modules.get(n)}};
 for(const n of ['hardware-capabilities.js','measurement-plan.js','model.js','measurement-runtime.js','kxci-measurement.js'])
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../integrations/dkds-native',n),'utf8'),{window,console});
 return {m:modules.get('model'),r:modules.get('measurementRuntime'),k:modules.get('dkts-kxci-measurement'),cap:modules.get('dkts-capabilities')};
}
const slot=c=>({family:'SMU',channel:c,type:'SMU',physicalType:'SMU',physicalIdentityVerified:true,ratingsVerified:true,powerClass:'medium',preamplifier:false});
const hardware=(cap,n=3)=>({inventory:{physicalModelsVerified:true,hardwareLimitsVerified:true,slots:Array.from({length:n},(_,i)=>slot(i+1))},capabilities:cap});
const roles=p=>JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(p.dc.terminals).map(([k,v])=>[k,v.role]))));

test('dual-gate transfer: top gate swept, bottom gate stepped on its own SMU',()=>{
 const {m,r,k,cap}=load();
 const s=m.add(m.validate(m.initial()),'dualgate'),p=s.pages.at(-1);
 assert.equal(p.kind,'dc');assert.equal(p.name,'双栅转移');
 assert.equal(s.portMapping.B,'SMU3');assert.equal(p.dc.bodyResource,'SMU3');
 assert.deepEqual(roles(p),{D:'CONDITION',G:'X',S:'CONDITION',B:'P'});
 assert.equal(p.dc.terminals.G.limitI,'1e-6');assert.equal(p.dc.terminals.B.limitI,'1e-6');
 assert.equal(p.dc.outputs,'Id, Ig, Ib');
 assert.equal(s.ui.scopedGraphs[p.id].kinds[0],'transfer');
 const setup=k.compileSweep(r.pageToBasicProgram(p,m),hardware(cap)).system.setup;
 assert.ok(setup.includes('VR1,-2,2,0.05,0.000001'));
 assert.ok(setup.includes('VP -10,5,5,0.000001'));
 assert.ok(setup.includes('VC1,0.1,0.01'));
 assert.ok(setup.includes("LI 'I1','I2','I3'"));
});

test('dual-gate sync: bottom gate follows the top gate through VAR1 ratio',()=>{
 const {m,r,k,cap}=load();
 const p=m.add(m.validate(m.initial()),'dualgate-sync').pages.at(-1);
 assert.deepEqual(roles(p),{D:'CONDITION',G:'X',S:'CONDITION',B:'CONDITION'});
 assert.equal(p.dc.terminals.B.segments[0].method,'generator');
 const setup=k.compileSweep(r.pageToBasicProgram(p,m),hardware(cap)).system.setup;
 for(const cmd of ["CH3,'V3','I3',1,4",'RT 1,3','FS 0,3','CM 0.000001,3'])assert.ok(setup.includes(cmd),cmd);
});

test('an existing body SMU is kept, a taken SMU is skipped, and editPage converts to dual gate',()=>{
 const {m}=load();
 let s=m.editDcBody(m.validate(m.initial()),'SMU4');
 s=m.add(s,'dualgate');assert.equal(s.portMapping.B,'SMU4');
 s=m.validate(m.initial());
 s=m.editPage(s,{kind:'dualgate-sync'});
 const p=s.pages.find(x=>x.id===s.activeId);
 assert.equal(p.kind,'dc');assert.equal(p.name,'双栅同步');assert.equal(p.dc.terminals.B.segments[0].method,'generator');
 const legacy=m.validate(m.initial());legacy.pages[0].kind='dualgate';delete legacy.pages[0].dc;
 assert.equal(m.validate(legacy).pages[0].kind,'dc');
});

test('without a third SMU the plan check names the missing resource',()=>{
 const {m,r,k,cap}=load();
 const p=m.add(m.validate(m.initial()),'dualgate').pages.at(-1);
 assert.throws(()=>k.compileSweep(r.pageToBasicProgram(p,m),hardware(cap,2)),/SMU3/);
});

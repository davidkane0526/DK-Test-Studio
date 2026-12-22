'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=path.join(__dirname,'../integrations/dkds-native');
const modules=new Map(),window={DKDSPluginModules:{define:(_,n,v)=>modules.set(n,v),require:(_,n)=>modules.get(n)}};
for(const file of ['hardware-capabilities.js','measurement-plan.js','model.js','panel-mixed-timeline.js']){
 const dir=file==='panel-mixed-timeline.js'?source:(process.env.DKTS_MIXED_MODEL_ROOT||source);
 vm.runInNewContext(fs.readFileSync(path.join(dir,file),'utf8'),{window,console});
}
const model=modules.get('model'),panel=modules.get('mixedTimelinePanel');
const coreGeometry=process.env.DKTS_LAYOUT_CONTRACT?require(process.env.DKTS_LAYOUT_CONTRACT).ACCEPTED_LAYOUT_GEOMETRY_VALUES:null;
function unitFixture(template,section='sweep'){
 let state=model.add(model.initial(),template),host,commits=0,validation=null;
 const active=()=>state.pages.find(p=>p.id===state.activeId);
 const specs=[];
 const node=(parent,spec)=>{
  const n={spec,children:[],attrs:{},setAttribute(key,val){this.attrs[key]=val;}};
  if(spec.geometry&&coreGeometry)for(const [k,v] of Object.entries(spec.geometry)){
   const css=k.replace(/[A-Z]/g,ch=>'-'+ch.toLowerCase());
   assert.ok(coreGeometry[css]?.includes(v),css+':'+v);
  }
  parent?.children.push(n);specs.push(n);return n;
 };
 const units={layout:{create:node},action:{create:node},note:{create:node}};
 const ws={editorSection:section},app={model,units,timingDrafts:new Map(),hardware:{},
  measurementRuntime:{drainFixedCurrentRanges:()=>[],corunTopologyConfirmed:()=>false},
  controls4200:{rowActions:node,label:key=>key,pmuLoad(){},pmuVoltageRangeOptions:()=>[],pmuCurrentRangeOptions:()=>[]}};
 const tree=()=>{
  specs.length=0;host=node(null,{id:'host'});
  assert.equal(app.renderMixedTiming(host,active()),true);
 };
 const late={tr:(_,en)=>en,state:()=>state,active,render:tree,dcPanel:(parent,label)=>node(parent,{label}),
  rangeChoices:()=>({choices:[{value:'auto'},{value:'0.00001'}]}),
  scalarField:(parent,label,value,onCommit,disabled,attributes)=>node(parent,{label,value,onCommit,...attributes}),
  fsproField:(parent,spec)=>node(parent,spec),
  dcSelect:(parent,label,value,options,onChange,config)=>node(parent,{label,value,options,onChange,...config}),
  commitTransaction:fn=>{try{state=fn();commits++;validation=null;}catch(error){validation=error;}tree();},
  timingTablePager(){},pulsePort:(_,p)=>({resource:p.terminal==='B'?'PMU1-2':'PMU1-1'}),
  renderArbTiming:(parent,p,timing,write,dcPanel,ts,config)=>{assert.equal(config.previewOnly,true);node(parent,{label:'Shared PMU preview'});}};
 panel.attach({app,late,ws});tree();
 return {pick:(key,value)=>specs.find(n=>n.spec[key]===value)?.spec,
  headers:()=>specs.filter(n=>n.attrs.role==='columnheader').map(n=>n.children[0].spec.text),
  active,ws,tree,validation:()=>validation,commits:()=>commits,snapshot:()=>JSON.stringify(state)};
}
test('three saved engines render one five-column Unit authoring table and do not persist opening',()=>{
 for(const [kind,anchor] of [['pmu-smu-hybrid','after-group'],['pmu-smu-interleave','after-point'],['pmu-smu-corun','during']]){
  const f=unitFixture(kind),before=f.snapshot();
  assert.deepEqual(f.headers(),['Start / phase','Duration (µs)','G · PMU1-1 (V)','B · PMU1-2 (V)','Acquisition window (µs)']);
  assert.equal(f.pick('key','mixed-read-anchor').value,anchor);
  f.ws.editorSection='target';f.tree();
  f.ws.editorSection='strategy';f.tree();
  assert.equal(f.commits(),0);assert.equal(f.snapshot(),before);
 }
});
test('Unit controls stage exactly once and write an unchanged route on valid Apply',()=>{
 const f=unitFixture(model.MIXED_TIMELINE_KIND.id),before=f.snapshot();
 f.pick('label','Wait after verified PMU completion (ms)').onCommit('17');
 assert.equal(f.snapshot(),before);
 f.pick('id','dkts-mixed-apply').onInvoke();
 assert.equal(f.commits(),1);assert.equal(model.mixedTimelineView(f.active()).read.offsetMs,'17');
 assert.equal(model.templateOf(f.active()),'pmu-smu-hybrid');
});
test('switching to during without fixed D range leaves old plan and saved rows intact',()=>{
 const f=unitFixture(model.MIXED_TIMELINE_KIND.id),before=f.snapshot();
 f.pick('key','mixed-read-anchor').onChange('during');
 f.pick('id','dkts-mixed-apply').onInvoke();
 assert.match(String(f.validation()),/固定/);
 assert.equal(f.snapshot(),before);assert.equal(f.commits(),0);
 f.pick('id','dkts-mixed-discard').onInvoke();
 assert.equal(f.pick('key','mixed-read-anchor').value,'after-group');
});
test('one duration updates both real PMU segment plans without editing their levels',()=>{
 const f=unitFixture(model.MIXED_TIMELINE_KIND.id);
 const old=f.active().timing;
 const values=(config)=>JSON.parse(JSON.stringify(config.arb.blocks[0].segments.map(row=>[row.startV,row.stopV])));
 const before=[values(old),values(old.arbPartner)];
 const first=f.pick('aria-label','Segment 1 · Duration (µs)');
 assert.ok(first);const next=String(Number(first.value)*2);
 first.onCommit(next);
 assert.equal(f.commits(),0);
 f.pick('id','dkts-mixed-apply').onInvoke();
 assert.equal(f.commits(),1,String(f.validation()));
 const saved=f.active().timing;
 assert.equal(saved.arb.blocks[0].segments[0].durationUs,next);
 assert.equal(saved.arbPartner.arb.blocks[0].segments[0].durationUs,next);
 assert.deepEqual([values(saved),values(saved.arbPartner)],before);
});

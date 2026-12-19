'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const modules=new Map(),window={DKDSPluginModules:{define:(_,id,value)=>modules.set(id,value),require:(_,id)=>modules.get(id)}};
for(const file of ['hardware-capabilities','kxci-protocol','identity-core','model'])
 vm.runInNewContext(fs.readFileSync(require.resolve('../integrations/dkds-native/'+file+'.js'),'utf8'),{window,console,atob,btoa},{filename:file});
const m=modules.get('model'),plain=value=>JSON.parse(JSON.stringify(value));
test('noncontiguous selection preserves source order; foreign/stale/unchanged drop is inert',()=>{
 const order=['a','b','c','d','e','f'];
 assert.deepEqual(plain(m.orderedBlock(order,['d','b'],'e',true)),['a','c','e','b','d','f']);
 assert.deepEqual(plain(m.orderedBlock(order,['b','d'],'a',false)),['b','d','a','c','e','f']);
 assert.deepEqual(plain(m.orderedBlock(order,['e'],'b',false)),['a','e','b','c','d','f']);
 for(const [ids,target,after] of [[['b'],'c',false],[['b','d'],'b',true],[['gone','d'],'a',true],[['b'],'gone',false],[[],'a',true]])
  assert.equal(m.orderedBlock(order,ids,target,after),order);
});
test('three project levels reorder only an owner’s slots and preserve measurements, active pointers and loops',()=>{
 let state=m.validate(m.initial());
 state=m.add(state,'transfer');state=m.addRoutine(state);state=m.addDevice(state);state=m.addRoutine(state,state.devices[0].id);
 const sig=x=>JSON.stringify(x),original=plain(state),routine=state.routines[0],dev=state.devices[0],steps=state.pages.filter(r=>r.routineId===routine.id);
 // Interleave foreign siblings to catch grouping-and-concatenation implementations.
 const foreign=state.pages.find(r=>r.routineId!==routine.id);state.pages=state.pages.filter(r=>r!==foreign);state.pages.splice(1,0,foreign);
 for(const [kind,key,parent,match] of [['page','pages',routine.id,p=>p.routineId===routine.id],['routine','routines',dev.id,r=>r.deviceId===dev.id],['device','devices',null,()=>true]]){
  const before=m.validate(state),members=before[key].filter(match),ordered=members.map(r=>r.id).reverse(),wanted=members.slice().reverse();
  const expected=plain(before);expected[key]=before[key].map(obj=>match(obj)?wanted.shift():obj);
  const changed=m.reorderSiblings(before,kind,parent,ordered);
  assert.deepEqual(plain(changed),plain(expected));assert.deepEqual(plain(m.validate(changed)),plain(expected));
  assert.equal(changed.activeId,original.activeId);assert.equal(changed.activeRoutineId,original.activeRoutineId);assert.equal(changed.activeDeviceId,original.activeDeviceId);
  assert.equal(sig(m.reorderSiblings(changed,kind,parent,members.map(r=>r.id))),sig(before));
  assert.throws(()=>m.reorderSiblings(before,kind,parent,[...ordered,'missing']));
  assert.throws(()=>m.reorderSiblings(before,kind,parent,[ordered[0],...ordered.slice(0,-1)]));
 }
 assert.ok(steps.length>=2);
});
test('tree checks busy/selection guards again at commit and never reparents across types',()=>{
 vm.runInNewContext(fs.readFileSync(require.resolve('../integrations/dkds-native/panel-ordering.js'),'utf8'),{window});
 let live=m.validate(m.initial()),binding,writes=0;const run={running:false},ws={projectSurface:{isCollapsed:()=>false}};
 const unitNode=()=>({setAttribute(){},parentElement:null});
 const app={model:m,units:{layout:{create:unitNode}},measurementRuntime:{status:()=>({run})}};
 modules.get('orderingPanel').attach({ctx:{ui:{interactions:{sortable:(_root,spec)=>{binding=spec;return {dispose(){}};}}}},
  app,ws,late:{tr:a=>a,state:()=>live,saveProject:s=>{writes++;live=s;}}});
 const [one,two]=live.pages,routine=live.routines[0],nodes=[];
 for(const [item,kind,parent] of [[one,'page',routine.id],[two,'page',routine.id],[routine,'routine',routine.deviceId]]){
  const node=unitNode();nodes.push(node);app.registerOrderRow(node,item,kind,parent,node,null,true);
 }
 app.bindTreeOrder({querySelectorAll:()=>nodes});
 const move={ids:['page:'+one.id],targetId:'page:'+two.id,after:true};
 run.running=true;assert.equal(binding.canMove(),false);binding.onMove(move);run.running=false;
 for(const name of ['runConfirmationPending','executionDialogOpen','instrumentBusy','routineSettings']){
  ws[name]=true;assert.equal(binding.canMove(),false);binding.onMove(move);ws[name]=false;
 }
 binding.onMove({...move,targetId:'routine:'+routine.id});assert.equal(writes,0);
 assert.equal(binding.canMove(),true);const before=plain(live);binding.onMove(move);assert.equal(writes,1);
 const expected=before.pages.slice().reverse();assert.deepEqual(plain(live),{...before,pages:expected});
});
test('tree uses the existing primary row and focus target without allocating a handle or stealing actions',()=>{
 vm.runInNewContext(fs.readFileSync(require.resolve('../integrations/dkds-native/panel-ordering.js'),'utf8'),{window});
 let spec;
 const app={model:m,units:{layout:{create:()=>assert.fail('sorting must not add a focusable or visual element')}},
  measurementRuntime:{status:()=>({run:{running:false}})}};
 const ctx={ui:{interactions:{sortable:(_root,binding)=>{spec=binding;return {dispose(){}};}}}};
 modules.get('orderingPanel').attach({ctx,app,ws:{},late:{tr:a=>a,state:()=>m.initial()}});
 const el=()=>({attrs:new Map(),setAttribute(key,val){this.attrs.set(key,val);}});
 const row=el(),primary=el(),lone=el(),lonePrimary=el();
 app.registerOrderRow(row,{id:'r2',name:'测试流程 2'},'routine','device1',{},primary,true);
 app.registerOrderRow(lone,{id:'only',name:'测试流程 1'},'routine','device2',{},lonePrimary,false);
 app.bindTreeOrder({querySelectorAll:()=>[row,lone]});
 const [item,isolated]=spec.items(),hit=(control,source=item)=>spec.canStart({target:{closest:()=>control}},source);
 assert.equal(spec.rowSurface,true);assert.equal(item.focusElement,primary);
 assert.ok(row.attrs.has('data-sort-surface')&&primary.attrs.has('data-sort-surface'));
 assert.equal(primary.attrs.get('aria-keyshortcuts'),'Alt+ArrowUp Alt+ArrowDown');
 assert.equal(primary.attrs.has('tabindex'),false);assert.equal(lone.attrs.has('data-sort-surface'),false);
 assert.equal(hit(null),true);assert.equal(hit(primary),true);assert.equal(hit(el()),false);assert.equal(hit(lonePrimary,isolated),false);
});

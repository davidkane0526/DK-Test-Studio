'use strict';
// Shared project mapping: real model and panel callbacks; no instrument or data I/O.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'../integrations/dkds-native'),mods=new Map();
const window={DKDSPluginModules:{define:(_id,key,value)=>mods.set(key,value),require:(_id,key)=>mods.get(key)}};
for(const file of ['hardware-capabilities','kxci-protocol','model','panel-editor'])
 vm.runInNewContext(fs.readFileSync(path.join(root,file+'.js'),'utf8'),{window},{filename:file});
const model=mods.get('model'),panel=mods.get('editorPanel'),plain=value=>value===undefined?undefined:JSON.parse(JSON.stringify(value));
const inventory=['None','GNDU','SMU1','SMU2','SMU3','SMU4','PMU1-1','PMU1-2'];
const map=state=>plain(state.portMapping),remap=(state,role,port,available=inventory)=>model.remapProjectPort(state,role,port,available);
function assertShared(state){for(const p of state.pages){for(const t of p.terminals)assert.equal(t.resource,state.portMapping[t.logical]);const assigned=p.terminals.filter(t=>t.resource!=='None').map(t=>t.resource);assert.equal(new Set(assigned).size,assigned.length);}}
test('select occupied gate SMU directly at drain: one atomic swap across saved pages, logical settings intact',()=>{
 const old=model.validate(model.add(model.initial(),'transfer')),before=JSON.stringify(old),next=remap(old,'D','SMU2');
 assert.deepEqual(map(next),{S:'GNDU',D:'SMU2',G:'SMU1',B:'None'});
 assert.equal(JSON.stringify(old),before);assertShared(next);
 for(const [i,p] of next.pages.entries()){
  assert.deepEqual(plain(p.dc),plain(old.pages[i].dc));
  for(const t of p.terminals){const was=old.pages[i].terminals.find(row=>row.logical===t.logical);assert.deepEqual(plain({...t,resource:was.resource}),plain(was));}
 }
});
test('source, gate and body all support swapping; DC body alternate settings follow the physical role',()=>{
 let state=remap(model.initial(),'B','SMU3');state=remap(state,'S','SMU3');
 assert.equal(state.portMapping.S,'SMU3');assert.equal(state.portMapping.B,'GNDU');assertShared(state);
 for(const p of state.pages)if(p.dc)assert.equal(p.dc.bodyResource,'GNDU');
 state=remap(state,'G','SMU1');assert.equal(state.portMapping.G,'SMU1');assert.equal(state.portMapping.D,'SMU2');assertShared(state);
});
test('displaced logical terminal becomes unassigned if old port is None or not detected; a displaced body takes a PMU port too',()=>{
 let state=remap(model.initial(),'D','None');state=remap(state,'D','SMU2');
 assert.equal(state.portMapping.G,'None');assert.equal(state.portMapping.D,'SMU2');assertShared(state);
 state=remap(model.initial(),'D','SMU2',['None','GNDU','SMU2','SMU3']);
 assert.equal(state.portMapping.G,'None');assertShared(state);
 state=remap(model.initial(),'B','SMU3');state=remap(state,'D','PMU1-1');state=remap(state,'D','SMU3');
 assert.equal(state.portMapping.B,'PMU1-1');assert.equal(state.portMapping.D,'SMU3');
 for(const p of state.pages)if(p.dc)assert.equal(p.dc.bodyResource,'None');
 assert.equal(model.validate(state).portMapping.B,'PMU1-1');assertShared(state);
});
test('invalid, absent, and incompatible targets reject without mutating the project; None may be shared',()=>{
 const old=model.initial(),before=JSON.stringify(old);
 for(const [role,port] of [['bad','SMU1'],['D','BAD'],['D','SMU9'],['B','PMU2-1']])assert.throws(()=>remap(old,role,port));
 assert.equal(JSON.stringify(old),before);
 const next=remap(remap(old,'D','None'),'G','None');assert.equal(next.portMapping.B,'None');assertShared(next);
});
function fixture(initial=model.initial()){
 let current=model.validate(initial),owner={id:'tab-a',projectId:'p-a'},saves=0,renders=0;
 const status={connection:{inventory:null},run:{running:false},closing:false,saving:false,shutdownUnknown:false};
 let held=false;const statuses=[],fields=new Map(),actions=new Map(),ws={projectControls:{},workspace:{}},calls=[];
 const node=()=>({attrs:{},setAttribute(k,v){this.attrs[k]=v;},removeAttribute(k){delete this.attrs[k];},addEventListener(){}});
 const app={model,units:{layout:{create:node,apply(){}},action:{create(_host,spec){actions.set(spec.id,spec.onInvoke);return {element:node()};}}},
  logicalNames:{S:'Source',D:'Drain',G:'Gate',B:'Body'},measurementRuntime:{status:()=>status,hotUpdateHeld:()=>held},
  selectionFit(){},fieldInlineSize(){},actionPresentation(){},popoverWithBody(_host,spec){return {element:node(),body:node(),close(){spec.onClose?.();}}}};
 const late={tr:(_zh,en)=>en,t:v=>v,state:()=>model.validate(current),persist:next=>{current=next;saves++;},
  render:()=>{renders++;},renderTerminalBadge(){},popoverShouldSkip:()=>false,popoverOpened(){},popoverClosed(){},
  fsproField(_host,spec){const control=node();control.value=spec.value;for(const [k,v] of Object.entries(spec.attributes||{}))control.setAttribute(k,v);
   const role=spec.attributes['aria-label'].match(/\(([SDGB])\)/)[1];fields.set(role,{control,spec});return {control};}};
 const ctx={status:{set:v=>statuses.push(v)},project:{current:()=>owner},ui:{activities:{add(){}},parts:{fitOrFold(){}},dom:{on:()=>()=>{}}}};
 panel.attach({ctx,app,late,ws});
 const render=()=>app.renderSharedPorts(current);render();
 const choose=(role,value)=>{const f=fields.get(role);f.control.value=value;f.spec.onChange({target:f.control});};
 return {render,choose,fields,actions,status,statuses,ws,get current(){return current;},get saves(){return saves;},get renders(){return renders;},set held(v){held=v;},set owner(v){owner=v;}};
}
test('actual desktop port callback includes occupied option and saves swap once; red fallback remains directly selectable',()=>{
 const f=fixture();assert.ok(f.fields.get('D').spec.options.some(o=>o.value==='SMU2'));
 f.choose('D','SMU2');assert.equal(f.saves,1);assert.equal(f.current.portMapping.G,'SMU1');f.render();
 f.choose('D','None');f.render();f.choose('D','SMU1');f.render();
 assert.equal(f.current.portMapping.G,'None');assert.equal(f.fields.get('G').control.attrs['aria-invalid'],'true');assert.ok(f.statuses.some(s=>s.includes('Gate')));
 assert.ok(f.fields.get('G').spec.options.some(o=>o.value==='SMU3'));f.choose('G','SMU3');f.render();
 assert.equal(f.fields.get('G').control.attrs['aria-invalid'],undefined);
});
test('actual desktop blocks active runs, pending confirmation and hot lease; never saves or mutates',()=>{
 const f=fixture(),before=JSON.stringify(f.current);f.status.run.running=true;f.choose('D','SMU2');
 f.status.run.running=false;f.ws.runConfirmationPending=true;f.choose('D','SMU2');
 f.ws.runConfirmationPending=false;f.held=true;f.choose('D','SMU2');
 assert.equal(f.saves,0);assert.equal(JSON.stringify(f.current),before);assert.equal(f.renders,3);
});
test('mobile draft immediately updates both selectors; apply once; pending run or changed owner blocks stale draft',()=>{
 const f=fixture();f.actions.get('mobile-port-map')();f.choose('D','SMU2');
 assert.equal(f.fields.get('D').control.value,'SMU2');assert.equal(f.fields.get('G').control.value,'SMU1');assert.equal(f.saves,0);
 f.actions.get('apply-port-map')();assert.equal(f.saves,1);assert.equal(f.current.portMapping.D,'SMU2');
 f.render();f.actions.get('mobile-port-map')();f.choose('D','SMU1');f.status.run.running=true;
 f.actions.get('apply-port-map')();assert.equal(f.saves,1);f.status.run.running=false;f.owner={id:'tab-b',projectId:'p-b'};
 f.actions.get('apply-port-map')();assert.equal(f.saves,1);
});
test('mobile invalid exchange red marker follows the displaced field immediately without committing',()=>{
 const old=remap(model.initial(),'D','None'),f=fixture(old);
 f.actions.get('mobile-port-map')();f.choose('D','SMU2');
 assert.equal(f.fields.get('G').control.value,'None');assert.equal(f.fields.get('G').control.attrs['aria-invalid'],'true');assert.equal(f.saves,0);
 f.actions.get('apply-port-map')();assert.equal(f.saves,1);f.render();
 assert.equal(f.fields.get('G').control.attrs['aria-invalid'],'true');
});
test('R-20261223-005: S, D, G and B offer the same ports on every test page, PMU channels included',()=>{
 for(const kind of ['dc','time','pulse']){
  const f=fixture(kind==='dc'?model.initial():model.add(model.initial(),kind)),list=role=>plain(f.fields.get(role).spec.options.map(o=>o.value));
  for(const role of ['S','D','G'])assert.deepEqual(list('B'),list(role),kind+' '+role);
  assert.ok(['PMU1-1','PMU1-2'].every(port=>list('B').includes(port)),kind);
  f.choose('B','PMU1-2');assert.equal(f.saves,1);assert.equal(f.current.portMapping.B,'PMU1-2');assertShared(f.current);
 }
});
test('R-20261223-005: a DC sweep with its body on a PMU channel is reported, never run with B left out',()=>{
 const state=remap(model.initial(),'B','PMU1-2'),page=state.pages.find(p=>p.kind==='dc');
 assert.deepEqual(plain(model.dcBodyIssue(page)),{field:'port.B',port:'PMU1-2'});
 const smu=remap(state,'B','SMU3');assert.equal(model.dcBodyIssue(smu.pages.find(p=>p.kind==='dc')),null);
 const read=name=>fs.readFileSync(path.join(root,name+'.js'),'utf8');
 assert.match(read('measurement-runtime'),/const body=model\.dcBodyIssue\(page\);\s+if\(body\)throw Error/);
 assert.match(read('panel-plan-check'),/const body=model\.dcBodyIssue\(page\);\s+if\(body\)throw Object\.assign/);
});

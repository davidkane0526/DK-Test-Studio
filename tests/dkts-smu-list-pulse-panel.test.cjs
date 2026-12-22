'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.resolve(__dirname,'../integrations/dkds-native');
function fixture({template='smu-list-pulse',section='sweep',engine='native-list',unmapped=false,detected=null,validUpdate=true,real=null}={}){
 let attach,offline;
 const ctx={console,window:{DKDSPluginModules:{define(_id,name,mod){if(name==='timePanel')attach=mod.attach;else offline=mod;}}}};
 vm.runInNewContext(fs.readFileSync(path.join(root,'panel-time.js'),'utf8'),ctx);
 vm.runInNewContext(fs.readFileSync(path.join(root,'offline-parameters.js'),'utf8'),ctx);
 const node=()=>({attributes:{},children:[],style:{setProperty(){}},setAttribute(key,value){this.attributes[key]=value;},removeAttribute(key){delete this.attributes[key];}});
 const calls={selects:[],fields:[],inputs:[],notes:[],actions:[],actionSlots:[],layouts:[],updates:[],plots:[],redraw:0};
 const timing=real?json(real.state.pages.at(-1).timing):{mode:'smu-timed',listEngine:engine,listMaster:'G',listFollowers:['B','D'],listDelayMs:'100',cycles:'1',
  integrationS:'',integrationPreset:'instrument',sampleStepS:'0.1',biasRelations:{},
  voltageLimitsV:{G:'10',B:'10',D:'10',S:'10'},sourceModes:{G:'voltage',B:'current',D:'voltage',S:'voltage'},
  events:[{terminal:'G',quantity:'Current',startS:'0',intervalS:'0',averageS:'0',points:'1'}],
  segments:[
   {durationS:'1',bias:{G:'-1',B:'0',D:'0',S:'0'},currentBias:{G:'0',B:'-2e-6',D:'0',S:'0'}},
   {durationS:'1',bias:{G:'0',B:'0',D:'0',S:'0'},currentBias:{G:'0',B:'0',D:'0',S:'0'}},
  ]};
 const terminals=[{logical:'G',resource:'SMU1'},{logical:'B',resource:unmapped?'None':'SMU2'},
  {logical:'D',resource:'SMU3'},{logical:'S',resource:'GNDU'}];
 const p=real?real.state.pages.at(-1):{id:'page',kind:'time',template,variables:[],terminals,timing};
 let saved=real?.state;
 const ws={editorSection:section,editorPlan:{id:p.id,draft:{settings:timing,listPulse:template==='smu-list-pulse'}}};
 const model=real?.model||{SMU_TIMED_MODE:'smu-timed',TIME_PMU_MODE:'pmu',SMU_INTEGRATION_PLC:{instrument:1},
  KINDS:[{id:template}],templateOf:p=>p.template,initial:()=>({}),add:()=>({pages:[p]}),
  smuListPulseSelection:t=>({master:t.listMaster,followers:t.listFollowers}),
  isLegacyNativeTime:()=>false,resolveTimeBias:t=>t,smuTimedContext:()=>({}),timeGrid:()=>null,
  timedSummary:()=>null,timePreviewGrid:()=>null,timeGroundNodes:()=>['GND']};
 const units={layout:{create(parent,spec){const child=node();child.spec=spec;calls.layouts.push(child);parent?.children?.push(child);return child;}},note:{create(_p,{text}){calls.notes.push(text);return node();}}};
 const app={model,units,timeDrafts:new Map(),
  ...(detected?{measurementRuntime:{status:()=>({connection:{phase:'connected',inventory:{slots:detected.map(channel=>({family:'SMU',channel}))}}})}}:{}),logicalNames:{G:'Gate',B:'Body',D:'Drain',S:'Source'},
  controls4200:{LABELS:{cycles:['循环次数','Cycles']},rowActions(line,o){calls.actionSlots.push(line);calls.actions.push(o);}},
  fieldColumnLabels(){},planSummary:node};
 const late={tr:(zh,en)=>en,t:v=>v,isSmu:term=>/^SMU/.test(term.resource),dcLayout:node,dcPanel:node,
  scalarField(_p,label,value,change,_x,attributes){calls.fields.push({label,value,change,path:attributes['data-dkts-parameter-path'],aria:attributes['aria-label']});return {label:node()};},
  dcSelect(_p,label,value,options,change,opts){calls.selects.push({label,value,change,opts,options});return {label:node()};},
  dcInput(_p,label,value,change,opts){calls.inputs.push({label,value,change,opts});return {control:{value}};},
  emptyPlanPlot:()=>({curves:[],rows:[],markers:[]}),createPlanPlot(_host,_p,_name,x,y,data){calls.plots.push({x,y,data});return {requestRender(){}};},
  updateEditorPlan:path=>{calls.updates.push(path);
   if(real){try{saved=model.editTiming(saved,timing);return true;}catch(error){calls.modelIssue=error;return false;}}
   return validUpdate;},redrawDc:()=>calls.redraw++,timeHelp(){},renderSamplingField(){},
  timingTableHeader(){},timingTablePager(){},reciprocal(){},refreshParameterIssue(){}};
 attach({ctx:{status:{set(value){calls.status=value;}}},app,late,ws});
 return {app,model,p,timing,calls,offline,render:()=>app.renderTime(node(),p),mode:()=>app.renderTimeMode(node(),timing),saved:()=>saved};
}
const json=v=>JSON.parse(JSON.stringify(v));
test('native multi-SMU Unit editor shows only mapped selected SMUs, common settling and uncalibrated edge note',()=>{
 const f=fixture();f.render();f.mode();
 const master=f.calls.selects.find(e=>e.opts.path==='listMaster');
 assert.deepEqual(json(master.options.map(e=>e.value)),['G','B','D']);
 assert.ok(f.calls.notes.some(e=>e.includes('edge skew is uncalibrated')));
 assert.ok(f.calls.fields.some(e=>e.path==='listDelayMs'));
 assert.ok(!f.calls.fields.some(e=>/durationS|listPoints|segments.*\.S$/.test(e.path)));
 assert.deepEqual(json(f.calls.selects.find(e=>e.opts.key==='smu-list-pulse-type').options.map(o=>o.value)),['native-list','timed']);
 assert.equal(f.calls.plots[0].x,'List step index');
 assert.equal(f.calls.plots[0].data().markers.length,0);
 const negative=f.calls.fields.find(e=>e.path==='segments.0.currentBias.B');negative.change('-3e-6');
 assert.equal(f.timing.segments[0].currentBias.B,'-3e-6');assert.equal(f.timing.segments[1].currentBias.B,'0');
});
test('pulse and return add/remove atomically; channel swap keeps same members and removed bank is zero',()=>{
 const f=fixture();f.render();
 f.calls.actions[0].onAdd();assert.equal(f.timing.segments.length,4);
 assert.deepEqual(f.calls.updates,['segments']);assert.notEqual(f.timing.segments[0].bias,f.timing.segments[2].bias);
 f.calls.actions.length=0;f.render();f.calls.actions[1].onRemove();
 assert.equal(f.timing.segments.length,2);
 f.calls.selects.find(e=>e.opts.path==='listMaster').change('B');
 assert.equal(f.timing.listMaster,'B');assert.deepEqual(json(f.timing.listFollowers),['G','D']);
 f.calls.selects.length=0;f.render();
 f.calls.selects.find(e=>e.opts.path==='listFollowers.1').change('');
 assert.deepEqual(json(f.timing.listFollowers),['G']);
 assert.equal(f.timing.segments[0].bias.D,'0');
 assert.ok(f.timing.events.every(e=>['B','G'].includes(e.terminal)));
});
test('unmapped follower can be repaired with actual mapped SMU, and target only accepts selected signals',()=>{
 const f=fixture({unmapped:true});f.render();
 assert.ok(f.calls.notes.some(e=>e.includes('Map the selected master and followers')));
 const first=f.calls.selects.find(e=>e.opts.path==='listFollowers.0');
 assert.deepEqual(json(first.options.map(o=>o.value)),['','D']);
 first.change('D');assert.deepEqual(json(f.timing.listFollowers),['D']);
 const target=fixture({section:'target'});target.render();
 assert.deepEqual(json(target.calls.selects[0].options.map(o=>o.value)),['G','B','D']);
 target.calls.selects[0].change('S');assert.equal(target.timing.events[0].terminal,'G');
});
test('ordinary SMU time page still renders and offers its original mode editor; explicitly timed list is distinct',()=>{
 const ordinary=fixture({template:'time'});ordinary.render();ordinary.mode();
 assert.ok(ordinary.calls.selects.some(e=>e.opts.path==='mode'));
 assert.ok(ordinary.calls.fields.some(e=>e.path==='segments.0.durationS'));
 assert.ok(!ordinary.calls.fields.some(e=>e.path==='listDelayMs'));
 const timed=fixture({engine:'timed'});timed.render();
 assert.ok(timed.calls.fields.some(e=>e.path==='segments.0.durationS'));
 assert.ok(!timed.calls.fields.some(e=>e.path==='listDelayMs'));
 assert.ok(timed.calls.notes.some(e=>e.includes('not hardware synchronized')));
});

test('offline parameter projection exposes only allowed scoped scalar fields, not partial membership or row structure',()=>{
 const f=fixture();
 const keys=new Map(f.offline.fields(f.model,f.p).map(e=>[e.path,e]));
 assert.equal(keys.get('timing.listDelayMs').unit,'ms');
 assert.match(keys.get('timing.listDelayMs').rule,/Not a physical pulse width/);
 assert.equal(keys.get('timing.segments.0.currentBias.B').inputValue,-2e-6);
 for(const path of ['timing.segments.0.durationS','timing.listMaster','timing.listFollowers.length','timing.segments.length','timing.segments.0.bias.S'])
  assert.equal(keys.has(path),false);
});

test('online list exposes only project mappings present in the detected SMU inventory',()=>{
 const f=fixture({detected:[1,3]});f.render();
 assert.deepEqual(json(f.calls.selects.find(row=>row.opts.path==='listMaster').options.map(row=>row.value)),['G','D']);
 assert.ok(!f.calls.fields.some(e=>e.path==='segments.0.currentBias.B'));
 assert.ok(f.calls.notes.some(e=>e.includes('distinct SMUs')));
});

test('only deliberate engine changes alter the list mode; invalid timed draft preserves values and visibly requires repair',()=>{
 const f=fixture({validUpdate:false});f.mode();
 const change=f.calls.selects.find(e=>e.opts.path==='listEngine').change;
 f.timing.segments[0].durationS='0.0001';const before=json(f.timing);
 change('other');assert.equal(f.timing.listEngine,'native-list');
 change('timed');
 assert.deepEqual(json(f.timing),{...before,listEngine:'timed'});
 assert.match(f.calls.status,/Fix the plan issues/);
 f.render();assert.ok(f.calls.fields.some(e=>e.path==='segments.0.durationS'&&e.value==='0.0001'));
 assert.ok(!f.calls.fields.some(e=>e.path==='listDelayMs'));
 change('native-list');assert.deepEqual(json(f.timing),before);
 assert.deepEqual(f.calls.updates,['listEngine','listEngine']);
});

function actualModel(){
 const modules=new Map(),window={DKDSPluginModules:{define:(_o,n,a)=>modules.set(n,a),require:(_o,n)=>modules.get(n)}};
 for(const name of ['hardware-capabilities','measurement-plan','model'])
  vm.runInNewContext(fs.readFileSync(path.join(root,name+'.js'),'utf8'),{window,console});
 return modules.get('model');
}
const liveModel=actualModel();
test('Unit selector commits through actual model as a native/timed round trip, invalid timing does not persist',{skip:!liveModel.KINDS.some(k=>k.id==='smu-list-pulse')},()=>{
 let s=liveModel.add(liveModel.initial(),'smu-list-pulse');
 s=liveModel.edit(s,'G',{resource:'SMU2'});s=liveModel.edit(s,'B',{resource:'SMU3'});
 const before=s.pages.at(-1),segments=json(before.timing.segments);
 segments[0].bias.G='-0.25';segments[0].durationS='0.701';segments[1].durationS='0.903';
 s=liveModel.editTiming(s,{segments,listDelayMs:'125'});
 const f=fixture({real:{model:liveModel,state:s}});f.mode();
 const choose=f.calls.selects.find(e=>e.opts.path==='listEngine').change;
 choose('timed');
 let persisted=f.saved().pages.at(-1).timing;
 assert.equal(persisted.listEngine,'timed',String(f.calls.modelIssue?.message||''));
 assert.equal(persisted.listDelayMs,'125');
 assert.deepEqual(json(persisted.segments),segments);
 choose('native-list');persisted=f.saved().pages.at(-1).timing;
 assert.equal(persisted.listEngine,'native-list');
 assert.deepEqual(json(persisted.segments),segments);
 f.timing.segments[0].durationS='0.0001';choose('timed');
 assert.equal(f.saved().pages.at(-1).timing.listEngine,'native-list');
 assert.equal(f.timing.listEngine,'timed');assert.match(f.calls.status,/Fix the plan issues/);
});

 test('list Unit table shares exact column identities and widths, accessible fields and a reserved action slot',()=>{
 const f=fixture();f.render();
 const parent=f.calls.layouts.find(row=>row.attributes['data-dkts-timing-scroll']==='smu-list');
 const table=f.calls.layouts.find(row=>row.attributes['data-dkts-timing-table']==='smu-list');
 assert.equal(parent.children[0],table);
 assert.equal(table.attributes.role,'table');
 assert.deepEqual(Array.from(table.children,row=>row.attributes['data-dkts-timing-row']),['header','data','data']);
 for(const row of table.children){
  assert.equal(row.spec.widthPolicy.items,table.children[0].spec.widthPolicy.items);
  assert.deepEqual(Array.from(row.children,c=>c.attributes['data-dkts-timing-col']),['phase','G','B','D','actions']);
 }
 assert.deepEqual(f.calls.actionSlots,[table.children[2].children.at(-1)]);
 assert.ok(f.calls.fields.filter(x=>x.path.startsWith('segments.')).every(x=>x.label===false&&x.aria));
 });

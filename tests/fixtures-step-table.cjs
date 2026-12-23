'use strict';
// Mounts the two timing-table tests on the real model and the real table drawing. Only the Core units are stand-ins.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {checkLayout}=require('./fixtures-layout-contract.cjs');
const dir=path.join(__dirname,'../integrations/dkds-native');
function load(){
 const modules=new Map(),window={DKDSPluginModules:{define:(_,n,v)=>modules.set(n,v),require:(_,n)=>modules.get(n)},getComputedStyle:()=>({getPropertyValue:()=>''})};
 for(const file of ['hardware-capabilities','measurement-plan','model','measurement-runtime','kxci-measurement','offline-parameters','panel-preview','panel-dc','panel-mixed-timeline','panel-time'])
  vm.runInNewContext(fs.readFileSync(path.join(dir,file+'.js'),'utf8'),{window,console,globalThis:{}});
 return modules;
}
const modules=load(),model=modules.get('model'),runtime=modules.get('measurementRuntime');
const plain=value=>JSON.parse(JSON.stringify(value));
function mount(template,{ports={},section='sweep',change,slots=null}={}){
 let state=model.add(model.initial(),template);
 for(const role of Object.keys(ports))state=model.edit(state,role,{resource:'None'});
 for(const [role,resource] of Object.entries(ports))state=model.edit(state,role,{resource});
 if(change){const next=plain(state);change(next);state=model.validate(next);}
 const active=()=>state.pages.find(p=>p.id===state.activeId);
 let specs=[],draws=0,saves=0,status='',plot=null,popover=null,confirmed=false;
 const node=(parent,spec={})=>{
  const n={spec,children:[],attrs:{},parent,style:{setProperty(){}},classList:{add(){},contains:()=>false},
   events:{},addEventListener(type,fn){(n.events[type]??=[]).push(fn);},fire(type,event={}){for(const fn of n.events[type]||[])fn({target:n,...event});},
   setAttribute(key,value){n.attrs[key]=String(value);},removeAttribute(key){delete n.attrs[key];},
   querySelector:()=>null,replaceChildren(){const drop=x=>{x.children.forEach(drop);specs=specs.filter(y=>y!==x);};n.children.forEach(drop);n.children=[];}};
  n.textContent=spec.text;n.value=spec.value;n.element=n;n.control=n;n.label=n;
  parent?.children.push(n);specs.push(n);return n;
 };
 const units={layout:{create:(parent,spec)=>{checkLayout(spec);return node(parent,spec);},apply(){}},note:{create:node},
  action:{create:(parent,spec)=>({element:node(parent,spec)})}};
 const root=node(null,{id:'root'});
 const ws={editorSection:section,editorOpen:true,editorRegion:root,parameters:{scrollTop:0}};
 const app={popoverWithBody:(_host,spec)=>{const body=node(null,{id:'popover'});popover={spec,body,close(){popover=null;spec.onClose?.();}};return popover;},actionPresentation:action=>action,
  model,units,ws,timingDrafts:new Map(),timeDrafts:new Map(),logicalNames:{},ICON_SPACER:'',state:()=>state,
  measurementRuntimeModule:runtime,planMessage:error=>String(error.message),
  measurementRuntime:{pulseSweepPlan:(_page,settings)=>({settings}),drainFixedCurrentRanges:()=>[],corunTopologyConfirmed:()=>confirmed,confirmCorunTopology(){confirmed=true;},clearCorunTopology(){confirmed=false;},
   status:()=>({connection:slots?{phase:'connected',inventory:{slots:slots.map(channel=>({family:'SMU',channel}))}}:{phase:'idle'}})},
  controls4200:{label:key=>key,rowActions:(parent,spec)=>node(parent,spec),pmuLoad(){},pmuVoltageRangeOptions:()=>[],pmuCurrentRangeOptions:()=>[]}};
 const save=value=>{state=value;saves++;};
 function render(){
  draws++;specs=[];root.children=[];
  const page=active(),host=node(root,{id:'host'});
  if(page.kind==='time'){
   ws.editorPlan={id:page.id,draft:app.timeDraft(page)};
   app.renderTime(host,page);
  }else{
   ws.editorPlan={id:page.id,draft:{settings:plain(page.timing)}};
   assert.equal(app.renderMixedTiming(host,page),true);
  }
 }
 const late=new Proxy({tr:(zh)=>zh,t:v=>v,state:()=>state,active,render,dcLayout:parent=>node(parent),
  dcPanel:(parent,title)=>node(parent,{title}),isSmu:term=>/^SMU/.test(term.resource),
  scalarField:(parent,label,value,onCommit,_d,attributes,_r,live)=>node(parent,{label,value,onCommit,live,path:attributes?.['data-dkts-parameter-path'],aria:attributes?.['aria-label']}),
  fsproField:(parent,spec)=>{const n=node(parent,{...spec,path:spec.attributes?.['data-dkts-parameter-path']});if(spec.onInput)n.addEventListener('input',spec.onInput);return n;},
  dcInput:(parent,label,value,onCommit,config)=>node(parent,{label,value,onCommit,...config,path:config?.path}),
  dcSelect:(parent,label,value,options,onChange,config)=>node(parent,{label,value,options,onChange,...config}),
  commitTransaction:fn=>{try{save(model.validate(fn()));}catch(error){status=String(error.message);}render();},saveProject:save,refreshParameterIssue(){},
  updateEditorPlan:()=>{try{save(model.editTiming(state,ws.editorPlan.draft.settings));return true;}catch(error){status=String(error.message);return false;}},
  redrawDc:render,rangeChoices:()=>({choices:[]}),
  pulsePort:(page,config)=>page.terminals.find(row=>row.logical===config.terminal)||{resource:'None'}},
  {get:(target,key)=>key in target?target[key]:(...args)=>app[key](...args)});
 const ctx={status:{set:text=>{status=text;}},ui:{parts:{}}};
 modules.get('previewPanel').attach({ctx,app,late,ws});
 app.terminalColor=key=>key;
 // The plot needs a browser; the table test only reads the planned data.
 app.emptyPlanPlot=()=>({curves:[],markers:[],rows:[]});
 app.createPlanPlot=(parent,page,title,x,y,getData)=>{plot=getData;return {requestRender(){plot=getData;}};};
 modules.get('dcPanel').attach({ctx,app,late,ws});
 modules.get('mixedTimelinePanel').attach({ctx,app,late,ws});
 const paint=app.terminalColor;modules.get('timePanel').attach({ctx,app,late,ws});app.terminalColor=paint;
 render();
 const find=(key,value)=>specs.find(n=>n.spec[key]===value)?.spec;
 // The signal list of one step, used as a person does: click the field, then the choices.
 const reading=path=>{
  const input=specs.find(n=>n.spec.path===path);if(!input)return null;
  return {value:()=>input.value,placeholder:input.spec.attributes.placeholder,name:input.spec.attributes['aria-label'],
   options:()=>{popover?.close();input.fire('click');return popover.body.children[0].children.map(n=>[n.spec.label,n.attrs['aria-pressed']]);},
   title:()=>popover?.spec.title,
   pick:name=>{popover?.close();input.fire('click');popover.body.children[0].children.find(n=>n.spec.label===name).spec.onInvoke();},
   type:text=>{input.value=text;input.fire('input');input.fire('blur');}};
 };
 return {model,runtime,find,reading,controls:()=>{specs.length=0;app.renderParameterControls(node(root,{id:'head'}),active());return ws.parameterOutputs?.spec;},active,ws,render,plan:()=>plot(),status:()=>status,saves:()=>saves,draws:()=>draws,snapshot:()=>JSON.stringify(state),
  cell:path=>find('path',path),button:id=>find('id',id),
  cardOf:path=>{let n=specs.find(x=>x.spec.path===path||x.spec.key===path);while(n&&!n.spec.title)n=n.parent;return n?.spec.title;},
  headers:()=>specs.filter(n=>n.attrs.role==='columnheader').map(n=>[n.attrs['data-dkts-timing-col'],n.children[0]?.textContent]),
  column:key=>specs.filter(n=>n.attrs.role==='cell'&&n.attrs['data-dkts-timing-col']===key).map(n=>n.children[0]?.textContent),
  texts:()=>specs.map(n=>n.textContent).filter(Boolean),warnings:()=>specs.filter(n=>n.spec.variant==='warning').map(n=>n.textContent),
  selects:()=>specs.filter(n=>n.spec.options).map(n=>n.spec),layouts:()=>specs.map(n=>n.spec),
  section:value=>{ws.editorSection=value;render();}};
}
module.exports={mount,model,runtime,modules,plain};

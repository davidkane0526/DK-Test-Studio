'use strict';
// Mandatory full-plugin event route. Only the acquisition status is synthetic: use the
// real plugin listener/registration, source selection, editor, plot Unit and getCurves.
const assert=require('node:assert/strict');
function observe(ctx){
 const modules=ctx.modules,requireModule=modules.require.bind(modules),tap={};
 modules.require=(name)=>{
  const mod=requireModule(name);
  if(name==='panelContext')return {...mod,create(...args){const r=mod.create(...args);tap.ui=r;return r;}};
  if(name==='measurementRuntime')return {...mod,createRuntime(context,options){
   const r=mod.createRuntime(context,options),status=()=>({...r.status(),...tap.state});
   tap.notify=(event,details)=>options.onChange({event,...status(),...details});return {...r,status};
  }};
  return mod;
 };
 return tap;
}
function replay(tap,{record,ctx,artifacts}){
 const {app,ws}=tap.ui,data=ctx.data.artifacts,s=app.model.add(app.model.initial(),'pulse'),p=s.pages.at(-1),run='offline-host-run';
 const stale='xy|gateVoltageV|drainCurrentA',manual='xy|plannedXVoltageV|pulseCurrentA';
 s.ui.scopedGraphs[p.id]={count:2,kinds:[stale,'it','vt','raw'],sources:['','','','']};ws.plotScope='page';app.persist(s);
 const actual=()=>record.plots.findLast(v=>v.source==='dkts-native-frame-1').getCurves();
 assert.equal(ws.frameKinds[0],'iv');app.saveGraphSetting(0,'kind',manual);
 tap.state={activeProjectRun:true,runId:run,run:{...app.measurementRuntime.status().run,running:true,state:'running',liveRows:[]}};
 ws.runPageId=p.id;tap.notify('measurement-started');app.openRunResults(p,run);
 const originals={meta:data.columnMetadata,read:data.readColumnRange},ids=['offline-plot:a','offline-plot:b'],cols={pulseVoltageV:[-1,0,1],pulseCurrentA:[-2,0,2]};
 data.columnMetadata=id=>ids.includes(id)?Object.keys(cols).map(key=>({key,length:3})):originals.meta(id);
 data.readColumnRange=(id,k,range)=>ids.includes(id)?{values:cols[k].slice(range.start,range.start+range.limit)}:originals.read(id,k,range);
 const publish=(i)=>{
  const id=ids[i];artifacts.push({artifactId:id,name:'OFFLINE MODEL FIXTURE',assignments:['com.dkts.keithley-4200'],meta:{metadata:{synthetic:true,
   acquisition:{runId:run+'-PMU1-'+(i+1)},dktsScope:{pageId:p.id,routineId:p.routineId,pageKind:'pulse'},dktsRun:{runState:'completed'}}}});
  record.eventHandlers.get('data:artifacts-changed')({type:'add'});
 };
 try{
  tap.state={...tap.state,saving:true,run:{...tap.state.run,running:false,state:'completed'}};
  publish(0);assert.equal(actual().length,0,'the first published PMU table cannot stand in for the group');
  tap.state.saving=false;
  tap.notify('measurement-finished',{rows:6,publicationDeferred:true});assert.equal(actual().length,0);
  tap.notify('measurement-data-restored',{rows:6,published:{artifacts:ids.map(artifactId=>({artifactId}))}});
  assert.equal(actual().length,0,'the terminal receipt is not evidence the last table is hydrated');
  publish(1);assert.equal(ws.frameKinds[0],'iv','only stored X is usable; do not require a history click');
  assert.deepEqual(Array.from(actual(),curve=>[curve.artifactId,Array.from(curve.points,p=>p.x)]),ids.map(id=>[id,[-1,0,1]]));
 }finally{data.columnMetadata=originals.meta;data.readColumnRange=originals.read;tap.state=null;}
}
module.exports={observe,replay};

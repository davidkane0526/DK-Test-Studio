'use strict';
// Isolated host fixture. The model, result selection, and mounted plot callbacks are real plugin code.
const fs=require('node:fs'),path=require('node:path');
function load(read=file=>fs.readFileSync(path.join(__dirname,'../../integrations/dkds-native',file),'utf8')){
 const modules={},window={DKDSPluginModules:{define(_id,name,value){modules[name]=value;}}};
 for(const file of ['model.js','panel-results.js','panel-plots.js'])new Function('window',read(file))(window);
 return modules;
}
function cacheHarness(resultsPanel,model,n){
 const x=Float64Array.from({length:n},(_,i)=>i+0.25);
 const y=Float64Array.from({length:n},(_,i)=>(i%2?-1:1)*(i+1)*1e-9);
 const h={revision:1},api={model},cols=[{key:'drainVoltageV',role:'x',length:n},{key:'drainCurrentA',role:'y',length:n}];
 const ctx={data:{artifacts:{artifactRevision:()=>h.revision,columnMetadata:()=>cols,
  readColumnRange:(_id,col,{start,limit})=>({values:(col===cols[0].key?x:y).slice(start,start+limit)})}}};
 resultsPanel.attach({ctx,app:api,late:{isTargetPlot:()=>false,sources:()=>[],acquisition:()=>({})},ws:{frameTables:[],plots:[]}});
 h.api=api;h.read=id=>api.curves('iv',[{artifactId:id,name:id,meta:{}}]);return h;
}
function axesHarness(plotsPanel,model,kind,curves,{follow=false,plan=null}={}){
 const ws={framePlotHosts:[{clientWidth:200,clientHeight:200}],plots:[],frameKinds:[kind],foregroundRun:follow?{id:'active'}:null};
 const node=()=>({hidden:false,textContent:'',setAttribute(){},removeAttribute(){}});
 const api={model:{...model,dcXRange:()=>plan},units:{layout:{create:()=>node()},note:{create:()=>node()},meter:{create:()=>({element:node(),setValue(){}})},scientificPlot:{create:(_host,spec)=>({spec})}},targetPlotKeys:[],
  measurementRuntime:{status:()=>({activeProjectRun:false,run:{}})}};
 const tr=(_zh,en)=>en;
 const late={tr,xyName:key=>model.XY_SIGNALS[key][0],xyTitle:key=>model.XY_SIGNALS[key][0]+' ('+model.XY_SIGNALS[key][1]+')',
  isTargetPlot:()=>false,frameSources:()=>[{}],curves:()=>curves,followsRun:()=>follow,state:()=>({}),runInScope:()=>true,active:()=>({})};
 plotsPanel.attach({ctx:{ui:{settings:{define:()=>({get:()=>''})}}},app:api,late,ws});
 return {view:api.createFramePlot(0)};
}
module.exports={load,cacheHarness,axesHarness};

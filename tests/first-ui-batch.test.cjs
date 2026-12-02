'use strict';
// R-20261202-008
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const dir=path.resolve(__dirname,'../integrations/dkds-native');
const read=file=>fs.readFileSync(path.join(dir,file),'utf8');
function loadModel(){
 const modules=new Map(),window={DKDSPluginModules:{define:(o,n,a)=>modules.set(n,a),require:(o,n)=>modules.get(n)}};
 for(const file of ['hardware-capabilities.js','kxci-protocol.js','identity-core.js','measurement-plan.js','kxci-measurement.js','model.js'])
  vm.runInNewContext(read(file),{window,console,setTimeout,clearTimeout},{filename:file});
 return [...modules.values()].find(value=>value?.parseXyKind);
}
test('plot windows accept only known X and Y columns',()=>{
 const model=loadModel();
 assert.deepEqual(JSON.parse(JSON.stringify(model.parseXyKind('xy|gateVoltageV|drainCurrentA,gateCurrentA'))),
  {x:'gateVoltageV',y:['drainCurrentA','gateCurrentA']});
 for(const bad of ['xy|gateVoltageV|','xy|nope|drainCurrentA','xy|timeS|timeS','xy|timeS|drainCurrentA,drainCurrentA','xy|timeS|drainCurrentA|x','xy|constructor|timeS'])
  assert.equal(model.isPlotKind(bad),false,bad);
 assert.equal(model.isPlotKind('iv'),true);
});
test('custom axes plot the measured columns without changing them',()=>{
 const model=loadModel(),values={gateVoltageV:[0,1,2],gateCurrentA:[1e-12,2e-12,3e-12],drainCurrentA:[1,2,3]};
 const store={columnMetadata:()=>Object.entries(values).map(([key,v])=>({key,name:key,length:v.length})),
  readColumnRange:(id,key,{start,limit})=>({values:values[key].slice(start,start+limit)})};
 const curves=model.curvesFromArtifacts([{artifactId:'a'}],store,{axis:'xy|gateVoltageV|gateCurrentA'});
 assert.equal(curves.length,1);
 const text=JSON.stringify(curves[0]);
 assert.match(text,/3e-12/);assert.doesNotMatch(text,/"y":3[,}]/);
 assert.equal(model.curvesFromArtifacts([{artifactId:'a'}],store,{axis:'xy|timeS|gateCurrentA'}).length,0);
});
test('demo data stays in the local preview tool',()=>{
 const demo=fs.readFileSync(path.resolve(__dirname,'../tools/dev-preview-demo.js'),'utf8');
 assert.match(demo,/get\('demo'\)==='0'\)return/);
 assert.match(demo,/演示 · /);
 for(const file of fs.readdirSync(dir).filter(name=>/\.(js|json)$/.test(name)))
  assert.doesNotMatch(read(file),/dev-preview-demo|DKTSDemoReady/,file);
});
test('collapsed test menu keeps its own icon and has no separate plots button',()=>{
 assert.doesNotMatch(require('./workbench-source.cjs').workbenchSource(),/rail-plots/);
});
test('history exports and column filters are wired to real records only',()=>{
 const source=require('./workbench-source.cjs').workbenchSource();
 assert.match(source,/attachHistoryMenu/);assert.match(source,/导出数据和数据图/);
 assert.match(source,/filterHistory/);assert.match(source,/dkts-history-column-/);
});

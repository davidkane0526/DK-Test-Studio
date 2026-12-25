'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const p=require('../integrations/dkds-native/kxci-protocol.js'),k=require('../integrations/dkds-native/kxci-measurement.js');
const inventory={"physicalModelsVerified":true,"hardwareLimitsVerified":true,"slots":[{"family":"SMU","channel":2,"slot":1,"physicalIdentityVerified":true,"ratingsVerified":true,"physicalSerialNo":"s2"},{"family":"SMU","channel":3,"slot":2,"physicalIdentityVerified":true,"ratingsVerified":true,"physicalSerialNo":"s3"},{"family":"PMU","channel":1,"slot":3,"rpmChannels":[1,2],"physicalIdentityVerified":true,"ratingsVerified":true,"physicalSerialNo":"p1"}],"remoteModuleInfoRecords":[{"name":"RPM1-1","slotNo":3,"serialNo":"r1"},{"name":"RPM1-2","slotNo":3,"serialNo":"r2"}]},links=[{"pmu":"PMU1-1","smu":"SMU2"},{"pmu":"PMU1-2","smu":"SMU3"}],base={"plan":{"loops":1,"xSweep":{"terminal":"drain","repeats":1,"delayMs":0,"segments":[{"startV":0,"stopV":0.1,"stepV":0.1,"points":2,"rangeA":"auto","delayMs":0}]},"pSweep":null,"fixedVoltages":{"gate":0},"portSettings":{"drain":{"rangeMode":"auto","complianceA":0.001},"gate":{"rangeMode":"auto","complianceA":0.001}}},"channels":{"drain":2,"gate":3},"active":["drain","gate"]};
test('dual RPM wiring binds to actual module identities',()=>{const profile=p.confirmTopology(inventory,'mock',links);assert.deepEqual(p.portCatalog(inventory).map(x=>x.id),['SMU2','SMU3','PMU1-1','PMU1-2']);assert.equal(p.planSmURoutes(inventory,'mock',profile,['SMU3'])[0].pulseChannel,2);assert.throws(()=>p.planSmURoutes(inventory,'other',profile,['SMU2']),/确认 RPM/);assert.throws(()=>p.confirmTopology(inventory,'mock',[links[0],{...links[1],smu:'SMU2'}]),/重复/);});
test('PMU busy prevents any hardware switching',async()=>{const profile=p.confirmTopology(inventory,'mock',links),program=k.compileSystemPlan(base,{rpmRoutes:p.planSmURoutes(inventory,'mock',profile,['SMU2','SMU3'])},inventory),commands=[];const result=await k.executeSystemTask(program,{command:async c=>{commands.push(c);return c===':PMU:TEST:STATUS?'?'1':'0'},wait:async()=>{},cancelled:()=>false,onBatch:()=>{},onPreview:()=>{}});assert.equal(result.state,'failed');assert.deepEqual(commands,['SP',':PMU:TEST:STATUS?']);});

test('pulse planning resolves a confirmed SMU connection without changing shared ports',()=>{const profile=p.confirmTopology(inventory,'mock',links);assert.equal(p.resolvePulseResource(inventory,'mock',profile,'SMU2',2),'PMU1-1');assert.equal(p.resolvePulseResource(inventory,'mock',profile,'SMU3',1),'PMU1-2');assert.equal(p.resolvePulseResource(inventory,'other',profile,'SMU3',1),'SMU3');assert.equal(p.resolvePulseResource(inventory,'mock',profile,'PMU1-2',1),'PMU1-2');});
test('R-20261207-006: RPM wiring is chosen from a list of free SMUs, not typed',()=>{
 const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../integrations/dkds-native/panel-connection.js'),'utf8');
 const wiring=source.slice(source.indexOf('async function configureWiring'),source.indexOf('function instrumentRecords'));
 assert.match(wiring,/input:\{type:'select'/);
 assert.match(wiring,/const free=smus\.filter\(smu=>!taken\.has\(smu\)\)/);
 assert.match(wiring,/\{value:'None',label:tr\('未接 SMU'/);
 assert.doesNotMatch(wiring,/toUpperCase\(\)/);
});
// Runs the real panel with stand-ins for the host units: selects, buttons and saves are observed.
function portScan(){
 const mods=new Map([['dkts-kxci',p]]),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
 const window={DKDSPluginModules:{define:(_id,key,value)=>mods.set(key,value),require:(_id,key)=>mods.get(key)}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../integrations/dkds-native/panel-connection.js'),'utf8'),{window});
 const fields=new Map(),buttons=new Map(),saves=[],statuses=[],run={running:false};let profile='',closed=0;
 const node=()=>({textContent:'',classList:{add(){}},setAttribute(){},replaceChildren(){},addEventListener(){}});
 const ws={},late={tr:zh=>zh,t:v=>v,active:()=>({}),popoverShouldSkip:()=>false,popoverOpened(){},popoverClosed(){},render(){},syncInstrumentButtons(){},
  fsproField(_host,spec){const control={value:spec.value};fields.set(spec.attributes['data-dkts-rpm-link'],{control,spec});return {control};}};
 const app={model:{visible:()=>[]},manifest:{id:'x'},connectionSettings:{get:()=>({})},
  popoverWithBody:()=>({element:node(),body:node(),reposition(){},close(){closed++;ws.portScanPopover=null;}}),
  wiringPreferences:{get:()=>profile,set:value=>{profile=value.profile;}},
  units:{layout:{create:node},note:{create:node},action:{create(_host,spec){const button={disabled:spec.enabled===false};buttons.set(spec.id,{spec,button});return {button};}}},
  measurementRuntime:{setTopologyProfile(){},inspectModules:async()=>{},status:()=>({connection:{phase:'connected',identity:{serial:'mock'},inventory},run}),
   confirmWiring:links=>{saves.push(JSON.parse(JSON.stringify(links)));return p.confirmTopology(inventory,'mock',links);}}};
 mods.get('connectionPanel').attach({ctx:{status:{set:v=>statuses.push(v)},modules:{require:key=>mods.get(key)}},app,late,ws});
 const choose=(pmu,smu)=>{const f=fields.get(pmu);f.control.value=smu;f.spec.onChange({target:f.control});};
 return {ws,run,saves,statuses,choose,open:()=>app.scanPorts(),value:pmu=>fields.get(pmu).control.value,
  confirm:()=>buttons.get('dkts-confirm-rpm-links').spec.onInvoke(),disabled:()=>buttons.get('dkts-confirm-rpm-links').button.disabled,get closed(){return closed;}};
}
test('R-20261223-005: every RPM channel is chosen first, then one confirmation saves them together',async()=>{
 const f=portScan();await f.open();
 assert.equal(f.disabled(),false,'wiring never confirmed for these modules can be confirmed as it stands');
 f.choose('PMU1-1','SMU2');f.choose('PMU1-2','SMU3');
 assert.equal(f.saves.length,0);assert.equal(f.closed,0);
 f.confirm();
 assert.deepEqual(f.saves,[[{pmu:'PMU1-1',smu:'SMU2'},{pmu:'PMU1-2',smu:'SMU3'}]]);
 assert.equal(f.disabled(),true);assert.equal(f.closed,0);
});
test('R-20261223-005: an SMU moves off the other channel at once; the draft outlives a closed panel; going back leaves nothing to confirm',async()=>{
 const f=portScan();await f.open();f.choose('PMU1-1','SMU2');f.confirm();
 f.choose('PMU1-2','SMU2');assert.equal(f.value('PMU1-1'),'None');assert.equal(f.disabled(),false);
 f.ws.portScanPopover=null;await f.open();assert.equal(f.value('PMU1-2'),'SMU2');assert.equal(f.saves.length,1);
 f.choose('PMU1-1','SMU2');assert.equal(f.value('PMU1-2'),'None');assert.equal(f.disabled(),true);
});
test('R-20261223-005: a running test blocks the confirmation and keeps the choices',async()=>{
 const f=portScan();await f.open();f.choose('PMU1-1','SMU3');f.run.running=true;f.confirm();
 assert.equal(f.saves.length,0);assert.match(f.statuses.at(-1),/结束后再确认接线/);assert.equal(f.value('PMU1-1'),'SMU3');
});
test('R-20261223-005: a click in the list of a select does not dismiss the popover that holds it',()=>{
 const read=name=>require('node:fs').readFileSync(require('node:path').join(__dirname,'../integrations/dkds-native',name+'.js'),'utf8');
 assert.match(read('plugin'),/!pop\.element\.contains\(event\.target\)&&!selectListOf\(event\.target\)/);
 assert.match(read('panel-editor'),/!app\.selectListOf\?\.\(event\.relatedTarget\)/);
});

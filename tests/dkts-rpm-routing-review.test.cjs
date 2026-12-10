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
test('R-20261210-014: the port scan picks each RPM channel\'s SMU in place and saves it at once',()=>{
 const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../integrations/dkds-native/panel-connection.js'),'utf8');
 assert.match(source,/'data-dkts-rpm-link':port\.id/);
 assert.match(source,/onChange:event=>saveRpmLink\(connection,rpms,port\.id,String\(event\.target\.value\),wiring\)/);
 assert.match(source,/smu!=='None'&&old===smu\?'None':old/,'an SMU chosen here is freed on the other channel');
 assert.doesNotMatch(source,/id:'dkts-port-wiring'/,'no separate dialog chain from the port scan');
 // Choosing SMU2 for PMU1-2 moves it off PMU1-1; the result still passes the topology check.
 const links=[{pmu:'PMU1-1',smu:'None'},{pmu:'PMU1-2',smu:'SMU2'}];
 assert.equal(p.confirmTopology(inventory,'mock',links).links[1].smu,'SMU2');
});

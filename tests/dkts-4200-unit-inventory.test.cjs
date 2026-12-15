'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {cases,isolate,openTest}=require('../tools/verify-4200-layout.cjs');
const {sourceInventory,classify}=require('../tools/inventory-4200-units.cjs');
const native=path.resolve(__dirname,'../integrations/dkds-native');
test('the 715px reference run covers the genuine editor template catalog, not Run actions',async()=>{
 let model;
 vm.runInNewContext(fs.readFileSync(path.join(native,'model.js'),'utf8'),
  {window:{DKDSPluginModules:{define:(_owner,_key,value)=>{model=value;}}}});
 const tablet=cases.find(([w,h])=>w===940&&h===627);
 const visible=model.KINDS.filter(k=>k.id!=='iv');
 const menu=model.testCategories(visible).flatMap(group=>[group.parentKind,...group.kinds]).filter(Boolean);
 assert.deepEqual(tablet[5],Array.from(menu,k=>k.id));
 assert.deepEqual(cases.map(c=>c[0]).sort((a,b)=>a-b),[390,744,896,940,960,1000,1100,1280,1440,1591,1920]);
 for(const kind of ['run','connect','add-test-page','scan','dkts-workspace-protection']){
  await assert.rejects(openTest(null,kind),/Not a test template/);
 }
});
test('browser gate fulfills only local staged files and blocks network, writes, traversal and sockets',async()=>{
 let intercept,socket;
 const context={route:(pattern,handler)=>{intercept=handler;},routeWebSocket:(pattern,handler)=>{socket=handler;}};
 const blocked=[];
 await isolate(context,native,blocked);
 const request=(url,method='GET')=>intercept({
  request:()=>({url:()=>url,method:()=>method,resourceType:()=>'script'}),
  fulfill:({path})=>path,abort:()=>false
 });
 const base='http://127.0.0.1:4200/';
 assert.equal(await request(base+'model.js'),path.join(native,'model.js'));
 for(const [url,method] of [[base+'model.js','POST'],[base+'..%2F..%2Fpackage.json'],[base+'missing'],
  ['https://example.invalid/model.js'],['http://127.0.0.1:4300/model.js']])assert.equal(await request(url,method),false);
 assert.equal(await socket({close:()=>true}),true);
 assert.equal(blocked.length,6);
});
test('authored inventory includes all 4200 panels, both styles and compatibility candidates, not a blanket clearance',()=>{
 const inventory=sourceInventory();
 const names=fs.readdirSync(native).filter(name=>name.startsWith('panel-')&&name.endsWith('.js')).concat(['plugin.js','ui-page.css','ui-shell.css']).sort();
 assert.deepEqual(inventory.files.map(f=>f.name),names);
 assert.equal(inventory.css.length,inventory.files.reduce((n,file)=>n+(file.declarations||0),0));
 assert.ok(inventory.calls.some(c=>c.name==='panel-preview.js'&&c.candidate==='E'));
 const legacy='#dktsKeithley4200Page [data-dkts-legacy-segment-align]';
 assert.deepEqual(inventory.css.filter(c=>c.selector===legacy).map(c=>[c.prop,c.value,c.candidate]),[['align-items','center','E']]);
 assert.notEqual(classify(legacy,'display','flex'),'E');
 assert.equal(classify('#dktsKeithley4200Page .dkts-project-plot-area','gap','8px'),'B');
 assert.equal(classify('.dkts-a-domain-group','gap','8px'),'D');
 assert.equal(classify('.dkts-template-entry','--dkds-look','soft'),'A');
 assert.equal(classify('button','justify-content','center'),'C');
});

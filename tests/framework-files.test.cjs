'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {FILES,copyFiles}=require('../framework/hooks.cjs');
const list=dir=>fs.readdirSync(dir,{recursive:true,withFileTypes:true}).filter(e=>e.isFile()).map(e=>path.join(e.parentPath,e.name));
const read=file=>fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');

test('framework files are copied as they are and never replace a file of the host',()=>{
 const host=fs.mkdtempSync(path.join(os.tmpdir(),'dkts-framework-'));
 try{
  const files=list(FILES).map(file=>path.relative(FILES,file));
  assert.ok(files.length>=4);
  for(const file of files)fs.mkdirSync(path.dirname(path.join(host,file)),{recursive:true});
  copyFiles(host);
  for(const file of files)assert.equal(read(path.join(host,file)),read(path.join(FILES,file)));
  assert.throws(()=>copyFiles(host),/DKDS now has its own/);
 }finally{fs.rmSync(host,{recursive:true,force:true});}
});

test('the 4200A plugin carries no framework code and declares the host services it uses',()=>{
 const dir=path.resolve(__dirname,'../integrations/dkds-native'),manifest=JSON.parse(read(path.join(dir,'plugin.json')));
 assert.deepEqual(manifest.scripts.filter(name=>/framework/.test(name)),[]);
 assert.deepEqual(fs.readdirSync(dir).filter(name=>/framework/.test(name)),[]);
 const source=manifest.scripts.map(name=>read(path.join(dir,name))).join('\n');
 for(const body of ['function createNumericPad(','function createPopoverToggle(','function attachBandSelect(','function indexedDbStorage(','function sha256Bytes('])
  assert.ok(!source.includes(body),body);
 const {SERVICES}=require('../framework/plugin-services.cjs');
 assert.deepEqual(SERVICES.map(row=>row.id),['ui.parts','recovery','packages']);
 for(const row of SERVICES){assert.ok(manifest.requiresCore.includes(row.id),row.id);assert.match(source,new RegExp(row.use));}
});

test('a host without the services refuses the plugin by name; one with them accepts it',()=>{
 const pinned=process.env.DKTS_DKDS_SOURCE;
 if(!pinned)return;
 const vm=require('node:vm'),{hookPluginServices}=require('../framework/plugin-services.cjs');
 const original=read(path.join(pinned,'src/core/plugins/contract-runtime.js'));
 const manifest=JSON.parse(read(path.resolve(__dirname,'../integrations/dkds-native/plugin.json')));
 const check=source=>{const box={window:{DKDSPlatformPresentationContract:{validate:()=>({ok:true,errors:[]})}},console};
  vm.runInNewContext(source,box);return box.window.DKDSPluginContract.validateManifest(manifest);};
 const before=check(original);
 assert.equal(before.ok,false);
 assert.deepEqual([...before.errors],['ui.parts','recovery','packages'].map(id=>'Unknown Core requirement: '+id));
 const files=new Map();
 hookPluginServices(pinned,(file,search,value)=>{
  const text=files.get(file)??read(path.join(pinned,file));
  assert.equal(text.split(search).length,2,file);files.set(file,text.replace(search,()=>value));
 },{write:false});
 assert.equal(check(files.get('src/core/plugins/contract-runtime.js')).ok,true);
});

test('every setting the update hooks need is given by the product file',()=>{
 const {hookUpdates}=require('../framework/update.cjs'),product=require('../tools/dkts-product.cjs');
 const values=[];
 hookUpdates((file,search,value)=>values.push(value),product.update);
 assert.ok(values.length>70);
 for(const value of values)assert.doesNotMatch(value,/\{\{/);
 assert.throws(()=>hookUpdates(()=>{},{...product.update,channel:''}),/channel/);
});

test('framework files hold no 4200A measurement code',()=>{
 for(const file of list(FILES))assert.doesNotMatch(read(file),/4200|dkts-keithley|measurementRuntime/i,file);
});

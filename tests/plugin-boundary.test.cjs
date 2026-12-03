'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {file}=require('../tools/dkds-source.cjs');
const read=file=>fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');

test('the 4200A plugin carries no framework code and declares the host services it uses',()=>{
 const dir=path.resolve(__dirname,'../integrations/dkds-native'),manifest=JSON.parse(read(path.join(dir,'plugin.json')));
 assert.deepEqual(manifest.scripts.filter(name=>/framework/.test(name)),[]);
 assert.deepEqual(fs.readdirSync(dir).filter(name=>/framework/.test(name)),[]);
 const source=manifest.scripts.map(name=>read(path.join(dir,name))).join('\n');
 for(const body of ['function createNumericPad(','function createPopoverToggle(','function attachBandSelect(','function indexedDbStorage(','function sha256Bytes('])
  assert.ok(!source.includes(body),body);
 for(const id of ['ui.parts','recovery','packages']){assert.ok(manifest.requiresCore.includes(id),id);assert.match(source,new RegExp('\\b'+id.replace('.','\\.')+'\\b'));}
});

test('DKDS accepts the plugin manifest',()=>{
 const vm=require('node:vm'),manifest=JSON.parse(read(path.resolve(__dirname,'../integrations/dkds-native/plugin.json')));
 const box={window:{DKDSPlatformPresentationContract:{validate:()=>({ok:true,errors:[]})}},console};
 vm.runInNewContext(read(file('src/core/plugins/contract-runtime.js')),box);
 const result=box.window.DKDSPluginContract.validateManifest(manifest);
 assert.equal(result.ok,true,String(result.errors));
});

test('the 4200A asks for data by name in both manifests',()=>{
 const dir=path.join(__dirname,'../integrations/dkds-native'),inline=JSON.parse(/^ const manifest=(\{.*\});$/m.exec(read(path.join(dir,'plugin.js')))[1]);
 assert.deepEqual(inline.data,JSON.parse(read(path.join(dir,'plugin.json'))).data);
 assert.equal(inline.data.assignment,'explicit');
});

test('every setting the update hooks need is given by the product file',()=>{
 const {hookUpdates}=require('../tools/dkts-update.cjs'),product=require('../tools/dkts-product.cjs');
 const values=[];
 hookUpdates((file,search,value)=>values.push(value),product.update);
 assert.ok(values.length>70);
 for(const value of values)assert.doesNotMatch(value,/\{\{/);
 assert.throws(()=>hookUpdates(()=>{},{...product.update,channel:''}),/channel/);
});

test('DKTS carries no framework code',()=>{
 const root=path.resolve(__dirname,'..');
 assert.equal(fs.existsSync(path.join(root,'framework')),false);
 const stage=read(path.join(root,'tools/stage-dkds-host.cjs'));
 const touched=[...stage.matchAll(/replaceExact\('([^']+)'/g)].map(m=>m[1]);
 // Name, identity, the older close event and the page that opens first. Nothing else of the framework.
 assert.deepEqual([...new Set(touched)],['desktop/main.js','src/core/plugins/kernel/modules/workspace/top.js']);
});

test('an adb tap can only say where the light goes',()=>{
 const {commands}=require('../tools/adb-tap.cjs');
 const [light,tap]=commands('10','20','studio.dk.test');
 assert.deepEqual(tap,['input','tap','10','20']);
 assert.equal(light.at(-1),"'ai-light://tap?x=10&y=20'");
 assert.throws(()=>commands('1;reboot','2','studio.dk.test'));
 assert.throws(()=>commands('1','2','a;b'));
});

test('a plugin can only install a new package of itself',()=>{
 const vm=require('node:vm'),done=[];
 const window={DKDSPlugins:{external:{installPackage:pkg=>done.push(pkg.manifest.id)}}};
 vm.runInNewContext(read(file('src/core/plugins/package-check-runtime.js')),{window,globalThis:{}});
 const packages=window.DKDSPackageCheck.forPlugin('a.b');
 packages.install({manifest:{id:'a.b'}});
 assert.throws(()=>packages.install({manifest:{id:'x.y'}}),/update itself/);
 assert.deepEqual(done,['a.b']);
});

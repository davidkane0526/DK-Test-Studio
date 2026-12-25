'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const crypto=require('node:crypto'),adapter=require('./stage-resource-adapter.cjs');
const sourceRoot=path.resolve(__dirname,'..');
const sourcePath='integrations/4200a-kult/host-resource-adapter';
const native='src-tauri/src/product_resource_adapter',marker='src-tauri/product-resource-adapter.json';
const files=['mod.rs','recipe.json','installer.ps1'];
const digest=raw=>crypto.createHash('sha256').update(raw).digest('hex');
function fixture(t,brand=true){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'native-resource-stage-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const stage=path.join(root,'product'),owned=path.join(root,'owned');
 for(const dir of ['src-tauri/src','src/plugins/dkts-4200a'])fs.mkdirSync(path.join(stage,dir),{recursive:true});
 fs.mkdirSync(path.join(owned,sourcePath),{recursive:true});
 for(const name of files)fs.copyFileSync(path.join(sourceRoot,sourcePath,name),path.join(owned,sourcePath,name));
 fs.writeFileSync(path.join(stage,adapter.CONTRACT),'Core fixed native adapter boundary');
 const pkg={name:brand?'dk-test-studio-host':'dk-data-studio',productName:'DK Test Studio',
  sdkExportIdentity:{appName:'DK Test Studio'},build:{appId:'studio.dk.test'}};
 fs.writeFileSync(path.join(stage,'package.json'),JSON.stringify(pkg));
 fs.writeFileSync(path.join(stage,'src/plugins/dkts-4200a/plugin.json'),JSON.stringify({id:'com.dkts.keithley-4200'}));
 return {stage,owned};
}
test('exact owned sources stage a sealed branded host; source and plugin bytes are not rewritten',t=>{
 const {stage,owned}=fixture(t),plugin=path.join(stage,'src/plugins/dkts-4200a/plugin.json'),before=fs.readFileSync(plugin);
 const result=adapter.stage(stage,{dktsRoot:owned});
 assert.equal(result.nativeIdentifier,'studio.dk.test.tauripreview');
 assert.equal(result.pluginId,'com.dkts.keithley-4200');
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(stage,marker))),result);
 assert.equal(JSON.parse(fs.readFileSync(path.join(stage,'package.json'))).productResourceAdapterRequired,true);
 for(const name of files){
  const raw=fs.readFileSync(path.join(stage,native,name)),original=fs.readFileSync(path.join(owned,sourcePath,name));
  assert.equal(digest(raw),result.files[name].sha256);assert.equal(raw.length,result.files[name].bytes);
  assert.equal(raw.toString(),original.toString().replace(/\r\n/g,'\n'));
 }
 assert.deepEqual(fs.readFileSync(plugin),before);
 assert.throws(()=>adapter.stage(stage,{dktsRoot:owned}),/Unexpected staged native resource product/);
});
test('reject stock brand, changed source, wrong bundled owner and missing Core build contract before staging',t=>{
 for(const mode of ['stock','tamper','wrongOwner','missingContract']){
  const {stage,owned}=fixture(t,mode!=='stock');
  if(mode==='tamper')fs.appendFileSync(path.join(owned,sourcePath,'installer.ps1'),'\n');
  if(mode==='wrongOwner')fs.writeFileSync(path.join(stage,'src/plugins/dkts-4200a/plugin.json'),'{"id":"another.plugin"}');
  if(mode==='missingContract')fs.unlinkSync(path.join(stage,adapter.CONTRACT));
  const packageFile=path.join(stage,'package.json'),before=fs.readFileSync(packageFile);
  assert.throws(()=>adapter.stage(stage,{dktsRoot:owned}));
  assert(!fs.existsSync(path.join(stage,marker))&&!fs.existsSync(path.join(stage,native)));
  assert.deepEqual(fs.readFileSync(packageFile),before);
 }
});

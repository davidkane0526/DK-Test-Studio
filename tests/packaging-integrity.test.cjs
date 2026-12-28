'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const {build}=require('../tools/build-dkds-native-plugin.cjs');
const {readSource,stagePlugin,validate}=require('../tools/native-plugin-source.cjs');
const {verify,write}=require('../tools/export-hardware-capabilities.cjs');
const {inspect,ensureLocalOnly,stageSnapshot}=require('../tools/core-source-integrity.cjs');
const product=require('../product.json');
const repo=path.resolve(__dirname,'..');
const json=file=>JSON.parse(fs.readFileSync(file,'utf8'));
function sandbox(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dkts-package-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 return dir;
}

test('a manifest bump alone blocks stale runtime metadata; explicit sync updates both native distributions',t=>{
 const root=sandbox(t),src=path.join(root,product.plugin.source);
 fs.cpSync(path.join(repo,product.plugin.source),src,{recursive:true});
 fs.writeFileSync(path.join(src,'unlisted.js'),'not part of the plugin');
 const file=path.join(src,'plugin.json'),manifest=json(file);
 manifest.version='9.11.6';
 manifest.description='Test only';
 fs.writeFileSync(file,JSON.stringify(manifest));
 assert.throws(()=>build(root),/out of sync/);
 assert(!fs.existsSync(path.join(root,'dist')));
 readSource(root,{sync:true});
 const {artifact}=build(root);
 const {readPluginPackageFile}=require(require('../tools/dkds-source.cjs').file('desktop/plugin-package-reader.js'));
 const pkg=readPluginPackageFile(artifact);
 assert.equal(fs.readFileSync(artifact).readUInt32LE(),0x04034b50);
 assert.equal(path.basename(artifact),'DKTS-4200A-native-v9.11.6.dkplugin');
 assert.deepEqual(pkg.manifest,manifest);
 assert.deepEqual(Object.keys(pkg.files).sort(),[...new Set([...manifest.scripts,...manifest.styles,...manifest.tasks.flatMap(t=>[t.entry,...t.imports]),'resources/kult-v1.json','resources/kult-v2.json'])].sort());
 const output=path.join(root,'host');
 stagePlugin(root,output);
 const fileList=(dir,prefix='')=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?fileList(path.join(dir,entry.name),prefix+entry.name+'/'):[prefix+entry.name]);
 assert.deepEqual(fileList(output).sort(),['plugin.json',...Object.keys(pkg.files)].sort());
 assert.equal(require('node:crypto').createHash('sha256').update(pkg.files['resources/kult-v1.json']).digest('hex'),'e6f0496f02083b563d78eabdf1c52d95f5ad22b8a61b42bf05bb33eecadaa0dd');
 assert.deepEqual(json(path.join(output,'plugin.json')),manifest);
 for(const [name,content] of Object.entries(pkg.files))assert.equal(fs.readFileSync(path.join(output,name),'utf8'),content);
 fs.rmSync(path.join(src,manifest.scripts[0]));
 fs.mkdirSync(path.join(src,manifest.scripts[0]));
 assert.throws(()=>build(root),/regular file/);
});

test('a synchronized manifest still has to satisfy identity, path, allowlist and dependency contracts',()=>{
 const original=readSource(repo).manifest;
 for(const broken of ['v1.2.3','01.2.3','1.2.3/../../out','2.2'])assert.throws(()=>validate({...original,version:broken}),/identity or version/);
 assert.throws(()=>validate({...original,id:'wrong'}),/identity/);
 assert.throws(()=>validate({...original,workspace:{role:'other'}}),/TOP workspace/);
 for(const name of ['../other.js','C:/outside.js','unknown.js',original.styles[0]]){
  const scripts=original.scripts.slice();scripts[0]=name;
  assert.throws(()=>validate({...original,scripts}),/Unapproved plugin source/);
 }
 const scripts=original.scripts.slice();
 scripts[0]=scripts[1];
 assert.throws(()=>validate({...original,scripts}),/duplicate/);
 assert.throws(()=>validate({...original,styles:original.styles.slice(1)}),/Missing/);
 assert.throws(()=>validate({...original,styles:original.styles.slice().reverse()}),/dependency order/);
 const order=original.scripts.slice(),i=order.indexOf('measurement-plan.js'),j=order.indexOf('kxci-measurement.js');
 [order[i],order[j]]=[order[j],order[i]];
 assert.throws(()=>validate({...original,scripts:order}),/dependency order/);
});

test('export verification detects stale versions and same-version hardware or safety changes',t=>{
 const file=path.join(sandbox(t),'db.json'),data=write(file);
 assert.deepEqual(verify(file),data);
 for(const key of ['databaseVersion','modules','safetyPolicies']){
  const changed=structuredClone(data);
  if(key==='databaseVersion')changed[key]='999.999.999';
  else changed[key].unexpected={changed:true};
  fs.writeFileSync(file,JSON.stringify(changed));
  assert.throws(()=>verify(file),/differs from runtime/);
 }
});

test('archive pin checks the copy: reject missing, dirty or additional files without shipping generated files',t=>{
 const tmp=sandbox(t),src=path.join(tmp,'source'),file=path.join(src,'src','core.js');
 fs.mkdirSync(path.join(src,'src','generated'),{recursive:true});
 fs.writeFileSync(file,'// main\n');
 const lock={commit:'a'.repeat(40),sourceTreeSha256:inspect(src).sourceTreeSha256};
 fs.writeFileSync(file,'// main\r\n');
 fs.writeFileSync(path.join(src,'src','generated','plugin-index.js'),'stale');
 fs.mkdirSync(path.join(src,'src','generated','plugins'));
 fs.writeFileSync(path.join(src,'src','generated','plugins','old.dkplugin'),'stale');
 fs.mkdirSync(path.join(src,'src','generated','document-reader'));
 fs.writeFileSync(path.join(src,'src','generated','document-reader','reader.js'),'stale');
 const out=path.join(tmp,'clean');
 const stage=stageSnapshot(src,out,lock);
 assert.equal(stage.fileCount,1);assert.equal(stage.verified,true);assert.equal(stage.commit,lock.commit);
 assert(!fs.existsSync(path.join(out,'src','generated','plugin-index.js')));
 assert(!fs.existsSync(path.join(out,'src','generated','plugins')));
 assert(!fs.existsSync(path.join(out,'src','generated','document-reader')));
 fs.writeFileSync(file,'// local edit');
 assert.throws(()=>stageSnapshot(src,path.join(tmp,'dirty'),lock),/differs from pinned source/);
 fs.writeFileSync(file,'// main\n');
 const extra=path.join(src,'src','generated','not-generated.js');
 fs.writeFileSync(extra,'// unexpected');
 assert.throws(()=>stageSnapshot(src,path.join(tmp,'extra'),lock),/differs from pinned source/);
 fs.rmSync(extra);fs.rmSync(file);
 assert.throws(()=>stageSnapshot(src,path.join(tmp,'missing'),lock),/differs from pinned source/);
});

test('local Core previews cannot claim verified provenance or pass Pages and final-build gates',t=>{
 const tmp=sandbox(t),src=path.join(tmp,'source'),site=path.join(tmp,'site');
 fs.mkdirSync(src);
 for(const flag of ['CI','GITHUB_ACTIONS','DKTS_FINAL_BUILD'])assert.throws(()=>ensureLocalOnly({[flag]:'1'}),/forbidden/);
 const pin=require('../tools/dkds-pin.json');
 let local={verified:false,commit:null,baseCommit:pin.commit};
 if(!process.env.CI&&!process.env.GITHUB_ACTIONS&&!process.env.DKTS_FINAL_BUILD){
  local=stageSnapshot(src,path.join(tmp,'local'),pin,{localPreview:true});
  assert.equal(local.commit,null);assert.equal(local.baseCommit,pin.commit);
  assert.equal(local.verified,false);assert.equal(local.sourceMode,'local-preview');
 }
 for(const dkds of [local,{...pin,verified:true,sourceTreeSha256:'0'.repeat(64)}]){
  fs.writeFileSync(path.join(tmp,'PREVIEW-MANIFEST.json'),JSON.stringify({
   schema:'dkts.core.same-source-preview.v1',preview:{hardwareOutput:false,realInstrumentConnection:false},dkds}));
  const run=spawnSync(process.execPath,[path.join(repo,'tools/build-core-pages.cjs'),tmp,site,'a'.repeat(40)],{encoding:'utf8'});
  assert.notEqual(run.status,0);assert.match(run.stderr,/Cannot publish an unverified Core preview/);
  assert(!fs.existsSync(site));
 }
});

test('the final release requires the pinned read-only job and the offline package checks',()=>{
 const workflow=fs.readFileSync(path.join(repo,'.github/workflows/dkts-framework-contract.yml'),'utf8');
 assert.match(workflow,/contains\(github\.event\.head_commit\.message, '\[DKTS-FINAL-BUILD\]'\)/);
 const gate=workflow.slice(workflow.indexOf('  framework-readonly-check:'),workflow.indexOf('  windows-core-preview:'));
 for(const step of ['npm test','export-hardware-capabilities.cjs --verify','verify-native-dkds-install.cjs','s.upstream.sourceTreeSha256,pin.sourceTreeSha256'])
  assert(gate.includes(step),step);
 assert.match(workflow.slice(workflow.indexOf('  publish-core-preview:')),/needs\.framework-readonly-check\.result == 'success'/);
});

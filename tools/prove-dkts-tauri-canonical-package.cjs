'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),os=require('node:os'),{createHash}=require('node:crypto');
const [dkts,core,published]=process.argv.slice(2);
const {stagePlugin,readSource}=require(path.join(dkts,'tools/native-plugin-source.cjs'));
const helper=require(path.join(dkts,'tools/dkts-tauri-canonical-package.cjs'));
const {readPluginPackageBytes}=require(path.join(core,'desktop/plugin-package-reader.js'));
const {stageBuiltinPluginExports}=require(path.join(core,'scripts/tauri-plugin-export.cjs'));
const root=fs.mkdtempSync(path.join(os.tmpdir(),'tauri-brand-canonical-'));
try {
 const sources=path.join(root,'author/integrations/dkds-native'), dist=path.join(root,'dist'),temp=path.join(root,'temp'),folder=path.join(root,'src/plugins/dkts-4200a');
 fs.cpSync(path.join(dkts,'integrations/dkds-native'),sources,{recursive:true});
 const raw=readSource(dkts);
 for(const [n,s] of Object.entries(raw.files)){
  if(!n.startsWith('resources/'))fs.writeFileSync(path.join(sources,n),s.replace(/\r?\n/g,'\r\n'));
 }
 assert.deepEqual(readSource(path.join(root,'author')),raw,'CRLF author checkout changed canonical package content');
 fs.mkdirSync(path.join(root,'scripts'));fs.copyFileSync(path.join(core,'scripts/prepare-tauri-desktop.cjs'),path.join(root,'scripts/prepare-tauri-desktop.cjs'));
 fs.symlinkSync(path.join(core,'desktop'),path.join(root,'desktop'),'junction');
 fs.writeFileSync(path.join(root,'package.json'),JSON.stringify({version:'3.72.87',sdkExportIdentity:{appName:'DK Test Studio',coreVersion:'3.72.87'}}));
 fs.writeFileSync(path.join(root,'DKTS_TAURI_SHADOW.json'),JSON.stringify({identity:'studio.dk.test.tauripreview',plugin:raw.manifest.id,pluginVersion:raw.manifest.version}));
 stagePlugin(path.join(root,'author'),folder);
 const ready=fs.readFileSync(published);
 helper.stageCanonical(root,raw);
 assert.ok(fs.readFileSync(path.join(root,'src-tauri/dkts-tauri-canonical.dkplugin')).equals(ready));
 // Core original pipeline may have other built-ins before or after DKTS.
 const corePlugins=path.join(core,'src/plugins');const other='connectivity-center';
 if(!fs.existsSync(path.join(corePlugins,other)))throw Error('Expected exact Core builtin test input');
 fs.cpSync(path.join(corePlugins,other),path.join(root,'src/plugins',other),{recursive:true});
 const otherManifest=JSON.parse(fs.readFileSync(path.join(root,'src/plugins',other,'plugin.json'),'utf8'));
 fs.mkdirSync(dist);fs.mkdirSync(temp);
 fs.writeFileSync(path.join(dist,'tauri-builtin-plugin-ids.txt'),[raw.manifest.id,otherManifest.id].join('\n')+'\n');
 stageBuiltinPluginExports(root,temp,dist);
 const readPackage=(id)=>{
  let offset=0,bin=fs.readFileSync(path.join(dist,'tauri-builtin-plugin-export.bin'));
  for(const line of fs.readFileSync(path.join(dist,'tauri-builtin-plugin-export.tsv'),'utf8').trim().split('\n')){
   const [key,size,hex]=line.split('\t'),sizeNum=Number(size),bytes=bin.subarray(offset,offset+sizeNum);offset+=sizeNum;
   assert.equal(createHash('sha256').update(bytes).digest('hex'),hex);
   if(id===key)return bytes;
  }
  throw Error('Package not found');
 };
 const baseline=readPackage(raw.manifest.id),underlying=readPackage(otherManifest.id);
 assert.ok(!Object.hasOwn(readPluginPackageBytes(baseline).files,'resources/kult-v1.json'));
 helper.replaceCanonical(root,dist);
 assert.ok(readPackage(raw.manifest.id).equals(ready));
 assert.ok(readPackage(otherManifest.id).equals(underlying));
 const kult=path.join(folder,'resources/kult-v1.json');
 assert.ok(fs.readFileSync(kult).equals(Buffer.from(readPluginPackageBytes(ready).files['resources/kult-v1.json'])));
 fs.appendFileSync(kult,'bad');
 assert.throws(()=>helper.checkCanonical(root,dist),/Bundled source differs/);
} finally {fs.rmSync(root,{recursive:true,force:true});}

'use strict';
// plugin.json supplies runtime metadata, module order and package identity.
// Independent policy: allowed local files and the dependency edges that must
// remain true even if an edited manifest and its generated entry both agree.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const product=require('./dkts-product.cjs');
const allowed=new Set([
 'acquisition-chunks.js','corun-wire.js','corun-task.js','bench-evidence.js','offline-parameters.js','offline-routine.js','ai-workflow.js','hardware-capabilities.js','identity-core.js',
 'kxci-measurement.js','kxci-protocol.js','language-en.js','measurement-data.js',
 'measurement-plan.js','measurement-runtime.js','model.js','panel-connection.js',
 'panel-context.js','panel-controls.js','panel-dc.js','panel-edit.js','panel-editor.js',
 'panel-fields.js','panel-history.js','panel-ordering.js','panel-navigation.js','panel-numeric-pad.js',
 'plot-live.js','plot-lod.js','plot-lod-task.js','panel-plan-check.js','panel-plots.js','panel-preview.js','panel-pulse.js',
 'panel-render.js','panel-results.js','panel-run.js','panel-settings.js',
 'panel-time.js','panel-waveform.js','panel-mixed-timeline.js','plugin-update.js','paired-test-context.js','paired-smu-time-policy.js','paired-routine-bridge.js','paired-archive-recovery.js','plugin.js','ui-shell.js',
 'ui-page.css','ui-shell.css','workspace-recovery.js'
]);
const resources=Object.freeze(['resources/kult-v1.json','resources/kult-v2.json']);
const dependencies=[
 ['hardware-capabilities.js','kxci-protocol.js','identity-core.js'],
 ['corun-wire.js','corun-task.js','identity-core.js','kxci-measurement.js'],
 ['measurement-plan.js','kxci-measurement.js','measurement-runtime.js'],
 ['model.js','measurement-runtime.js','offline-parameters.js','offline-routine.js','paired-smu-time-policy.js','ai-workflow.js'],['measurement-data.js','measurement-runtime.js'],
 ['ui-shell.js','panel-context.js','panel-ordering.js','panel-navigation.js','panel-render.js','panel-editor.js'],
 ['model.js','measurement-runtime.js','paired-test-context.js','paired-routine-bridge.js','paired-archive-recovery.js','plugin.js'],
 ['measurement-data.js','workspace-recovery.js','acquisition-chunks.js','paired-archive-recovery.js','plugin.js'],
 ['paired-smu-time-policy.js','paired-archive-recovery.js'],
 ['ui-shell.css','ui-page.css']
];
function validate(manifest){
 if(manifest.id!=='com.dkts.keithley-4200'||manifest.id!==product.plugin.id||manifest.apiVersion!=='1.19.0'||manifest.pluginType!=='workbench'||
    typeof manifest.version!=='string'||!/^(?:0|[1-9]\d{0,7})(?:\.(?:0|[1-9]\d{0,7})){2}$/.test(manifest.version))
  throw Error('Unexpected DKTS native plugin identity or version');
 if(manifest.workspace?.role!=='top'||!manifest.workspace.activity||
    manifest.window?.activity!==manifest.workspace.activity)
  throw Error('Native DKDS TOP workspace contract required');
 const {entry,scripts,styles}=manifest;
 if(entry!=='plugin.js'||!Array.isArray(scripts)||scripts.at(-1)!==entry||!Array.isArray(styles))
  throw Error('Native plugin must declare scripts, styles and the final plugin.js entry');
 // Only this scoped, compute-only task and its two established imports may ship.
 const expected=[{id:'project-plot-rows',entry:'plot-lod-task.js',imports:['model.js','plot-lod.js']}];
 assert.deepStrictEqual(manifest.tasks,expected,'Unexpected native plot task');
 for(const imp of expected[0].imports)if(!scripts.includes(imp))throw Error('Missing native plot task import');
 const names=[...scripts,...styles,expected[0].entry,...resources];
 for(const [group,suffix] of [[scripts,'.js'],[styles,'.css']]){
  for(const name of group){
   if(typeof name!=='string'||!allowed.has(name)||!name.endsWith(suffix))
    throw Error('Unapproved plugin source: '+String(name));
  }
 }
 if(names.length!==allowed.size+resources.length||new Set(names).size!==allowed.size+resources.length)
  throw Error('Missing or duplicate native plugin sources');
 for(const chain of dependencies)for(let i=1;i<chain.length;i++)
  if(names.indexOf(chain[i-1])>=names.indexOf(chain[i]))
   throw Error('Native plugin dependency order: '+chain[i-1]+' must precede '+chain[i]);
 if(scripts.some(name=>name.startsWith('panel-')&&name!=='panel-context.js'&&scripts.indexOf(name)<scripts.indexOf('panel-context.js')))
  throw Error('Native plugin dependency order: panel-context.js must precede panels');
 return names;
}
function readSource(root=path.resolve(__dirname,'..'),{sync=false}={}){
 const dir=path.join(root,product.plugin.source);
 if(!fs.lstatSync(dir).isDirectory())throw Error('Expected local native plugin directory');
 function read(name){
  const file=path.join(dir,name);
  if(!fs.lstatSync(file).isFile())throw Error('Plugin source must be a regular file: '+name);
  return fs.readFileSync(file,'utf8');
 }
 const manifest=JSON.parse(read('plugin.json')),names=validate(manifest);
 const files=Object.fromEntries(names.map(name=>[name,read(name)]));
 // The SDK and older hosts require an inline declaration in the entry script.
 // The normal build remains read-only: regenerate the tracked copy explicitly.
 const entry=manifest.entry,pattern=/^ const manifest=(\{.*\});$/gm;
 const lines=[...files[entry].matchAll(pattern)];
 if(lines.length!==1)throw Error('Expected exactly one generated manifest in plugin.js');
 if(sync){
  const generated=files[entry].replace(pattern,()=>` const manifest=${JSON.stringify(manifest)};`);
  if(generated!==files[entry])fs.writeFileSync(path.join(dir,entry),generated);
  files[entry]=generated;
 }else assert.deepStrictEqual(JSON.parse(lines[0][1]),manifest,
  'plugin.js is out of sync with plugin.json; run node tools/build-dkds-native-plugin.cjs --sync-manifest');
 return {schema:1,manifest,files};
}
function stagePlugin(root,output){
 const {manifest,files}=readSource(root);
 fs.mkdirSync(output,{recursive:true});
 fs.writeFileSync(path.join(output,'plugin.json'),JSON.stringify(manifest,null,2)+'\n');
 for(const [name,content] of Object.entries(files)){const target=path.join(output,name);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,content);}
 return manifest;
}
module.exports={readSource,validate,stagePlugin};

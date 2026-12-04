'use strict';
// DK Test Studio = DKDS + the 4200A plugin + product.json. Framework code lives only in DKDS.
// These checks stop framework code from being added here by hand or by AI.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{execFileSync}=require('node:child_process');
const {source}=require('../tools/dkds-source.cjs');
const product=require('../tools/dkts-product.cjs');
const root=path.resolve(__dirname,'..');
const tracked=dir=>execFileSync('git',['ls-files'],{cwd:dir,encoding:'utf8'}).split(/\r?\n/).filter(Boolean);
const ours=tracked(root).filter(file=>fs.existsSync(path.join(root,file)));

// Copies of DKDS plot files used only by the old 4200A web page and the old shell.
// Remove them together with the old shell. This list may only shrink.
const OLD_SHELL_COPIES=new Set([
 'web/vendor/dkds/chart-export.js','web/vendor/dkds/chart-runtime.js','web/vendor/dkds/display.js',
 'web/vendor/dkds/heatmap-canvas.js','web/vendor/dkds/heatmap-selection.js','web/vendor/dkds/native-touch-drag.js',
 'web/vendor/dkds/presentation.js','web/vendor/dkds/style-gate.js'
]);

test('no DKDS framework folders in DK Test Studio',()=>{
 const framework=/^(framework|mobile|sdk|src\/(core|app|plugins|styles|generated|plugin-window))\//;
 assert.deepEqual(ours.filter(file=>framework.test(file)),[],
  'Framework code belongs in DKDS. DK Test Studio adds only the plugin and product.json.');
});

test('no file copied from DKDS',()=>{
 const upstream=source();
 const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n')).digest('hex');
 const dkds=new Map();
 for(const file of tracked(upstream)){
  const full=path.join(upstream,file);
  if(fs.existsSync(full)&&fs.statSync(full).size>200)dkds.set(hash(full),file);
 }
 const copies=ours.filter(file=>fs.statSync(path.join(root,file)).size>200&&dkds.has(hash(path.join(root,file))));
 assert.deepEqual(copies.filter(file=>!OLD_SHELL_COPIES.has(file)),[],
  'These files are copies of DKDS files. Change DKDS instead and use it from the pinned source.');
 for(const file of OLD_SHELL_COPIES)assert(ours.includes(file),file+' is gone: remove it from OLD_SHELL_COPIES');
});

test('lab edition settings live in product.json',()=>{
 for(const key of ['name','appId','packageName','icon','defaultWorkspace'])assert(product[key],key);
 assert.equal(product.plugin.id,JSON.parse(fs.readFileSync(path.join(root,product.plugin.source,'plugin.json'),'utf8')).id);
 assert(fs.existsSync(path.join(root,product.icon)),'icon generator');
 assert(product.update.channel.startsWith('https://'+product.update.channelHost+product.update.channelPath));
 const stage=fs.readFileSync(path.join(root,'tools/stage-dkds-host.cjs'),'utf8');
 for(const value of [product.name,product.appId,product.packageName,product.plugin.folder,product.update.repository])
  assert(!stage.includes("'"+value),'stage-dkds-host.cjs must read '+value+' from product.json');
});

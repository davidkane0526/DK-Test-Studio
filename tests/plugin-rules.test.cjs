'use strict';
// The 4200A plugin keeps to the DKDS plugin rules (docs/PLUGIN_API.md section 3, UI infrastructure).
const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),path=require('node:path');
const DIR=path.join(__dirname,'../integrations/dkds-native');
const files=ext=>fs.readdirSync(DIR).filter(name=>name.endsWith(ext)).map(name=>[name,fs.readFileSync(path.join(DIR,name),'utf8')]);
const look=require('../framework/files/src/core/ui/look.js');
test('plugin sheets carry no paint or type of their own',()=>{
 for(const [name,css] of files('.css')){
  const text=css.replace(/\/\*[\s\S]*?\*\//g,'');
  assert.doesNotMatch(text,/[;{\s](?:background(?:-[a-z]+)*|color|border(?:-[a-z]+)*|box-shadow|text-shadow|outline(?:-[a-z]+)?|font(?:-[a-z]+)*)\s*:/,name);
  for(const m of text.matchAll(/--dkds-look:([^;}]*)/g))for(const item of m[1].trim().split(/\s+/))assert(look.names.includes(item),name+' '+item);
 }
});
test('plugin sheets name Core parts and leave control sizes to Core',()=>{
 for(const [name,css] of files('.css')){
  const text=css.replace(/\/\*[\s\S]*?\*\//g,'');
  assert.doesNotMatch(text,/\.dkds-|\[data-dkds-(?:unit|component)-/,name);
  assert.doesNotMatch(text,/line-height:[\d.]/,name);
  for(const m of text.matchAll(/:dkds\(([^)]*)\)/g))look.part(m[1]);
 }
 for(const [name,js] of files('.js'))assert.doesNotMatch(js,/(?:querySelector(?:All)?|closest)\?*\.?\(['"][^'"]*(?:\.dkds-|data-dkds-(?:unit|component)-)/,name);
});

test('Core fills in the look and refuses an unknown one',()=>{
 assert.match(look.expand('a{--dkds-look:flat round;margin:0}'),/^a\{box-shadow:none;border-radius:50%;margin:0\}$/);
 assert.throws(()=>look.expand('a{--dkds-look:nothing}'),/Unknown look: nothing/);
});
test('plugin scripts use Core services instead of globals',()=>{
 for(const [name,js] of files('.js')){
  assert.doesNotMatch(js,/window\.DKTS|ReactNativeWebView|electronAPI|window\.d3\b|ctx\.host\b|document\.create|getComputedStyle\(document/,name);
  assert.doesNotMatch(js,/(?:window|document|globalThis)\.(?:add|remove)EventListener/,name);
  assert.doesNotMatch(js,/\b(?:setTimeout|setInterval|requestAnimationFrame|queueMicrotask)\(|new (?:Resize|Mutation)Observer/,name);
 }
});

'use strict';
// plugin.js is split into panel files: every name a file borrows must be offered by another file.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {files,root}=require('./workbench-source.cjs');
const list=text=>text.split(',').map(name=>name.trim()).filter(Boolean);
const read=name=>fs.readFileSync(path.join(root,name),'utf8').replace(/\r\n/g,'\n');
const sources=files().filter(name=>name!=='panel-context.js').map(name=>[name,read(name)]);
const offered=new Map(),modules=new Set();
for(const [name,text] of sources){
 for(const [,names] of text.matchAll(/Object\.assign\(app,\{([^}]*)\}\);/g))for(const item of list(names)){
  assert.ok(!offered.has(item),item+' offered twice: '+offered.get(item)+' and '+name);offered.set(item,name);
 }
 for(const [,nameOfExport] of text.matchAll(/Object\.assign\(app,\{\s*(\w+):Object\.freeze\(\{/g)){
  assert.ok(!offered.has(nameOfExport),nameOfExport+' offered twice: '+offered.get(nameOfExport)+' and '+name);offered.set(nameOfExport,name);
 }
 for(const [,id] of text.matchAll(/define\('com\.dkts\.keithley-4200','(\w+)Panel'/g))modules.add(id);
 if(/const ID='com\.dkts\.keithley-4200'/.test(text))for(const [,id] of text.matchAll(/define\(ID,'(\w+)Panel'/g))modules.add(id);
}
test('every borrowed workbench name is offered by another file',()=>{
 for(const [name,text] of sources)for(const [,names] of text.matchAll(/const \{([^}]*)\}=(?:late|app);/g))for(const item of list(names)){
  assert.ok(offered.has(item),name+' borrows unknown '+item);
  assert.notEqual(offered.get(item),name,name+' borrows its own '+item);
 }
});
test('plugin.js attaches every panel file exactly once',()=>{
 const plugin=read('plugin.js'),attached=list(plugin.match(/for\(const name of \[([^\]]*)\]\)\s+ctx\.modules\.require\(name\+'Panel'\)/)[1]).map(name=>name.slice(1,-1));
 assert.deepEqual([...attached].sort(),[...modules].sort());
 assert.equal(new Set(attached).size,attached.length);
});
test('every shared state field is given a first value',()=>{
 const all=sources.map(row=>row[1]).join('\n');
 for(const [,field] of all.matchAll(/(?<![\w.$'"])ws\.(\w+)/g))
  assert.match(all,new RegExp('(?<![\w.$])ws\.'+field+'\s*=(?!=)'),field+' is never set');
});

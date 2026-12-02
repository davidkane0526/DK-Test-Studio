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

test('plugin parts on their way to DKDS hold no 4200A code',()=>{
 const dir=path.resolve(__dirname,'../integrations/dkds-native');
 const parts=fs.readdirSync(dir).filter(name=>name.startsWith('framework-'));
 assert.equal(parts.length,3);
 for(const name of parts)assert.doesNotMatch(read(path.join(dir,name)).replaceAll("'com.dkts.keithley-4200'",''),/4200|dkts|fspro|\bws\./i,name);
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
